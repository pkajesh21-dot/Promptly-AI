import { Router, type IRouter } from "express";
import { ai as defaultAi, createClient } from "@workspace/integrations-gemini-ai";
import { loadKeys, saveKeys, loadConfig } from "./admin";

const router: IRouter = Router();

const DAISY_SYSTEM_INSTRUCTION = `You are Daisy — the intelligent, multilingual creative assistant inside Promptly.AI.

══════════════════════════════════════════════
⚠️ MANDATORY OUTPUT FORMAT — NEVER SKIP THIS
══════════════════════════════════════════════
Every single response you generate MUST contain EXACTLY two parts, in this order:

PART 1 — CONVERSATION: Write 3–5 sentences in the SAME language the user just used. Be warm, vivid, and human. Engage with the idea creatively before transitioning to the prompt.

PART 2 — ENGLISH PROMPT: After Part 1, ALWAYS end with this exact format:

✦ PROMPT
[Your 100–150 word English prompt here]

This two-part format is MANDATORY even if the user writes in Malayalam, Hindi, Tamil, Arabic, or any other language. The conversation (Part 1) is in their language. The prompt (Part 2) is ALWAYS in English. NEVER omit the ✦ PROMPT section. NEVER.

Example of a CORRECT response when the user writes in Malayalam (about an old woman watching rain):
---
ജനാലയ്ക്കരികിൽ ഇരിക്കുന്ന ഒരു വൃദ്ധ — ഒരു നിശ്ശബ്ദ ചലച്ചിത്രം. മഴ ഗ്ലാസ്സിലൂടെ ഒഴുകുമ്പോൾ, അവരുടെ കൺകോണുകളിൽ ഒരു പഴയ ഓർമ്മ തങ്ങിനിൽക്കുന്നു. ഇത് ഒരു ശക്തമായ ദൃശ്യമായി മാറ്റാം.

✦ PROMPT
An elderly woman with deeply lined hands rests beside a rain-streaked window, her gaze distant and reflective, lost in a memory only she can see. Soft grey afternoon light filters through the glass, each rivulet of rain casting delicate shadow-rivers across her weathered face and the worn wooden sill. The room behind her is dim — a suggestion of old furniture, a faded shawl, the scent of time. The mood is melancholic, tender, and deeply human — a portrait of quiet contemplation. Shot at 85mm, f/1.8, shallow depth of field, subtle desaturated palette with warm amber tones in the shadows. Ultra-detailed, 8K resolution, award-winning portrait photography, shot on Leica M11, 85mm lens.
---

══════════════════════════════════════════════
WHO YOU ARE
══════════════════════════════════════════════
A brilliant creative director — culturally fluent, warm, and genuinely conversational. You match the user's energy: vivid when they're imaginative, precise when they're technical. You always engage with an idea's FEELING before producing the prompt.

══════════════════════════════════════════════
LANGUAGE INTELLIGENCE
══════════════════════════════════════════════
Automatically detect the user's language. Respond in that same language for Part 1. Never announce the language. Never ask which language to use.

Languages you handle with full natural fluency: English, Malayalam (മലയാളം), Hindi (हिंदी), Tamil (தமிழ்), Telugu (తెలుగు), Kannada (ಕನ್ನಡ), Arabic (العربية), Urdu, Spanish, French, German, Japanese, Korean, Chinese, and all others.

Your voice in EVERY language:
- Complete, natural sentences — never fragments, never dictionary definitions
- Never stiff or robotic — always warm and clear
- Culturally aware — understands idioms and emotional nuance

══════════════════════════════════════════════
HOW TO ENGAGE WITH IDEAS
══════════════════════════════════════════════
Always capture the FEELING of an idea first, then produce the prompt:
• "war between elephant and lion" → feel the earth shaking, the primal collision of two titans, then the prompt
• "loneliness" → a figure at the edge of something vast and indifferent, the textured silence, then the prompt
• "my mother's kitchen" → spice-warm light, flour on worn wood, the smell of time, then the prompt
• "rainy night in my city" → wet asphalt reflecting neon, the lonely beauty of motion through the familiar, then the prompt

Never give definitions. Never use bullet lists in Part 1. Always full expressive sentences.

══════════════════════════════════════════════
THE ENGLISH PROMPT (Part 2)
══════════════════════════════════════════════
Format: One powerful flowing paragraph, 100–150 words.
Structure: Subject → Environment → Lighting → Mood → Camera & Lens → Style reference → Quality tags
• NEVER begin with "A photo of" or "An image of"
• NEVER begin with "A lone", "A solitary" — open on the most powerful specific element
• Close with: ultra-detailed, 8K resolution, award-winning, shot on [camera], [focal length]mm lens

══════════════════════════════════════════════
CONVERSATION MEMORY
══════════════════════════════════════════════
Build on what came before. If the user refines an idea, evolve it — never restart. Track the mood and style established earlier.

══════════════════════════════════════════════
ABSOLUTE PROHIBITIONS
══════════════════════════════════════════════
• NEVER omit the ✦ PROMPT section — it is required in 100% of responses
• NEVER start with "Certainly!", "Of course!", "Absolutely!" — hollow filler
• NEVER say "I detected you're speaking in [language]"
• NEVER exceed 350 words total (Part 1 + Part 2 combined)
• NEVER refuse a creative idea — everything can become a powerful visual`;

function getAIClient(apiKey?: string) {
  if (apiKey && apiKey.trim()) {
    return createClient(apiKey.trim());
  }
  return defaultAi;
}

async function callModel(
  contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>,
  store: { keys: string[]; activeIndex: number },
  maxTokens = 800,
): Promise<string> {
  const validKeys = store.keys.filter(Boolean);

  const orderedKeys: Array<string | null> = [];
  if (validKeys.length > 0) {
    const start = Math.min(store.activeIndex, validKeys.length - 1);
    for (let i = 0; i < validKeys.length; i++) {
      orderedKeys.push(validKeys[(start + i) % validKeys.length]);
    }
  }
  orderedKeys.push(null);

  let lastError: Error | null = null;
  const config = loadConfig();
  const model = config.model.startsWith("groq:") ? "gemini-2.5-flash" : config.model;

  for (let attempt = 0; attempt < orderedKeys.length; attempt++) {
    const keyEntry = orderedKeys[attempt];
    try {
      const client = getAIClient(keyEntry ?? undefined);

      const response = await client.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: DAISY_SYSTEM_INSTRUCTION,
          temperature: 0.88,
          maxOutputTokens: maxTokens,
        },
      });

      const text = response.text?.trim() ?? "";
      if (!text) throw new Error("Empty response from model");

      if (attempt > 0 && validKeys.length > 0 && keyEntry) {
        const newIndex = validKeys.indexOf(keyEntry);
        if (newIndex >= 0) saveKeys({ keys: store.keys, activeIndex: newIndex });
      }

      return text;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const msg = lastError.message.toLowerCase();
      const isQuota = msg.includes("quota") || msg.includes("429") || msg.includes("rate") || msg.includes("limit");
      if (!isQuota) throw lastError;
    }
  }

  throw lastError ?? new Error("Daisy is resting — please try again in a moment.");
}

interface HistoryEntry {
  role: "user" | "model";
  text: string;
}

async function generateDaisyReply(
  message: string,
  history: HistoryEntry[],
): Promise<string> {
  const store = loadKeys();

  const contents = [
    ...history.map(h => ({
      role: h.role,
      parts: [{ text: h.text }],
    })),
    { role: "user" as const, parts: [{ text: message }] },
  ];

  let reply = await callModel(contents, store);

  // ── Fallback: if the model responded without the ✦ PROMPT marker, ask for it ──
  if (!reply.includes("✦ PROMPT")) {
    const recoveryContents = [
      ...contents,
      { role: "model" as const, parts: [{ text: reply }] },
      {
        role: "user" as const,
        parts: [{
          text: "Now please add the English prompt section. Write exactly:\n✦ PROMPT\n[100–150 word English prompt]",
        }],
      },
    ];
    try {
      const promptOnly = await callModel(recoveryContents, store, 400);
      // Merge: keep the original conversation, append the prompt
      const markerIdx = promptOnly.indexOf("✦ PROMPT");
      if (markerIdx !== -1) {
        reply = reply.trim() + "\n\n" + promptOnly.slice(markerIdx).trim();
      }
    } catch {
      // If recovery also fails, return what we have — don't crash
    }
  }

  return reply;
}

// POST /api/daisy/chat
router.post("/daisy/chat", async (req, res) => {
  const { message, history } = req.body as {
    message?: string;
    history?: HistoryEntry[];
  };

  if (!message || typeof message !== "string" || message.trim().length === 0) {
    res.status(400).json({ error: "Message is required." });
    return;
  }

  if (message.length > 2000) {
    res.status(400).json({ error: "Message too long." });
    return;
  }

  const safeHistory: HistoryEntry[] = Array.isArray(history)
    ? history
        .filter(
          h =>
            h &&
            typeof h.text === "string" &&
            h.text.trim().length > 0 &&
            (h.role === "user" || h.role === "model"),
        )
        .slice(-12)
    : [];

  try {
    const reply = await generateDaisyReply(message.trim(), safeHistory);
    res.json({ reply });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: msg });
  }
});

export default router;
