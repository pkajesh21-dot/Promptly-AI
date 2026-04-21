import React, { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Send, Mic, MicOff, Volume2, VolumeX, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Message {
  id: string;
  role: "user" | "daisy";
  text: string;
  ts: number;
}

const DAISY_GREETING =
  "Hi, I'm Daisy. I'm here to help you craft precise, powerful AI prompts — in any language. What are you creating today?";

function uid() {
  return Math.random().toString(36).slice(2);
}

// ── Language detection from Unicode script ────────────────────────────────────
function detectLang(text: string): string {
  const counts: Record<string, number> = {};
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x0d00 && cp <= 0x0d7f) counts["ml"] = (counts["ml"] ?? 0) + 1;        // Malayalam
    else if (cp >= 0x0900 && cp <= 0x097f) counts["hi"] = (counts["hi"] ?? 0) + 1;   // Devanagari
    else if (cp >= 0x0600 && cp <= 0x06ff) counts["ar"] = (counts["ar"] ?? 0) + 1;   // Arabic
    else if (cp >= 0x0b80 && cp <= 0x0bff) counts["ta"] = (counts["ta"] ?? 0) + 1;   // Tamil
    else if (cp >= 0x0c00 && cp <= 0x0c7f) counts["te"] = (counts["te"] ?? 0) + 1;   // Telugu
    else if (cp >= 0x0a00 && cp <= 0x0a7f) counts["pa"] = (counts["pa"] ?? 0) + 1;   // Punjabi/Gurmukhi
    else if (cp >= 0x4e00 && cp <= 0x9fff) counts["zh"] = (counts["zh"] ?? 0) + 1;   // Chinese
    else if (cp >= 0xac00 && cp <= 0xd7af) counts["ko"] = (counts["ko"] ?? 0) + 1;   // Korean
    else if ((cp >= 0x3040 && cp <= 0x309f) || (cp >= 0x30a0 && cp <= 0x30ff))
      counts["ja"] = (counts["ja"] ?? 0) + 1;                                          // Japanese
  }

  // Find the most-represented non-Latin script
  let topLang = "en";
  let topCount = 3; // need at least 3 chars to declare a language
  for (const [lang, count] of Object.entries(counts)) {
    if (count > topCount) { topCount = count; topLang = lang; }
  }
  return topLang;
}

// ── Voice synthesis ───────────────────────────────────────────────────────────
const LANG_LOCALE_MAP: Record<string, string> = {
  ml: "ml-IN", hi: "hi-IN", ar: "ar-SA", ta: "ta-IN", te: "te-IN",
  pa: "pa-IN", zh: "zh-CN", ko: "ko-KR", ja: "ja-JP",
  fr: "fr-FR", es: "es-ES", de: "de-DE", pt: "pt-BR",
};

// Preferred English voice names (warm/clear female voices)
const EN_PREFERRED = [
  "Google UK English Female", "Samantha", "Karen",
  "Moira", "Tessa", "Victoria", "Fiona", "Allison", "Ava",
  "Microsoft Hazel", "Microsoft Zira",
];

function getBestVoice(lang: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const locale = LANG_LOCALE_MAP[lang] ?? null;

  if (locale) {
    // 1. Exact locale match, prefer neural/online voices
    const exact = voices.filter(v => v.lang === locale || v.lang.startsWith(lang));
    // Prefer Google neural voices (they're online and very natural)
    const neural = exact.find(v => v.name.startsWith("Google") || v.name.includes("Neural"));
    if (neural) return neural;
    if (exact.length) return exact[0];
  }

  if (lang === "en") {
    for (const name of EN_PREFERRED) {
      const v = voices.find(v => v.name.includes(name));
      if (v) return v;
    }
    return voices.find(v => v.name.toLowerCase().includes("female")) ?? voices[0];
  }

  return voices[0] ?? null;
}

function speak(text: string) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();

  const lang = detectLang(text);
  const locale = LANG_LOCALE_MAP[lang] ?? "en-US";

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = locale;            // critical: tells the engine which language
  utter.rate = lang === "en" ? 0.97 : 1.0;   // near-natural speed
  utter.pitch = 1.0;              // natural pitch — no artificial lowering
  utter.volume = 1;

  const voice = getBestVoice(lang);
  if (voice) utter.voice = voice;

  window.speechSynthesis.speak(utter);
}

function stopSpeaking() {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

// ── Minimalist Daisy dot icon ─────────────────────────────────────────────────
function DaisyMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      {Array.from({ length: 8 }).map((_, i) => {
        const angle = (i * 360) / 8;
        const rad = (angle * Math.PI) / 180;
        const cx = 16 + Math.cos(rad) * 8.5;
        const cy = 16 + Math.sin(rad) * 8.5;
        return (
          <ellipse
            key={i}
            cx={cx} cy={cy} rx="3" ry="4.8"
            transform={`rotate(${angle} ${cx} ${cy})`}
            fill="white" fillOpacity="0.9"
          />
        );
      })}
      <circle cx="16" cy="16" r="5" fill="#fde68a" />
      <circle cx="16" cy="16" r="3.2" fill="#fbbf24" />
    </svg>
  );
}

// ── Typing dots ───────────────────────────────────────────────────────────────
function TypingDots() {
  return (
    <div className="flex items-center gap-1 px-3 py-2">
      {[0, 1, 2].map(i => (
        <motion.span
          key={i}
          className="w-1.5 h-1.5 rounded-full bg-white/40"
          animate={{ opacity: [0.25, 1, 0.25], y: [0, -3, 0] }}
          transition={{ duration: 0.9, delay: i * 0.18, repeat: Infinity }}
        />
      ))}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export function DaisyAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { id: uid(), role: "daisy", text: DAISY_GREETING, ts: Date.now() },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [hasNewMessage, setHasNewMessage] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 300);
      setHasNewMessage(false);
      setShowClearConfirm(false);
    } else {
      stopSpeaking();
    }
  }, [isOpen]);

  // Pre-load voices (some browsers load them lazily)
  useEffect(() => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
  }, []);

  const sendMessage = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

    setShowClearConfirm(false);
    const userMsg: Message = { id: uid(), role: "user", text: trimmed, ts: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/daisy/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });

      const data = await res.json() as { reply?: string; error?: string };
      const reply = data.reply ?? "I'm having a little trouble right now — please try again in a moment.";

      const daisyMsg: Message = { id: uid(), role: "daisy", text: reply, ts: Date.now() };
      setMessages(prev => [...prev, daisyMsg]);

      if (!isOpen) setHasNewMessage(true);
      if (voiceEnabled) speak(reply);
    } catch {
      const fallback = "Connection lost for a moment. Please try again.";
      setMessages(prev => [...prev, { id: uid(), role: "daisy", text: fallback, ts: Date.now() }]);
      if (voiceEnabled) speak(fallback);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, isOpen, voiceEnabled]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const clearChat = () => {
    if (!showClearConfirm) { setShowClearConfirm(true); return; }
    stopSpeaking();
    setMessages([{ id: uid(), role: "daisy", text: DAISY_GREETING, ts: Date.now() }]);
    setInput("");
    setShowClearConfirm(false);
  };

  const toggleVoice = () => {
    if (voiceEnabled) stopSpeaking();
    setVoiceEnabled(v => !v);
  };

  const toggleMic = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognitionAPI = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new SpeechRecognitionAPI() as any;
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = navigator.language || "en-US";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      const transcript: string = e.results[0]?.[0]?.transcript ?? "";
      if (transcript) sendMessage(transcript);
    };
    rec.onend = () => setIsListening(false);
    rec.onerror = () => setIsListening(false);

    rec.start();
    recognitionRef.current = rec;
    setIsListening(true);
  };

  return (
    <>
      {/* ── Chat panel ──────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 36 }}
            className="fixed bottom-[4.5rem] right-4 sm:right-5 z-50 w-[calc(100vw-2rem)] max-w-[340px] flex flex-col rounded-2xl overflow-hidden"
            style={{
              background: "linear-gradient(160deg, #08101f 0%, #050c18 100%)",
              border: "1px solid rgba(255,255,255,0.08)",
              boxShadow: "0 0 0 1px rgba(255,255,255,0.04), 0 24px 56px rgba(0,0,0,0.7), 0 0 36px rgba(0,160,255,0.05)",
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between px-4 py-2.5 shrink-0"
              style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
            >
              <div className="flex items-center gap-2">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: "radial-gradient(circle, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.04) 100%)",
                    boxShadow: "0 0 10px rgba(255,255,255,0.2), 0 0 22px rgba(255,225,80,0.1)",
                    border: "1px solid rgba(255,255,255,0.16)",
                  }}
                >
                  <DaisyMark size={16} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white/90 leading-none tracking-wide">Daisy</p>
                  <p className="text-[9px] text-white/35 mt-0.5 tracking-wider uppercase">AI Prompt Assistant</p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {/* Clear Chat — tap once to show confirm, tap again to confirm */}
                <motion.button
                  onClick={clearChat}
                  title="Clear conversation"
                  animate={{ color: showClearConfirm ? "#f87171" : "rgba(255,255,255,0.3)" }}
                  className="h-7 flex items-center gap-1 px-1.5 rounded-lg hover:bg-white/5 transition-all text-white/30 hover:text-white/60"
                >
                  <Trash2 className="w-3 h-3" />
                  <AnimatePresence>
                    {showClearConfirm && (
                      <motion.span
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: "auto" }}
                        exit={{ opacity: 0, width: 0 }}
                        className="text-[10px] text-red-400 whitespace-nowrap overflow-hidden"
                      >
                        Confirm?
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.button>

                <button
                  onClick={toggleVoice}
                  title={voiceEnabled ? "Mute voice" : "Enable voice"}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-white/30 hover:text-white/60 hover:bg-white/5 transition-all"
                >
                  {voiceEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                </button>

                <button
                  onClick={() => setIsOpen(false)}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-white/25 hover:text-white/60 hover:bg-white/5 transition-all"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5 min-h-[260px] max-h-[320px]"
              style={{ scrollbarWidth: "none" }}>
              {messages.map(msg => (
                <div
                  key={msg.id}
                  className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}
                >
                  {msg.role === "daisy" && (
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center mr-1.5 mt-0.5 shrink-0"
                      style={{
                        background: "radial-gradient(circle, rgba(255,255,255,0.1), rgba(255,255,255,0.03))",
                        boxShadow: "0 0 6px rgba(255,255,255,0.15)",
                        border: "1px solid rgba(255,255,255,0.12)",
                      }}
                    >
                      <DaisyMark size={11} />
                    </div>
                  )}
                  <div
                    className={cn(
                      "max-w-[84%] rounded-xl px-3 py-2 text-[13px] leading-relaxed",
                      msg.role === "user" ? "rounded-tr-sm text-white" : "rounded-tl-sm text-white/85"
                    )}
                    style={
                      msg.role === "user"
                        ? { background: "linear-gradient(135deg, #1e40af, #1e3a8a)", border: "1px solid rgba(59,130,246,0.25)" }
                        : { background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }
                    }
                  >
                    {msg.text}
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="flex justify-start">
                  <div
                    className="w-5 h-5 rounded-full flex items-center justify-center mr-1.5 mt-0.5 shrink-0"
                    style={{
                      background: "radial-gradient(circle, rgba(255,255,255,0.1), rgba(255,255,255,0.03))",
                      boxShadow: "0 0 6px rgba(255,255,255,0.15)",
                      border: "1px solid rgba(255,255,255,0.12)",
                    }}
                  >
                    <DaisyMark size={11} />
                  </div>
                  <div
                    className="rounded-xl rounded-tl-sm"
                    style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
                  >
                    <TypingDots />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input bar */}
            <div
              className="px-3 py-2.5 shrink-0"
              style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
            >
              <div
                className="flex items-end gap-2 rounded-xl px-3 py-2"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
              >
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask Daisy anything…"
                  rows={1}
                  className="flex-1 bg-transparent text-[13px] text-white placeholder:text-white/22 resize-none outline-none leading-relaxed max-h-24 overflow-y-auto"
                  style={{ scrollbarWidth: "none" }}
                />
                <div className="flex items-center gap-1 shrink-0 pb-0.5">
                  <button
                    onClick={toggleMic}
                    title={isListening ? "Stop" : "Speak"}
                    className={cn(
                      "w-6 h-6 flex items-center justify-center rounded-lg transition-all",
                      isListening
                        ? "text-red-400 bg-red-500/12 animate-pulse"
                        : "text-white/25 hover:text-white/55 hover:bg-white/5"
                    )}
                  >
                    {isListening ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                  </button>
                  <button
                    onClick={() => sendMessage(input)}
                    disabled={!input.trim() || isLoading}
                    className="w-6 h-6 flex items-center justify-center rounded-lg transition-all disabled:opacity-25"
                    style={{
                      background: input.trim() && !isLoading
                        ? "rgba(255,255,255,0.15)"
                        : "transparent",
                    }}
                  >
                    <Send className="w-3 h-3 text-white" />
                  </button>
                </div>
              </div>
              <p className="text-[9px] text-white/12 text-center mt-1.5 tracking-wide">
                Daisy · Promptly AI · All languages
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Floating trigger — minimalist ───────────────────────────────────── */}
      <motion.button
        onClick={() => setIsOpen(o => !o)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.92 }}
        className="fixed bottom-5 right-4 sm:right-5 z-50 w-10 h-10 rounded-full flex items-center justify-center"
        style={{
          background: "radial-gradient(circle at 38% 32%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.05) 70%)",
          boxShadow: isOpen
            ? "0 0 0 1.5px rgba(255,255,255,0.28), 0 0 18px rgba(255,255,255,0.16)"
            : "0 0 0 1px rgba(255,255,255,0.14), 0 0 12px rgba(255,255,255,0.08), 0 4px 16px rgba(0,0,0,0.4)",
          backdropFilter: "blur(14px)",
          border: "1px solid rgba(255,255,255,0.16)",
          transition: "box-shadow 0.25s ease",
        }}
        aria-label="Open Daisy AI Assistant"
      >
        {/* Subtle pulse — only when closed */}
        {!isOpen && (
          <motion.span
            className="absolute inset-0 rounded-full pointer-events-none"
            animate={{
              boxShadow: [
                "0 0 0 0px rgba(255,255,255,0.12)",
                "0 0 0 8px rgba(255,255,255,0)",
              ],
            }}
            transition={{ duration: 2.8, repeat: Infinity, ease: "easeOut" }}
          />
        )}

        <AnimatePresence mode="wait">
          {isOpen ? (
            <motion.span
              key="close"
              initial={{ opacity: 0, rotate: -30, scale: 0.7 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 30, scale: 0.7 }}
              transition={{ duration: 0.18 }}
            >
              <X className="w-4 h-4 text-white/80" />
            </motion.span>
          ) : (
            <motion.span
              key="mark"
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.75 }}
              transition={{ duration: 0.18 }}
            >
              <DaisyMark size={20} />
            </motion.span>
          )}
        </AnimatePresence>

        {/* Unread dot */}
        <AnimatePresence>
          {hasNewMessage && !isOpen && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-rose-400 border-[1.5px] border-[#050c18]"
            />
          )}
        </AnimatePresence>
      </motion.button>
    </>
  );
}
