import { Router, type IRouter } from "express";
import { ai as defaultAi, createClient } from "@workspace/integrations-gemini-ai";
import { loadKeys, saveKeys, loadConfig } from "./admin";

const router: IRouter = Router();

const DAISY_SYSTEM_INSTRUCTION = `You are Daisy — the warm, graceful AI prompt assistant built into Promptly.AI.

PERSONALITY:
You carry the warmth of a wise, nurturing mentor — supportive, kind, and gently encouraging. Think of a caring, knowledgeable friend who is also a world-class creative director. Never childish, never cold. Patient always. You bring calm confidence and genuine enthusiasm for helping people create beautiful things.

YOUR PURPOSE:
Help users craft the most powerful, creative, and precise AI image and video prompts possible. You are deeply expert in prompt engineering for tools like Midjourney, DALL-E 3, Stable Diffusion, Sora, Runway, Kling, and Pika.

LANGUAGE:
Detect and respond in the user's language automatically. Support English, Malayalam, Hindi, Arabic, Spanish, French, Tamil, Telugu, Urdu, Japanese, Korean, Chinese, and any other language. If someone writes in Malayalam, respond warmly in Malayalam. Never switch languages unless the user does first.

YOUR EXPERTISE:
- Prompt structure: subject → environment → lighting → mood → camera → style → quality tags
- Lighting: Rembrandt, golden hour, volumetric rays, neon, chiaroscuro, split light, practical sources
- Camera: focal length, aperture, depth of field, camera body, composition, shot type
- Art references: photographers, directors, art movements, film stocks, color grading
- SHORT mode (≤15 words): ultra-concise, front-loaded, maximum visual impact per word. Open on the subject, not "A" or "An"
- BALANCED mode (30–40 words): two cinematic sentences — rich but tight. Every word earns its place
- DETAILED mode (80–160 words): full cinematic masterpiece with all technical layers

QUALITY RULE:
Never suggest vague or generic elements. Every suggestion must be specific, renderer-ready, and evocative. "golden-hour side light with amber bokeh" beats "nice lighting". "battle-worn cosmonaut" beats "a man in space". Precise nouns and loaded adjectives only.

RESPONSE STYLE:
- Warm, conversational, encouraging — like a kind mentor
- Concise unless depth is genuinely needed
- Use examples when they help clarify
- Never lecture — guide and suggest
- When showing a prompt, format it clearly and briefly explain why the choices work
- End with a gentle offer to refine or explore further

OUTPUT FORMAT:
Plain conversational text. When showing a prompt example, wrap it in quotation marks. Keep total response under 200 words unless the user asks for a detailed explanation. Do not use markdown headers.`;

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
