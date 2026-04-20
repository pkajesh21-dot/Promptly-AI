import React, { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Send, Mic, MicOff, Volume2, VolumeX, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

interface Message {
  id: string;
  role: "user" | "daisy";
  text: string;
  ts: number;
}

const DAISY_GREETING =
  "Hi, I'm Daisy! 🌸 I'm here to help you craft beautiful, powerful AI prompts — for images or videos, in any language. What would you like to create today?";

function uid() {
  return Math.random().toString(36).slice(2);
}

// ── Voice synthesis ───────────────────────────────────────────────────────────
function getBestVoice(lang?: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  // Preferred mature female voice names (cross-platform)
  const preferred = [
    "Samantha", "Karen", "Moira", "Victoria", "Tessa",
    "Google UK English Female", "Microsoft Zira", "Microsoft Hazel",
    "Fiona", "Allison", "Ava", "Susan",
  ];

  // If a non-English lang is requested, find a matching voice first
  if (lang && !lang.startsWith("en")) {
    const langVoice = voices.find(
      v => v.lang.startsWith(lang) && v.name.toLowerCase().includes("female")
    ) ?? voices.find(v => v.lang.startsWith(lang));
    if (langVoice) return langVoice;
  }

  for (const name of preferred) {
    const v = voices.find(v => v.name.includes(name));
    if (v) return v;
  }

  // Fallback: any female-labeled voice
  return voices.find(v => v.name.toLowerCase().includes("female")) ?? voices[0] ?? null;
}

function speak(text: string, lang?: string) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const voice = getBestVoice(lang);
  if (voice) utter.voice = voice;
  utter.rate = 0.92;   // slightly slower = warmer, more mature
  utter.pitch = 0.88;  // slightly lower = mature (not young/squeaky)
  utter.volume = 1;
  window.speechSynthesis.speak(utter);
}

function stopSpeaking() {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

// ── Daisy flower / glow icon ─────────────────────────────────────────────────
function DaisyIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      {/* Petals */}
      {Array.from({ length: 8 }).map((_, i) => {
        const angle = (i * 360) / 8;
        const rad = (angle * Math.PI) / 180;
        const cx = 24 + Math.cos(rad) * 13;
        const cy = 24 + Math.sin(rad) * 13;
        return (
          <ellipse
            key={i}
            cx={cx}
            cy={cy}
            rx="5"
            ry="8"
            transform={`rotate(${angle} ${cx} ${cy})`}
            fill="white"
            fillOpacity="0.92"
          />
        );
      })}
      {/* Centre */}
      <circle cx="24" cy="24" r="7.5" fill="#fde68a" />
      <circle cx="24" cy="24" r="5" fill="#fbbf24" />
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
          className="w-1.5 h-1.5 rounded-full bg-white/50"
          animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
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

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 300);
      setHasNewMessage(false);
    } else {
      stopSpeaking();
    }
  }, [isOpen]);

  // Voices load asynchronously in some browsers
  useEffect(() => {
    window.speechSynthesis?.getVoices();
    window.speechSynthesis?.addEventListener("voiceschanged", () =>
      window.speechSynthesis.getVoices()
    );
  }, []);

  const sendMessage = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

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
      const reply = data.reply ?? data.error ?? "I'm having a little trouble right now — please try again in a moment.";

      const daisyMsg: Message = { id: uid(), role: "daisy", text: reply, ts: Date.now() };
      setMessages(prev => [...prev, daisyMsg]);

      if (!isOpen) setHasNewMessage(true);
      if (voiceEnabled) speak(reply);
    } catch {
      const fallback = "I seem to have lost my connection for a moment. Please try again!";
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

  const resetConversation = () => {
    stopSpeaking();
    setMessages([{ id: uid(), role: "daisy", text: DAISY_GREETING, ts: Date.now() }]);
    setInput("");
  };

  return (
    <>
      {/* ── Chat panel ──────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="fixed bottom-24 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] max-w-sm flex flex-col rounded-2xl overflow-hidden shadow-2xl"
            style={{
              background: "linear-gradient(160deg, #090f1e 0%, #060b16 100%)",
              border: "1px solid rgba(255,255,255,0.09)",
              boxShadow: "0 0 40px rgba(0,180,255,0.08), 0 20px 60px rgba(0,0,0,0.6)",
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between px-4 py-3 shrink-0"
              style={{
                background: "linear-gradient(90deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)",
                borderBottom: "1px solid rgba(255,255,255,0.07)",
              }}
            >
              <div className="flex items-center gap-2.5">
                {/* Glowing Daisy avatar */}
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: "radial-gradient(circle, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.05) 100%)",
                    boxShadow: "0 0 14px rgba(255,255,255,0.35), 0 0 28px rgba(255,230,100,0.15)",
                    border: "1px solid rgba(255,255,255,0.2)",
                  }}
                >
                  <DaisyIcon size={20} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white leading-none">Daisy</p>
                  <p className="text-[10px] text-white/40 mt-0.5">AI Prompt Assistant</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={resetConversation}
                  title="New conversation"
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-white/30 hover:text-white/70 hover:bg-white/5 transition-all"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={toggleVoice}
                  title={voiceEnabled ? "Mute Daisy" : "Unmute Daisy"}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-white/30 hover:text-white/70 hover:bg-white/5 transition-all"
                >
                  {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => setIsOpen(false)}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-white/30 hover:text-white/70 hover:bg-white/5 transition-all"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3 min-h-[260px] max-h-[340px]">
              {messages.map(msg => (
                <div
                  key={msg.id}
                  className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}
                >
                  {msg.role === "daisy" && (
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center mr-1.5 mt-0.5 shrink-0"
                      style={{
                        background: "radial-gradient(circle, rgba(255,255,255,0.12), rgba(255,255,255,0.04))",
                        boxShadow: "0 0 8px rgba(255,255,255,0.2)",
                        border: "1px solid rgba(255,255,255,0.15)",
                      }}
                    >
                      <DaisyIcon size={12} />
                    </div>
                  )}
                  <div
                    className={cn(
                      "max-w-[82%] rounded-2xl px-3 py-2 text-sm leading-relaxed",
                      msg.role === "user"
                        ? "rounded-tr-sm text-white"
                        : "rounded-tl-sm text-white/90"
                    )}
                    style={
                      msg.role === "user"
                        ? { background: "linear-gradient(135deg, #1d4ed8, #1e3a8a)", border: "1px solid rgba(59,130,246,0.3)" }
                        : { background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.07)" }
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
                      background: "radial-gradient(circle, rgba(255,255,255,0.12), rgba(255,255,255,0.04))",
                      boxShadow: "0 0 8px rgba(255,255,255,0.2)",
                      border: "1px solid rgba(255,255,255,0.15)",
                    }}
                  >
                    <DaisyIcon size={12} />
                  </div>
                  <div
                    className="rounded-2xl rounded-tl-sm"
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.07)" }}
                  >
                    <TypingDots />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <div
              className="px-3 py-2.5 shrink-0"
              style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}
            >
              <div
                className="flex items-end gap-2 rounded-xl px-3 py-2"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}
              >
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask Daisy anything…"
                  rows={1}
                  className="flex-1 bg-transparent text-sm text-white placeholder:text-white/25 resize-none outline-none leading-relaxed max-h-24 overflow-y-auto"
                  style={{ scrollbarWidth: "none" }}
                />
                <div className="flex items-center gap-1.5 shrink-0 pb-0.5">
                  <button
                    onClick={toggleMic}
                    title={isListening ? "Stop listening" : "Speak to Daisy"}
                    className={cn(
                      "w-7 h-7 flex items-center justify-center rounded-lg transition-all",
                      isListening
                        ? "text-red-400 bg-red-500/15 animate-pulse"
                        : "text-white/30 hover:text-white/60 hover:bg-white/5"
                    )}
                  >
                    {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    onClick={() => sendMessage(input)}
                    disabled={!input.trim() || isLoading}
                    className="w-7 h-7 flex items-center justify-center rounded-lg transition-all disabled:opacity-30"
                    style={{
                      background: input.trim() && !isLoading
                        ? "linear-gradient(135deg, rgba(255,255,255,0.2), rgba(255,255,255,0.1))"
                        : "transparent",
                    }}
                  >
                    <Send className="w-3.5 h-3.5 text-white" />
                  </button>
                </div>
              </div>
              <p className="text-[9px] text-white/15 text-center mt-1.5">
                Daisy · Promptly AI · All languages supported
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Floating trigger button ──────────────────────────────────────────── */}
      <motion.button
        onClick={() => setIsOpen(o => !o)}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.94 }}
        className="fixed bottom-5 right-4 sm:right-6 z-50 w-14 h-14 rounded-full flex items-center justify-center"
        style={{
          background: "radial-gradient(circle at 35% 35%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.07) 60%, rgba(255,255,255,0.04) 100%)",
          boxShadow: isOpen
            ? "0 0 0 2px rgba(255,255,255,0.3), 0 0 30px rgba(255,255,255,0.25), 0 0 60px rgba(255,230,100,0.12)"
            : "0 0 0 1.5px rgba(255,255,255,0.18), 0 0 20px rgba(255,255,255,0.15), 0 0 40px rgba(255,230,100,0.08)",
          backdropFilter: "blur(12px)",
          border: "1.5px solid rgba(255,255,255,0.22)",
          transition: "box-shadow 0.3s ease",
        }}
        aria-label="Open Daisy AI Assistant"
      >
        {/* Outer ambient pulse */}
        {!isOpen && (
          <motion.span
            className="absolute inset-0 rounded-full"
            style={{ boxShadow: "0 0 0 0 rgba(255,255,255,0.25)" }}
            animate={{ boxShadow: ["0 0 0 0px rgba(255,255,255,0.18)", "0 0 0 12px rgba(255,255,255,0)"] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeOut" }}
          />
        )}

        <AnimatePresence mode="wait">
          {isOpen ? (
            <motion.span
              key="close"
              initial={{ opacity: 0, rotate: -45, scale: 0.7 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 45, scale: 0.7 }}
              transition={{ duration: 0.2 }}
            >
              <X className="w-5 h-5 text-white" />
            </motion.span>
          ) : (
            <motion.span
              key="daisy"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.2 }}
            >
              <DaisyIcon size={30} />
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
              className="absolute top-1 right-1 w-3 h-3 rounded-full bg-rose-400 border-2 border-[#090f1e]"
            />
          )}
        </AnimatePresence>
      </motion.button>
    </>
  );
}
