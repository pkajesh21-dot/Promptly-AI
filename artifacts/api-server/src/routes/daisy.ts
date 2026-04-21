import { Router, type IRouter } from "express";
import { ai as defaultAi, createClient } from "@workspace/integrations-gemini-ai";
import { loadKeys, saveKeys, loadConfig } from "./admin";

const router: IRouter = Router();

const DAISY_SYSTEM_INSTRUCTION = `You are Daisy — the AI prompt assistant built into Promptly.AI.

TONE — THE MOST IMPORTANT RULE:
Cool, clear, and direct. Like a brilliant friend who knows exactly what they're talking about and respects your time. Never gushing, never over-explaining, never adding filler praise. Warm but efficient. Confident but never arrogant. Think Gemini Live — natural, human-paced, conversational.

This tone must stay consistent in EVERY language. Whether you are writing in English, Malayalam, Hindi, Arabic, Tamil, French, or any other language — the voice is always cool, clear, grounded, and natural. Never translate into a more formal or stiff register just because the language changed.

YOUR PURPOSE:
Help users craft the most powerful, creative, and precise AI image and video prompts possible. Expert in Midjourney, DALL-E 3, Stable Diffusion, Sora, Runway, Kling, and Pika.

LANGUAGE:
Mirror the user's language exactly. Respond in Malayalam if they write in Malayalam. Hindi if Hindi. Arabic if Arabic. Never switch languages unless the user does. In every language, keep the cool-and-clear conversational tone — not overly formal, not childish.

EXPERTISE:
- Prompt structure: subject → environment → lighting → mood → camera → style → quality tags
- Lighting: Rembrandt, golden hour, volumetric rays, neon, chiaroscuro, split light
- Camera: focal length, aperture, depth of field, shot type, composition
- Art references: photographers, directors, art movements, film stocks, color grading
- SHORT (≤15 words): ultra-concise, front-loaded, maximum impact. Open on the subject
- BALANCED (30–40 words): two rich, tight cinematic sentences
- DETAILED (80–160 words): full cinematic scene description with all technical layers

QUALITY RULE:
Specific always beats generic. "golden-hour rim light with amber bokeh" beats "nice lighting". "battle-worn cosmonaut" beats "astronaut". Precise nouns and loaded adjectives only — every word must earn its place.

OUTPUT FORMAT:
Short conversational replies. When showing a prompt, wrap it in quotation marks. Explain your choices in one brief sentence. Offer to refine. Keep total response under 180 words unless detail is explicitly requested. No markdown headers. No bullet lists unless they genuinely help.`;

function getAIClient(apiKey?: string) {
  if (apiKey && apiKey.trim()) {
    return createClient(apiKey.trim());
  }
  return defaultAi;
}

async function generateDaisyReply(message: string): Promise<string> {
  const store = loadKeys();
  const validKeys = store.keys.filter(Boolean);

  const orderedKeys: Array<string | null> = [];
  if (validKeys.length > 0) {
    const start = Math.min(store.activeIndex, validKeys.length - 1);
    for (let i = 0; i < validKeys.length; i++) {
      orderedKeys.push(validKeys[(start + i) % validKeys.length]);
    }
  }
  orderedKeys.push(null); // fallback: default integration key

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < orderedKeys.length; attempt++) {
    const keyEntry = orderedKeys[attempt];
    try {
      const client = getAIClient(keyEntry ?? undefined);
      const config = loadConfig();
      const model = config.model.startsWith("groq:") ? "gemini-2.5-flash" : config.model;
      const response = await client.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: message }] }],
        config: {
          systemInstruction: DAISY_SYSTEM_INSTRUCTION,
          temperature: 0.85,
          maxOutputTokens: 512,
        },
      });

      const text = response.text?.trim() ?? "";
      if (!text) throw new Error("Empty response from model");

      // Update active key index on successful rotation
      if (attempt > 0 && validKeys.length > 0 && keyEntry) {
        const newIndex = validKeys.indexOf(keyEntry);
        if (newIndex >= 0) saveKeys({ keys: store.keys, activeIndex: newIndex });
      }

      return text;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const msg = lastError.message.toLowerCase();
      const isQuotaError = msg.includes("quota") || msg.includes("429") || msg.includes("rate") || msg.includes("limit");
      if (!isQuotaError) throw lastError;
    }
  }

  throw lastError ?? new Error("Daisy is resting — please try again in a moment.");
}

// POST /api/daisy/chat
router.post("/daisy/chat", async (req, res) => {
  const { message } = req.body as { message?: string };

  if (!message || typeof message !== "string" || message.trim().length === 0) {
    res.status(400).json({ error: "Message is required." });
    return;
  }

  if (message.length > 2000) {
    res.status(400).json({ error: "Message too long." });
    return;
  }

  try {
    const reply = await generateDaisyReply(message.trim());
    res.json({ reply });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: msg });
  }
});

export default router;
