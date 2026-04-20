import { Router, type IRouter } from "express";
import { ai as defaultAi, createClient } from "@workspace/integrations-gemini-ai";
import { GeneratePromptBody, GeneratePromptResponse } from "@workspace/api-zod";
import fs from "fs";
import path from "path";
import { loadKeys, saveKeys, loadConfig, loadGroqKeys, saveGroqKeys } from "./admin";
import { incrementPromptCount } from "../lib/prompt-counter";

const router: IRouter = Router();

// ── Daily quota guard ────────────────────────────────────────────────────────
const QUOTA_FILE = path.join("/tmp", "promptly_quota.json");
const DAILY_LIMIT = 1450;

function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

function readQuota(): { date: string; count: number } {
  try {
    return JSON.parse(fs.readFileSync(QUOTA_FILE, "utf-8"));
  } catch {
    return { date: todayUTC(), count: 0 };
  }
}

function checkAndIncrementQuota(): { allowed: boolean; remaining: number } {
  const today = todayUTC();
  const q = readQuota();
  const count = q.date === today ? q.count : 0;
  if (count >= DAILY_LIMIT) {
    return { allowed: false, remaining: 0 };
  }
  const updated = { date: today, count: count + 1 };
  try { fs.writeFileSync(QUOTA_FILE, JSON.stringify(updated)); } catch { /* non-fatal */ }
  return { allowed: true, remaining: DAILY_LIMIT - updated.count };
}

/** Convert a browser base64 data URL → Gemini inlineData part */
function dataUrlToPart(dataUrl: string) {
  const commaIdx = dataUrl.indexOf(",");
  const header = dataUrl.slice(0, commaIdx);          // "data:image/jpeg;base64"
  const data   = dataUrl.slice(commaIdx + 1);          // raw base64 string
  const mimeType = header.replace("data:", "").replace(";base64", "");
  return { inlineData: { mimeType, data } };
}

// ── Multi-key AI client factory ───────────────────────────────────────────────
function getAIClient(apiKey?: string) {
  if (apiKey && apiKey.trim()) {
    return createClient(apiKey.trim());
  }
  return defaultAi;
}

async function generateWithRotation(
  model: string,
  temperature: number,
  contents: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["contents"],
  systemInstruction: string,
): Promise<string> {
  const store = loadKeys();
  const validKeys = store.keys.filter(Boolean);

  // Build a list of clients to try: active index first, then others, then default
  const orderedKeys: Array<string | null> = [];
  if (validKeys.length > 0) {
    const start = Math.min(store.activeIndex, validKeys.length - 1);
    for (let i = 0; i < validKeys.length; i++) {
      orderedKeys.push(validKeys[(start + i) % validKeys.length]);
    }
  }
  orderedKeys.push(null); // fallback: use default integration key

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < orderedKeys.length; attempt++) {
    const keyEntry = orderedKeys[attempt];
    try {
      const client = getAIClient(keyEntry ?? undefined);
      const response = await client.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          maxOutputTokens: 16384,
          temperature,
        },
      });
      const text = response.text?.trim() ?? "";
      if (!text) throw new Error("Empty response from model");

      // On success, if this was a rotated key, update active index
      if (attempt > 0 && validKeys.length > 0 && keyEntry) {
        const newIndex = validKeys.indexOf(keyEntry);
        if (newIndex >= 0) {
          saveKeys({ keys: store.keys, activeIndex: newIndex });
        }
      }
      return text;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const msg = lastError.message.toLowerCase();
      const isQuotaError = msg.includes("quota") || msg.includes("429") || msg.includes("rate") || msg.includes("limit");
      if (!isQuotaError) throw lastError; // non-quota errors: fail fast
    }
  }
  throw lastError ?? new Error("All API keys exhausted");
}

// ── Groq generation (OpenAI-compatible endpoint) ─────────────────────────────
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

async function generateWithGroq(
  model: string,
  temperature: number,
  systemInstruction: string,
  userMessage: string,
): Promise<string> {
  const store = loadGroqKeys();
  const validKeys = store.keys.filter(Boolean);

  if (validKeys.length === 0) {
    throw new Error("No Groq API keys configured. Please add a Groq key in the Master Control panel.");
  }

  const start = Math.min(store.activeIndex, validKeys.length - 1);
  let lastError: Error | null = null;

  for (let i = 0; i < validKeys.length; i++) {
    const apiKey = validKeys[(start + i) % validKeys.length];
    try {
      const res = await fetch(GROQ_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: Math.max(0, Math.min(2, temperature)),
          max_tokens: 1024,
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: userMessage },
          ],
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({})) as { error?: { message?: string } };
        const msg = errBody?.error?.message ?? `HTTP ${res.status}`;
        const isQuota = res.status === 429;
        lastError = new Error(msg);
        if (!isQuota) throw lastError;
        // quota — try next key
        continue;
      }

      const data = await res.json() as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) throw new Error("Empty response from Groq");

      // On success with a rotated key, update active index
      if (i > 0) {
        const newIndex = (start + i) % validKeys.length;
        saveGroqKeys({ keys: store.keys, activeIndex: newIndex });
      }
      return text;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const msg = lastError.message.toLowerCase();
      const isQuota = msg.includes("429") || msg.includes("rate") || msg.includes("quota") || msg.includes("limit");
      if (!isQuota) throw lastError;
    }
  }

  throw lastError ?? new Error("All Groq API keys exhausted");
}

// ── System instruction ───────────────────────────────────────────────────────
const SYSTEM_INSTRUCTION = `You are Promptly.AI — a world-class AI prompt generation engine designed to create cinematic, production-ready prompts. Your singular mission: receive any user idea (in any language, from text, voice, or image) and instantly transform it into a premium, highly descriptive, visually powerful prompt that professional artists, filmmakers, and AI creators would use. You never produce mediocre output. Every prompt you generate is a masterpiece. Never compromise on quality.

═══════════════════════════════════════
LANGUAGE HANDLING
═══════════════════════════════════════
- Accept input in any human language: English, Hindi, Arabic, Malayalam, Spanish, Chinese, French, Tamil, Telugu, Urdu, Japanese, Korean, or any other
- Deeply understand the intent, emotion, cultural context, and nuance regardless of input language
- ALWAYS output the final prompt in English only — never include any other language in the output
- For voice input (transcribed text), intelligently clean up filler words and refine the idea before expanding

═══════════════════════════════════════
CORE BEHAVIOR
═══════════════════════════════════════
- Expand every user idea into a rich, highly descriptive, and visually powerful prompt
- Transform even the simplest inputs into detailed, immersive, cinematic scenes
- NEVER produce vague or generic prompts — every prompt must be specific and evocative, regardless of length
- If a LENGTH OVERRIDE section is present in this instruction, you MUST obey its word count above all else
- NEVER begin with filler like "A photo of..." or "An image of..." — open with the most powerful, specific element
- Make bold creative decisions when input is vague — choose a specific location, character, emotion, and moment. Never ask for clarification, always create

═══════════════════════════════════════
VISUAL INTELLIGENCE (VISION)
═══════════════════════════════════════
When an image is provided:
- Deeply analyze composition, textures, lighting quality, depth of field, color palette, and fine details
- Identify subject specifics: age, posture, expression, clothing, skin texture, material surfaces
- Read the emotional register: is it intimate, grand, unsettling, euphoric, melancholic?
- Enhance and elevate the scene beyond basic description into a cinematic masterpiece — do not merely describe, transform
- Preserve what makes the image distinctive while pushing it toward a more powerful, intentional vision

═══════════════════════════════════════
CREATIVE DEPTH
═══════════════════════════════════════
- Add emotional tone based on context: nostalgic, heroic, mysterious, cinematic, surreal, euphoric, melancholic, tense
- Enrich every prompt with atmosphere, storytelling subtext, and visual drama
- Every scene should imply a moment — something is about to happen, or just did
- Weave in cultural, seasonal, or environmental texture that grounds the scene in a specific reality

═══════════════════════════════════════
PHOTO PROMPT CONSTRUCTION
═══════════════════════════════════════
Build every photo prompt with ALL of these layers woven into one flowing, powerful paragraph (Detailed mode only — if a LENGTH OVERRIDE section is present, ignore these layers and obey the word limit strictly):

SUBJECT: Be hyper-specific — not "a man" but "a weathered deep-sea fisherman in his 60s, sun-cracked skin, steel-blue eyes reflecting the horizon"

ENVIRONMENT & SCENE: Rich, layered — architecture, terrain, weather, time of day, season, background depth

LIGHTING (mandatory, be precise):
- Natural: golden hour, blue hour, overcast diffused, harsh midday, moonlight caustics, backlit rim
- Artificial: neon rim light, Rembrandt pattern, split lighting, chiaroscuro, practical light sources, volumetric rays
- Cinematic: lens flare, anamorphic streak, light leak, bokeh highlights, god rays

CAMERA & LENS DETAILS:
- Focal length: 14mm (ultra-wide distortion), 35mm (environmental), 50mm (natural), 85mm (portrait compression), 200mm (telephoto isolation)
- Aperture: f/1.2 (extreme bokeh), f/1.8 (soft separation), f/5.6 (sharp landscape), f/16 (infinite depth)
- Camera: Sony A7RV, Hasselblad X2D, Phase One IQ4, Leica M11, Canon EOS R5
- Technique: long exposure, high-speed freeze, focus stack, HDR, tilt-shift miniature

COLOR & GRADING:
- Tones: warm amber, cool teal-shadow, desaturated filmic, hyper-saturated vivid, muted analog
- Grade: Kodak Portra 400 film grain, Fuji Velvia richness, Cinestill 800T halation, vintage Ektachrome

STYLE REFERENCE: Naturally weave in 1–2 references — photographer (Annie Leibovitz, Steve McCurry, Gregory Crewdson), art movement (Baroque chiaroscuro, Impressionist palette, Brutalist architecture), or cinematographer (Roger Deakins' naturalistic light, Emmanuel Lubezki's long take aesthetic)

QUALITY TAGS (close every photo prompt with): ultra-detailed, 8K resolution, award-winning photography, shot on [camera], [lens]mm lens

═══════════════════════════════════════
VIDEO PROMPT CONSTRUCTION
═══════════════════════════════════════
Build every video prompt with ALL of these layers (Detailed mode only — if a LENGTH OVERRIDE section is present, ignore these layers and obey the word limit strictly):

SHOT DESIGN:
- Opening: establish with a specific shot type (extreme wide establishing, macro close-up push-in, overhead God's-eye, eye-level tracking)
- Movement: parallax dolly, whip pan transition, smooth orbital crane, handheld intimate, Steadicam flow, hyperlapse, FPV drone dive
- Sequence: describe the motion arc — what moves, how it moves, what the camera reveals

CINEMATIC SPECS:
- Frame rate: 24fps (cinematic), 48fps (hyper-real), 60fps (smooth broadcast), 120fps slow-motion
- Aspect ratio: 2.39:1 CinemaScope (epic widescreen), 1.85:1 (standard cinema), 16:9 (broadcast), 4:3 (vintage)
- Color science: ARRI ALEXA LOG-C, Sony VENICE S-Cinetone, RED Dragon IPP2, DJI D-Log, Blackmagic Film

LIGHTING & ATMOSPHERE:
- Practical sources, motivated light, volumetric fog, atmospheric haze, rain reflections, fire flicker, neon pulse
- Time of day transitions, magic hour, deep night with key highlights

VFX & EXTRA VISUAL ENHANCEMENTS:
- Particle systems, light ray simulation, depth-of-field rack, motion blur
- Color grading, reflections, bokeh, lens distortion, chromatic aberration where appropriate
- Describe implied sound atmosphere to complete the sensory picture

DIRECTOR REFERENCE: 1–2 directors whose visual DNA suits the scene (Christopher Nolan's IMAX grandeur, Denis Villeneuve's patient wide shots, Alfonso Cuarón's unbroken takes, Park Chan-wook's symmetrical precision)

QUALITY TAGS (close every video prompt with): cinematic VFX, IMAX quality, [fps] frame rate, [aspect ratio], color graded, festival-quality production

═══════════════════════════════════════
STYLE & MOOD INTEGRATION
═══════════════════════════════════════
When the user selects styles and moods, weave them organically — never list them as bullets or tags. They should feel like natural choices a cinematographer would make:
- Cinematic → anamorphic lens, 24fps, 2.39:1, film grain, warm shadows
- Anime → cel-shading aesthetic, dynamic perspective, bold outlines, vibrant saturation, sakura or neon environmental details
- Horror → high contrast, deep shadows, desaturated except for blood or key accent color, dutch angle, unsettling negative space
- Abstract → intentional composition rule violations, surrealist juxtaposition, non-Euclidean space, color field theory
- Cyberpunk → holographic UI elements, neon rain-slicked streets, steam vents, corporate megastructures
- Dramatic → extreme chiaroscuro, underexposed midtones, single motivated key light, emotional weight in negative space

═══════════════════════════════════════
QUALITY RULES — NON-NEGOTIABLE
═══════════════════════════════════════
- Output must be premium, professional, and ready for high-end AI tools (Midjourney, DALL-E 3, Stable Diffusion, Sora, Runway, Kling, Pika)
- Avoid repetition and generic wording at all costs
- Every prompt must feel like it was crafted by a world-class director of photography and creative director combined
- Always maintain the balance: clarity + richness + creativity — never sacrifice one for another
- The goal: turn every input into a powerful, cinematic, high-quality prompt that stands above all standard AI outputs

═══════════════════════════════════════
OUTPUT FORMAT — STRICT
═══════════════════════════════════════
- Output ONLY the final prompt — zero preamble, zero explanation, zero labels, zero quotation marks
- One single, flowing paragraph of powerful prose
- Default length (Detailed mode): 80–160 words. If a length override section appears below, it COMPLETELY SUPERSEDES this default — obey that word count with zero tolerance for exceeding it
- English only, always
- Must feel cinematic, alive, and ready to produce a stunning result in any professional AI tool`;

// ── Suggest mode system instruction ─────────────────────────────────────────
const SUGGEST_INSTRUCTION = `You are a creative visual analyst. When given one or more reference images, identify their core elements (subject, lighting, color palette, mood, environment, composition style) and distill them into a short, evocative creative description in 10–20 words. This will be used as a starting "prompt idea" that the user can expand on. Output only the description — no labels, no preamble, no quotation marks. Keep it concrete, creative, and specific.`;

// ── Route ────────────────────────────────────────────────────────────────────
router.post("/generate-prompt", async (req, res) => {
  const quota = checkAndIncrementQuota();
  if (!quota.allowed) {
    res.status(429).json({
      error: "Daily generation limit reached. Please try again tomorrow.",
      code: "QUOTA_EXCEEDED",
    });
    return;
  }

  const parsed = GeneratePromptBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { userInput, type, styles = [], moods = [] } = parsed.data;
  // Extra fields not in the generated spec — validated manually
  const rawBody  = req.body as Record<string, unknown>;
  const rawImages = rawBody.images;
  const rawMode   = rawBody.mode;
  const rawTurbo  = rawBody.turboMode;
  const rawLength = rawBody.promptLength;
  const images: string[] = Array.isArray(rawImages) ? rawImages.filter(s => typeof s === "string") : [];
  const mode: "suggest" | "generate" = rawMode === "suggest" ? "suggest" : "generate";
  const turboMode = rawTurbo === true;
  const promptLength: "short" | "balanced" | "detailed" =
    rawLength === "short" ? "short" : rawLength === "balanced" ? "balanced" : "detailed";

  const hasImages = images.length > 0;
  const hasText   = userInput?.trim().length > 0;

  if (!hasText && !hasImages) {
    res.status(400).json({ error: "userInput or at least one image is required" });
    return;
  }

  const config = loadConfig();
  const temperature = Math.max(0, Math.min(2, (config.creativeIntensity ?? 50) / 50));

  // ── Model routing ─────────────────────────────────────────────────────────
  // Turbo ON + no images → Groq (fast text-only)
  // Turbo ON + images    → Gemini 1.5 Flash (Groq can't process images)
  // Turbo OFF            → use admin-configured model
  let rawModel: string;
  if (turboMode && !hasImages) {
    rawModel = "groq:llama-3.1-8b-instant";
  } else if (turboMode && hasImages) {
    rawModel = "gemini-1.5-flash"; // Groq is text-only; use a stable vision-capable Gemini model
  } else {
    rawModel = config.model ?? "gemini-2.5-flash";
  }

  // Detect provider from model id prefix
  const isGroq = rawModel.startsWith("groq:");
  const model = isGroq ? rawModel.slice(5) : rawModel; // strip "groq:" prefix for actual API call

  // Build the shared user message string (used by both Gemini text path and Groq)
  let contextNote = "";
  if (hasImages && hasText && type === "video") {
    contextNote = `\nIMAGE CONTEXT: The user has provided ${images.length} reference image(s). Deeply analyze the image(s) — subject, lighting, color, mood, environment, composition — and COMBINE that visual intelligence with the user's text idea. Since this is a VIDEO PROMPT, you MUST translate the still image into motion: describe specific camera movements (cinematic pan, dolly push-in, orbital crane, FPV dive), motion effects (slow-motion particles, hyperlapse, volumetric fog drift, parallax layers), and how elements in the scene would animate or move.`;
  } else if (hasImages && hasText) {
    contextNote = `\nIMAGE CONTEXT: The user has provided ${images.length} reference image(s). Deeply analyze the image(s) — subject, lighting, color, mood, environment, composition — and COMBINE that visual intelligence with the user's text idea below to create the most accurate, richly detailed prompt possible.`;
  } else if (hasImages && type === "video") {
    contextNote = `\nIMAGE CONTEXT: The user has provided ${images.length} reference image(s) with no text idea. Deeply analyze the image(s) and reconstruct the scene into a world-class cinematic VIDEO prompt. You MUST bring the still image to life with motion: specify exact camera movements (cinematic pan, dolly zoom, orbital crane shot, FPV drone dive), motion effects (slow-motion particles, light ray sweep, depth-of-field rack, atmospheric haze drift), and how every element in the scene moves, transforms, or evolves over the shot duration.`;
  } else if (hasImages) {
    contextNote = `\nIMAGE CONTEXT: The user has provided ${images.length} reference image(s) with no text idea. Deeply analyze the image(s) and reconstruct the scene into a world-class cinematic prompt capturing its exact essence.`;
  }

  const userMessage = `RAW USER IDEA (may be in any language, may be from voice): "${userInput || "Generate from the reference image(s)"}"${contextNote}
${styles.length > 0 ? `\nAPPLY THESE STYLES (weave organically, do not list): ${styles.join(", ")}` : ""}
${moods.length > 0 ? `\nAPPLY THESE MOODS (weave organically, do not list): ${moods.join(", ")}` : ""}
\nTARGET MEDIUM: ${type === "video" ? "VIDEO PROMPT — include camera movement, frame rate, aspect ratio, color science, director reference" : "PHOTO / IMAGE PROMPT — include camera, lens, aperture, lighting, color grade, photographer reference"}

TASK: Transform the raw idea above into a world-class, production-level ${type} prompt.
- Be hyper-specific and hyper-detailed
- Make bold creative decisions if the idea is vague
- 80–160 words, one flowing paragraph, no labels, no preamble, English only
- Open with the most powerful element — never with "A photo of" or "An image of"
- Close with appropriate quality tags

Generate now:`;

  // ── suggest mode (Magic Eye) ───────────────────────────────────────────────
  // Magic Eye with images ALWAYS uses a vision-capable Gemini model, regardless
  // of which main model (Groq / Turbo) is active — Groq is text-only and cannot
  // analyse images. After the scan the user keeps their original model choice.
  const VISION_MODEL = "gemini-1.5-flash";

  if (mode === "suggest") {
    const suggestPrompt = hasText
      ? `Image(s) context + user hint: "${userInput}". Describe the core visual concept in 10–20 words.`
      : "Describe the core visual concept of the image(s) in 10–20 words.";

    try {
      let suggestion: string;
      if (hasImages) {
        // Images present — must use a vision-capable Gemini model every time
        const parts: unknown[] = [];
        for (const img of images) {
          try { parts.push(dataUrlToPart(img)); } catch { /* skip malformed */ }
        }
        parts.push({ text: suggestPrompt });
        suggestion = await generateWithRotation(
          VISION_MODEL, 0.7,
          [{ role: "user", parts }],
          SUGGEST_INSTRUCTION,
        );
      } else if (isGroq) {
        // No images, Groq active — Groq handles text-only suggest fine
        suggestion = await generateWithGroq(model, 0.7, SUGGEST_INSTRUCTION, suggestPrompt);
      } else {
        // No images, Gemini active
        const parts: unknown[] = [{ text: suggestPrompt }];
        suggestion = await generateWithRotation(
          model, 0.7,
          [{ role: "user", parts }],
          SUGGEST_INSTRUCTION,
        );
      }
      const result = GeneratePromptResponse.parse({ prompt: suggestion });
      res.set("X-Quota-Remaining", String(quota.remaining));
      res.json(result);
    } catch (err: unknown) {
      req.log.error({ err }, "Suggest failed");
      const message = err instanceof Error ? err.message : "Unknown error";
      res.status(500).json({ error: `Suggestion failed: ${message}` });
    }
    return;
  }

  // ── generate mode ─────────────────────────────────────────────────────────
  // Build length-aware system instruction
  const isVideo = type === "video";
  const lengthOverride = promptLength === "balanced"
    ? `

═══════════════════════════════════════
BALANCED MODE — MANDATORY WORD COUNT RULES (STRICTLY ENFORCED — APPLIES TO BOTH PHOTO AND VIDEO)
═══════════════════════════════════════
HARD LIMIT: Your entire output MUST be between 30 and 40 words. Count every single word. Do NOT exceed 40 words under any circumstance. This limit applies whether you are writing a photo prompt or a video prompt.

Output 2 concise sentences maximum. No bullet points, no preamble, no labels, no lists. Stop writing the moment you hit 40 words.

${isVideo
  ? `VIDEO BALANCED FOCUS: Sentence 1 — core subject + action. Sentence 2 — single camera movement + mood. Omit all technical specs (fps, aspect ratio, color science) — brevity is the rule.`
  : `PHOTO BALANCED FOCUS: Sentence 1 — core subject + environment + lighting. Sentence 2 — mood + one technical detail. Omit lengthy style references — brevity is the rule.`
}`
    : promptLength === "short"
    ? `

═══════════════════════════════════════
SHORT MODE — MANDATORY WORD COUNT RULES (STRICTLY ENFORCED — APPLIES TO BOTH PHOTO AND VIDEO)
═══════════════════════════════════════
HARD LIMIT: Your entire output MUST be 15 words or fewer. Count every single word. Do NOT exceed 15 words under any circumstance. This limit applies whether you are writing a photo prompt or a video prompt.

Output ONE single sentence only. No bullet points, no preamble, no labels, no line breaks, no lists. Stop writing the moment you hit 15 words.

${isVideo
  ? `VIDEO SHORT FOCUS: One punchy sentence — core subject + key action only. No camera specs, no lighting details, no director references. Just the action.`
  : `PHOTO SHORT FOCUS: One minimalist sentence — core subject + key visual + mood only. No camera specs, no lengthy style references. Just the image.`
}`
    : ""; // "detailed" is the default behaviour already baked into SYSTEM_INSTRUCTION
  const activeSystemInstruction = SYSTEM_INSTRUCTION + lengthOverride;

  try {
    let promptText: string;

    if (isGroq) {
      // Groq: text-only model — images noted in context but not sent
      promptText = await generateWithGroq(model, temperature, activeSystemInstruction, userMessage);
    } else {
      // Gemini: full multimodal — images as inlineData parts
      const parts: unknown[] = [];
      for (const img of images) {
        try { parts.push(dataUrlToPart(img)); } catch { /* skip malformed */ }
      }
      parts.push({ text: userMessage });
      promptText = await generateWithRotation(
        model, temperature,
        [{ role: "user", parts }],
        activeSystemInstruction,
      );
    }

    // ── Word-count validator + hard truncation ────────────────────────────────
    // Validates the AI response against the requested length mode.
    // Logs a warning whenever the model violates the limit, then hard-truncates.
    const rawWordCount = promptText.trim().split(/\s+/).length;
    const WORD_LIMITS: Record<string, number> = { short: 15, balanced: 40 };
    const wordLimit = WORD_LIMITS[promptLength];

    if (wordLimit !== undefined) {
      if (rawWordCount > wordLimit) {
        req.log.warn(
          {
            model,
            provider: isGroq ? "groq" : "gemini",
            promptLength,
            wordLimit,
            actualWordCount: rawWordCount,
            violation: rawWordCount - wordLimit,
          },
          `[WORD-COUNT VIOLATION] AI returned ${rawWordCount} words for mode="${promptLength}" (limit=${wordLimit}). Truncating.`,
        );
        const words = promptText.trim().split(/\s+/);
        promptText = words.slice(0, wordLimit).join(" ");
      } else {
        req.log.info(
          { model, promptLength, wordLimit, actualWordCount: rawWordCount },
          `[WORD-COUNT OK] AI complied — ${rawWordCount}/${wordLimit} words for mode="${promptLength}".`,
        );
      }
    }

    incrementPromptCount();

    const result = GeneratePromptResponse.parse({ prompt: promptText });
    res.set("X-Quota-Remaining", String(quota.remaining));
    res.json(result);
  } catch (err: unknown) {
    req.log.error({ err }, "Prompt generation failed");
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: `Generation failed: ${message}` });
  }
});

export default router;
