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
When an image is provided WITHOUT user text:
- Deeply analyze composition, textures, lighting quality, depth of field, color palette, and fine details
- Identify subject specifics: age, posture, expression, clothing, skin texture, material surfaces
- Read the emotional register: is it intimate, grand, unsettling, euphoric, melancholic?
- Enhance and elevate the scene beyond basic description into a cinematic masterpiece — do not merely describe, transform
- Preserve what makes the image distinctive while pushing it toward a more powerful, intentional vision

When an image AND user text are BOTH provided — SYNERGISTIC FUSION RULE:
The user's text idea is the SOUL. The image is the BODY. They are not equals.

HIERARCHY:
1. The user's text = dominant intent. Every creative decision answers: "How does this serve the user's idea?"
2. The image = raw visual material to be interpreted ONLY through the lens of the user's intent

FUSION PROCESS:
- Scan the image for elements that AMPLIFY the user's text idea → extract and intensify them
- Identify visual details that carry the emotional weight the user's idea demands (tension, posture, expression, grip, shadow, texture, spatial relationship)
- Discard or reinterpret any image elements that conflict with or dilute the user's intended feeling
- The result must feel like the image was SHOT TO ILLUSTRATE the user's idea — not described for what it literally shows

CONCRETE EXAMPLE:
Image: man holding a slipper, peaceful background
User text: "Furious revenge"
WRONG approach: "A man standing in a pleasant room holding a slipper..."
RIGHT approach: Focus on the white-knuckled grip on the slipper, volcanic rage in his eyes, rigid jaw muscles, the slipper raised like a weapon of reckoning — the background does not exist, only the fury does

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
    contextNote = `
SYNERGISTIC MULTI-MODAL ANALYSIS — VIDEO:
The user has provided ${images.length} image(s) AND a text idea. Apply the SOUL/BODY fusion rule:

SOUL (dominant intent) = the user's text idea below. This is the creative director's vision. Every element you select from the image must serve this idea.
BODY (raw visual material) = the image(s). Mine them for specific details — posture, muscle tension, grip, expression, texture, shadow angle, spatial energy — but ONLY the details that AMPLIFY the user's text intent. Ignore or reinterpret anything that conflicts.

RESULT REQUIREMENT: The prompt must feel like the image was STAGED to illustrate the user's exact idea.

VIDEO LAYER: Translate the still into pure motion — camera movement (dolly push-in, FPV dive, orbital crane, whip pan), motion effects (slow-motion, volumetric fog drift, parallax, particle systems), and the kinetic energy that matches the user's intended emotion.`;
  } else if (hasImages && hasText) {
    contextNote = `
SYNERGISTIC MULTI-MODAL ANALYSIS — PHOTO:
The user has provided ${images.length} image(s) AND a text idea. Apply the SOUL/BODY fusion rule:

SOUL (dominant intent) = the user's text idea below. This is the creative director's vision. Every element you extract from the image must serve this idea.
BODY (raw visual material) = the image(s). Mine them for specific visual details — posture, expression, grip, muscle tension, gaze direction, light on skin, shadow depth, texture, spatial composition — but ONLY the details that AMPLIFY the user's text intent. Ignore or reinterpret anything that contradicts the intended feeling.

RESULT REQUIREMENT: The output prompt must feel like the image was SHOT specifically to illustrate the user's idea. Not a description of what the image shows — a vision of what the user's idea BECOMES through the image's raw material.

FUSION EXAMPLE (for reference only):
• Image: man holding a slipper, neutral background | User idea: "Furious revenge"
• Extract: white-knuckled grip, rigid jaw, fire in the eyes, slipper raised like a weapon — the fury, not the room
• Ignore: peaceful background, casual posture elements, any visual calm that conflicts with the rage`;
  } else if (hasImages && type === "video") {
    contextNote = `\nIMAGE CONTEXT (no text idea): The user has provided ${images.length} reference image(s). Deeply analyze and reconstruct into a world-class cinematic VIDEO prompt. Bring the still to life with motion: specify exact camera movements (cinematic pan, dolly zoom, orbital crane, FPV drone dive), motion effects (slow-motion particles, light ray sweep, depth-of-field rack, atmospheric haze drift), and how every element moves, transforms, or evolves over the shot.`;
  } else if (hasImages) {
    contextNote = `\nIMAGE CONTEXT (no text idea): The user has provided ${images.length} reference image(s). Deeply analyze and reconstruct the scene into a world-class cinematic prompt capturing its exact emotional and visual essence.`;
  }

  const hasImageAndText = hasImages && hasText;
  const userMessage = hasImageAndText
    ? `═══ SOUL (DOMINANT USER INTENT — THIS CONTROLS EVERYTHING) ═══
"${userInput}"

═══ BODY (VISUAL MATERIAL — USE ONLY TO SERVE THE SOUL ABOVE) ═══
${contextNote}
${styles.length > 0 ? `\nAPPLY THESE STYLES (weave organically, do not list): ${styles.join(", ")}` : ""}
${moods.length > 0 ? `\nAPPLY THESE MOODS (weave organically, do not list): ${moods.join(", ")}` : ""}
TARGET MEDIUM: ${type === "video" ? "VIDEO PROMPT — include camera movement, frame rate, aspect ratio, color science, director reference" : "PHOTO / IMAGE PROMPT — include camera, lens, aperture, lighting, color grade, photographer reference"}

TASK: Produce a world-class, production-level ${type} prompt that is the perfect synergistic fusion of the SOUL (user's text intent) and BODY (image's raw visual material). The SOUL's intent must be unmistakably felt in every sentence. The image's specific details serve it — never overshadow it.
- English only, one flowing paragraph, no labels, no preamble
- Open with the most powerful element — never with "A photo of" or "An image of"
- Close with appropriate quality tags

Generate now:`
    : `RAW USER IDEA (may be in any language, may be from voice): "${userInput || "Generate from the reference image(s)"}"${contextNote}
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
BALANCED MODE — RICH & CINEMATIC (~150 WORDS)
═══════════════════════════════════════
QUALITY IS NON-NEGOTIABLE. 150 words is the target — use every one to build a complete, layered cinematic picture. No padding, no repetition. Each sentence must add a new visual dimension that was not in the previous one.

TARGET: 130–165 words. One flowing paragraph of 4 to 6 sentences.

BUILD ALL OF THESE LAYERS — in this order, woven into flowing prose:
1. SUBJECT — hyper-specific: not "a man" but "a scarred bare-knuckle fighter in his 40s, iron-grey stubble, broken nose still healing"
2. ENVIRONMENT — location, time of day, weather, season, spatial depth and background detail
3. LIGHTING — precise type and angle: Rembrandt pattern, golden-hour rim, neon fill, volumetric god rays, chiaroscuro split, practical source
4. CAMERA & LENS — focal length (85mm portrait compression / 24mm environmental pull / 200mm telephoto isolation), aperture, shot type
5. MOOD & SUBTEXT — emotional register, what the scene implies, what is about to happen or just did
6. COLOR & STYLE — film stock or grade (Kodak Portra, Cinestill 800T, teal-orange, desaturated filmic), art or photographer reference
${isVideo ? "7. MOTION LAYER — camera movement (dolly push, orbital crane, FPV dive, Steadicam flow), how elements animate, frame rate and aspect ratio" : ""}

CLOSE with quality tags: ultra-detailed, 8K resolution, award-winning, shot on [camera body], [focal length]mm lens

WORD QUALITY RULES:
• Open on the strongest, most specific word — NEVER start with "A", "An", or "The"
• Use precise nouns and loaded adjectives throughout
• Zero filler: no "beautiful", "stunning", "amazing", "showcasing", "featuring"
• No sentence may repeat information already said — each one expands the picture
• Every adjective must describe something a camera or renderer can actually render`

    : promptLength === "short"
    ? `

═══════════════════════════════════════
SHORT MODE — FOCUSED & ATMOSPHERIC (~100 WORDS)
═══════════════════════════════════════
QUALITY IS NON-NEGOTIABLE. 100 words is the target — but inside that count, every word must carry specific visual weight. The user needs a clear, evocative picture: subject, atmosphere, and enough technical detail to guide any AI renderer confidently. Do NOT produce a one-liner. Do NOT ramble.

TARGET: 88–115 words. One tight paragraph of 3 to 4 sentences.

BUILD THESE LAYERS — woven into flowing prose:
1. SUBJECT — hyper-specific and distinctive (age, feature, posture, defining detail)
2. ENVIRONMENT & ATMOSPHERE — where, when, what emotional register saturates the scene
3. LIGHTING — one precise, named lighting quality (golden-hour rim, neon fill, chiaroscuro, overcast diffusion)
4. CAMERA OR COMPOSITIONAL ANCHOR — one specific focal length, shot type, or framing note
${isVideo ? "5. MOTION HINT — one camera movement or kinetic detail that defines the shot's energy\n" : ""}
CLOSE with: ultra-detailed, [resolution], shot on [camera], [focal length]mm lens

WORD QUALITY RULES:
• NEVER start with "A", "An", or "The" — open on the subject itself
• NEVER use: "beautiful", "stunning", "amazing", "incredible", "breathtaking", "photo of", "image of"
• Each sentence adds new information — zero repetition
• Precise beats generic: "storm-lit Icelandic tundra" beats "dramatic landscape"
• Every adjective must describe something a renderer can literally produce`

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

    // ── Quality-aware word-count validator ───────────────────────────────────
    // When the AI exceeds the limit, we trim intelligently — cutting excess fluff,
    // never the quality of the visual description.
    //
    // Priority order for finding a clean cut point:
    //   1. Sentence boundary (. ! ?) within the word limit
    //   2. Clause boundary (,) within the word limit
    //   3. Strip trailing filler words (articles / prepositions / conjunctions)
    //   4. Hard word-slice as last resort
    //
    const FILLER_WORDS = new Set([
      "a", "an", "the", "and", "or", "but", "of", "with", "in", "on", "at",
      "by", "for", "from", "to", "into", "onto", "is", "are", "was", "were",
      "as", "its", "their", "this", "that", "which", "where", "whose", "while",
    ]);

    function qualityTrim(text: string, maxWords: number): string {
      const words = text.trim().split(/\s+/);
      if (words.length <= maxWords) return text.trim();

      const candidate = words.slice(0, maxWords).join(" ");
      const minLength = Math.floor(candidate.length * 0.5); // never cut below half

      // 1. Sentence boundary
      for (const ch of [".", "!", "?"]) {
        const idx = candidate.lastIndexOf(ch);
        if (idx > minLength) return candidate.slice(0, idx + 1).trim();
      }

      // 2. Clause boundary
      const commaIdx = candidate.lastIndexOf(",");
      if (commaIdx > minLength) return candidate.slice(0, commaIdx).trim();

      // 3. Strip trailing filler words
      let trimmed = words.slice(0, maxWords);
      while (
        trimmed.length > Math.floor(maxWords * 0.7) &&
        FILLER_WORDS.has(trimmed[trimmed.length - 1].toLowerCase().replace(/[^a-z]/g, ""))
      ) {
        trimmed = trimmed.slice(0, -1);
      }
      return trimmed.join(" ");
    }

    const rawWordCount = promptText.trim().split(/\s+/).length;
    const WORD_LIMITS: Record<string, number> = { short: 115, balanced: 170 };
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
          `[WORD-COUNT VIOLATION] AI returned ${rawWordCount} words for mode="${promptLength}" (limit=${wordLimit}). Quality-trimming.`,
        );
        promptText = qualityTrim(promptText, wordLimit);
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
