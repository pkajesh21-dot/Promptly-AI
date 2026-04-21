import React, { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles, X, Copy, ChevronDown, Search,
  Image as ImageIcon, Video, Clock, Plus, Send, Mic, Upload, RotateCcw, Settings,
  Lock, Trash2, ChevronUp, LogIn, ThumbsUp, ThumbsDown, Zap
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { usePromptHistory } from "@/hooks/use-prompt-history";
import { TypewriterPlaceholder, FadingPlaceholder } from "./typewriter-placeholder";
import { FeedbackModal } from "./feedback-modal";
import { AnimatedTagline } from "./animated-tagline";
import { QuotaModal } from "./quota-modal";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { cn } from "@/lib/utils";
import logoPath from "@assets/logo.png";
import { SettingsPanel } from "./settings-panel";
import { MasterControlPanel } from "./master-control";
import { GoogleSignInModal } from "./google-sign-in-modal";
import { useAuth } from "@/hooks/use-auth";
import { signOutUser, deleteCurrentUser } from "@/lib/firebase";

const PHOTO_STYLES = [
  "Cinematic", "Realistic", "Abstract", "Anime", "Polaroid", "35mm", "Macro", "Digital Art",
  "Ghibli Dream", "Pixar 3D", "Anime Classic", "Shinkai Sky", "Chibi Cute", "Realistic Pro",
  "Cinematic Film", "Cyberpunk Neon", "Dark Fantasy", "Watercolor", "Pixel Art",
  "Minimal Clean", "Vintage Retro", "Glitch Tech", "Unreal Engine 5", "Surrealism",
];
const PHOTO_MOODS = [
  "Dramatic", "Peaceful", "Energetic", "Mysterious", "Nostalgic", "Cyberpunk", "Ethereal",
  "Romantic Love", "Nostalgic Memory", "Dreamy Ethereal", "Horror Fear", "Epic Heroic",
  "Sad Melancholy", "Futuristic Tech", "Magical Fantasy", "Melancholic", "Cyber-Glow",
  "Golden Hour", "Dark Academia", "Tropical", "Cinematic Lighting",
];
const VIDEO_STYLES = [
  "Drone Shot", "Tracking Shot", "Slow Motion", "Time-lapse", "Handheld", "CGI", "Stop Motion",
  "Ghibli Dream", "Pixar 3D", "Anime Classic", "Shinkai Sky", "Chibi Cute", "Realistic Pro",
  "Cinematic Film", "Cyberpunk Neon", "Dark Fantasy", "Watercolor", "Pixel Art",
  "Minimal Clean", "Vintage Retro", "Glitch Tech", "Unreal Engine 5", "Surrealism",
];
const VIDEO_MOODS = [
  "Action-packed", "Suspenseful", "Romantic", "Epic", "Documentary", "Vlog", "Surreal",
  "Romantic Love", "Nostalgic Memory", "Dreamy Ethereal", "Horror Fear", "Epic Heroic",
  "Sad Melancholy", "Futuristic Tech", "Magical Fantasy", "Melancholic", "Cyber-Glow",
  "Golden Hour", "Dark Academia", "Tropical", "Cinematic Lighting",
];

const SIZE_OPTIONS = ["Portrait", "Landscape", "Square"] as const;
type SizeOption = typeof SIZE_OPTIONS[number];

const SIZE_SUFFIXES: Record<SizeOption, string> = {
  Portrait:  "--ar 9:16, full body shot, head-to-toe view, vertical orientation",
  Landscape: "--ar 16:9, wide-angle cinematic shot, panoramic view",
  Square:    "--ar 1:1, centered composition, high resolution square",
};

const PHOTO_EXAMPLES = [
  "A cinematic sunset over Tokyo, neon lights reflecting in puddles...",
  "A dreamy portrait with soft bokeh in a field of glowing flowers...",
  "An old coffee shop in Paris at dawn, steam rising, moody light...",
];
const VIDEO_EXAMPLES = [
  "An aerial drone shot over a futuristic mega-city at night...",
  "A slow-motion car drifting on a wet mountain road...",
  "A macro time-lapse of a flower blooming, dramatic lighting...",
];

class QuotaExceededError extends Error {
  constructor() { super("Daily generation limit reached. Please try again tomorrow."); }
}

async function callGeneratePrompt(payload: {
  userInput: string;
  type: "photo" | "video";
  styles: string[];
  moods: string[];
  images?: string[];
  mode?: "suggest" | "generate";
  turboMode?: boolean;
  promptLength?: "short" | "balanced" | "detailed";
}): Promise<string> {
  const res = await fetch("/api/generate-prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.status === 429) throw new QuotaExceededError();
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error(err.error ?? "Failed to generate prompt");
  }
  const data = await res.json();
  return data.prompt as string;
}

const OUTPUT_PLACEHOLDERS = [
  "Waiting for your next vision...",
  "The magic happens here...",
  "Describe your idea above and watch it transform...",
  "Your AI-crafted vision will appear here...",
];

const LOADING_MESSAGES = [
  "Thinking about your vision...",
  "Crafting the perfect prompt...",
  "Adding creative details...",
  "Finalizing your prompt...",
];

export function PromptGenerator() {
  const [activeTab, setActiveTab] = useState<"photo" | "video">("photo");
  const [prompt, setPrompt] = useState("");
  const [selectedStyles, setSelectedStyles] = useState<string[]>([]);
  const [selectedMoods, setSelectedMoods] = useState<string[]>([]);
  const [selectedSize, setSelectedSize] = useState<SizeOption | null>(null);
  const [styleQuery, setStyleQuery] = useState("");
  const [moodQuery, setMoodQuery] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [negativePromptFocused, setNegativePromptFocused] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isMagicSpinning, setIsMagicSpinning] = useState(false);
  const [isSendGenerating, setIsSendGenerating] = useState(false);
  const [likeState, setLikeState] = useState<"liked" | "disliked" | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackType, setFeedbackType] = useState<"liked" | "disliked" | null>(null);
  const [feedbackOptions, setFeedbackOptions] = useState<string[]>([]);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [generatedPrompt, setGeneratedPrompt] = useState<string | null>(null);
  const [displayedText, setDisplayedText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [outputPlaceholderIdx, setOutputPlaceholderIdx] = useState(0);
  const [outputPlaceholderVisible, setOutputPlaceholderVisible] = useState(true);
  const [loadingMsgIdx, setLoadingMsgIdx] = useState(0);
  const [loadingMsgVisible, setLoadingMsgVisible] = useState(true);
  const [copied, setCopied] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [turboMode, setTurboMode] = useState(false);
  const [promptLength, setPromptLength] = useState<"short" | "balanced" | "detailed">("balanced");

  // Groq is active (text-only) when Turbo is on and no images are uploaded.
  // Magic Eye image-analysis is Gemini-exclusive; derive this once to gate the button.
  const isGroqActive = turboMode && uploadedImages.length === 0;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auth
  const { user, loading: authLoading, isAdmin } = useAuth();
  const [signInModalOpen, setSignInModalOpen] = useState(false);

  // Settings & Admin state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [masterControlOpen, setMasterControlOpen] = useState(false);
  const [versionTapCount, setVersionTapCount] = useState(0);
  const [isDark, setIsDark] = useState(true);
  const versionTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleVersionTap = useCallback(() => {
    setVersionTapCount(prev => {
      const next = prev + 1;
      if (versionTapTimerRef.current) clearTimeout(versionTapTimerRef.current);
      if (next >= 5) {
        setMasterControlOpen(true);
        setSettingsOpen(false);
        return 0;
      }
      versionTapTimerRef.current = setTimeout(() => setVersionTapCount(0), 3000);
      return next;
    });
  }, []);

  const handleThemeToggle = useCallback((dark: boolean) => {
    setIsDark(dark);
    document.documentElement.classList.toggle("dark", dark);
  }, []);

  // Cooldown countdown
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Cycle output placeholder with fade
  useEffect(() => {
    if (generatedPrompt || isGenerating) return;
    const interval = setInterval(() => {
      setOutputPlaceholderVisible(false);
      setTimeout(() => {
        setOutputPlaceholderIdx(i => (i + 1) % OUTPUT_PLACEHOLDERS.length);
        setOutputPlaceholderVisible(true);
      }, 400);
    }, 3200);
    return () => clearInterval(interval);
  }, [generatedPrompt, isGenerating]);

  // Cycle loading status messages every 1.5s while generating
  useEffect(() => {
    if (!isGenerating) { setLoadingMsgIdx(0); setLoadingMsgVisible(true); return; }
    const interval = setInterval(() => {
      setLoadingMsgVisible(false);
      setTimeout(() => {
        setLoadingMsgIdx(i => (i + 1) % LOADING_MESSAGES.length);
        setLoadingMsgVisible(true);
      }, 300);
    }, 1500);
    return () => clearInterval(interval);
  }, [isGenerating]);

  // Typing animation when a new prompt arrives
  useEffect(() => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

    if (!generatedPrompt) {
      setDisplayedText("");
      setIsTyping(false);
      return;
    }

    setDisplayedText("");
    setIsTyping(true);

    let i = 0;
    // Adaptive speed: target ~2 seconds max for long prompts, faster for short
    const msPerChar = Math.max(12, Math.min(28, 2400 / generatedPrompt.length));

    const tick = () => {
      i++;
      setDisplayedText(generatedPrompt.slice(0, i));
      if (i < generatedPrompt.length) {
        typingTimerRef.current = setTimeout(tick, msPerChar);
      } else {
        setIsTyping(false);
      }
    };

    typingTimerRef.current = setTimeout(tick, msPerChar);
    return () => { if (typingTimerRef.current) clearTimeout(typingTimerRef.current); };
  }, [generatedPrompt]);

  const { history, addHistoryItem, deleteHistoryItem } = usePromptHistory(user?.uid);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const { toast } = useToast();

  const { isListening, toggle: toggleMic } = useSpeechRecognition({
    onResult: (transcript) => {
      setPrompt((prev) => prev ? `${prev} ${transcript}` : transcript);
      toast({ title: "Voice captured", description: transcript });
    },
    onError: (err) => toast({ title: "Voice error", description: err, variant: "destructive" }),
  });

  const handleStyleToggle = (style: string) =>
    setSelectedStyles((prev) => prev.includes(style) ? prev.filter(s => s !== style) : [...prev, style]);

  const handleMoodToggle = (mood: string) =>
    setSelectedMoods((prev) => prev.includes(mood) ? prev.filter(m => m !== mood) : [...prev, mood]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        setUploadedImages(prev => [...prev, event.target?.result as string]);
      };
      reader.readAsDataURL(file);
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeImage = (index: number) =>
    setUploadedImages(prev => prev.filter((_, i) => i !== index));

  /** Magic ball + image: analyze image → fill prompt input box with a short idea */
  const generateSuggestionFromImage = async () => {
    if (isGenerating || cooldown > 0) return;
    if (!user) { setSignInModalOpen(true); return; }
    setIsGenerating(true);
    try {
      const suggestion = await callGeneratePrompt({
        userInput: prompt.trim(),
        type: activeTab,
        styles: [],
        moods: [],
        images: uploadedImages,
        mode: "suggest",
        turboMode,
      });
      setPrompt(suggestion);
      toast({ title: "✦ Image analyzed!", description: "Edit the suggestion then hit Send to generate your full prompt." });
    } catch (err) {
      if (err instanceof QuotaExceededError) { setQuotaExceeded(true); setQuotaModalOpen(true); }
      else toast({ title: "Analysis failed", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setIsGenerating(false);
      setIsMagicSpinning(false);
    }
  };

  const generatePrompt = async () => {
    if (isGenerating || cooldown > 0) return;
    if (quotaExceeded) { setQuotaModalOpen(true); return; }
    // Video prompts and image uploads require login; plain text photo prompts are free
    if (!user && (activeTab === "video" || uploadedImages.length > 0)) {
      setSignInModalOpen(true);
      return;
    }
    if (!prompt.trim() && uploadedImages.length === 0) {
      toast({ title: "Input required", description: "Please enter a prompt idea or upload an image.", variant: "destructive" });
      return;
    }

    setIsGenerating(true);
    setGeneratedPrompt(null);
    setLikeState(null);
    setCooldown(10);

    try {
      const userInput = prompt.trim();
      const enhanced = await callGeneratePrompt({
        userInput,
        type: activeTab,
        styles: selectedStyles,
        moods: selectedMoods,
        images: uploadedImages.length > 0 ? uploadedImages : undefined,
        mode: "generate",
        turboMode,
        promptLength,
      });

      const withSize = selectedSize
        ? `${enhanced}, ${SIZE_SUFFIXES[selectedSize]}`
        : enhanced;
      const withNegative = negativePrompt.trim()
        ? `${withSize} --no ${negativePrompt.trim()}`
        : withSize;
      setGeneratedPrompt(withNegative);
      addHistoryItem({ originalPrompt: prompt, enhancedPrompt: withNegative, type: activeTab, promptLength });
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        setQuotaExceeded(true);
        setQuotaModalOpen(true);
      } else {
        toast({
          title: "Generation failed",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
      }
    } finally {
      setIsGenerating(false);
      setIsMagicSpinning(false);
      setIsSendGenerating(false);
    }
  };

  const copyToClipboard = async () => {
    if (!generatedPrompt) return;
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopied(true);
      // Brief "Copied!" flash, then wipe the output area back to placeholder
      setTimeout(() => {
        setCopied(false);
        setGeneratedPrompt(null);
      }, 900);
    } catch {
      toast({ title: "Failed to copy", variant: "destructive" });
    }
  };

  const copyHistoryItem = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Copied to clipboard!" });
    } catch {
      toast({ title: "Failed to copy", variant: "destructive" });
    }
  };

  const styles = activeTab === "photo" ? PHOTO_STYLES : VIDEO_STYLES;
  const moods = activeTab === "photo" ? PHOTO_MOODS : VIDEO_MOODS;
  const examples = activeTab === "photo" ? PHOTO_EXAMPLES : VIDEO_EXAMPLES;

  return (
    <>
    <style>{`
      @keyframes eyeAuraPulse {
        0%, 100% { box-shadow: 0 0 4px 1px rgba(56,189,248,0.3), 0 0 8px 2px rgba(59,130,246,0.15); }
        50%       { box-shadow: 0 0 7px 2px rgba(56,189,248,0.55), 0 0 14px 4px rgba(59,130,246,0.25); }
      }
      @keyframes eyeAuraScan {
        0%, 100% { box-shadow: 0 0 8px 3px rgba(56,189,248,0.8), 0 0 16px 5px rgba(59,130,246,0.45); }
        50%       { box-shadow: 0 0 12px 4px rgba(56,189,248,1), 0 0 22px 7px rgba(59,130,246,0.65); }
      }
      @keyframes eyeIconFloat {
        0%, 100% { transform: scale(1); filter: brightness(1); }
        50%       { transform: scale(1.08); filter: brightness(1.25); }
      }
      @keyframes eyeIconScan {
        0%, 100% { filter: brightness(1.4) drop-shadow(0 0 3px rgba(56,189,248,0.9)); }
        50%       { filter: brightness(1.8) drop-shadow(0 0 6px rgba(56,189,248,1)); }
      }
      .magic-eye-aura-idle { animation: eyeAuraPulse 2.2s ease-in-out infinite; }
      .magic-eye-aura-scan { animation: eyeAuraScan 0.8s ease-in-out infinite; }
      .magic-eye-icon-idle { animation: eyeIconFloat 2.2s ease-in-out infinite; }
      .magic-eye-icon-scan { animation: eyeIconScan 0.8s ease-in-out infinite; }
      .magic-eye-btn:hover .magic-eye-aura-idle { animation: eyeAuraScan 1.4s ease-in-out infinite; }
    `}</style>
    <AnimatePresence mode="wait">
    <motion.div
      key={authLoading ? "loading" : (user ? `user-${user.uid}` : "guest")}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-4xl mx-auto p-4 md:p-8 space-y-8"
    >

      {/* Header */}
      <header className="relative flex flex-col items-center justify-center text-center space-y-3">
        <button
          onClick={() => setSettingsOpen(true)}
          aria-label="Open Settings"
          className="absolute top-0 right-0 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/8 active:bg-white/12 transition-all duration-200"
        >
          <Settings className="w-5 h-5" />
        </button>
        <div className="flex items-center justify-center gap-3 mb-1">
          <img
            src={logoPath}
            alt="Promptly.AI logo"
            className="w-14 h-14 md:w-16 md:h-16 object-contain rounded-xl shadow-[0_0_20px_rgba(59,130,246,0.4)]"
          />
          <h1
            className="text-4xl md:text-5xl font-extrabold tracking-tight text-white"
            style={{
              textShadow:
                "0 0 8px rgba(147,210,255,0.9), 0 0 20px rgba(100,180,255,0.6), 0 0 40px rgba(59,130,246,0.4)",
            }}
          >
            Promptly.AI
          </h1>
        </div>
        <AnimatedTagline />
      </header>

      {/* Settings Panel */}
      <SettingsPanel
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onVersionTap={handleVersionTap}
        versionTapCount={versionTapCount}
        isDark={isDark}
        onThemeToggle={handleThemeToggle}
        isAdmin={isAdmin}
        onMasterControl={() => { setSettingsOpen(false); setTimeout(() => setMasterControlOpen(true), 200); }}
        user={user}
        onLogout={async () => { setSettingsOpen(false); await signOutUser(); }}
        onDeleteAccount={async () => { setSettingsOpen(false); await deleteCurrentUser(); }}
        onSignIn={() => { setSettingsOpen(false); setTimeout(() => setSignInModalOpen(true), 200); }}
      />

      {/* Master Control Panel */}
      <MasterControlPanel
        open={masterControlOpen}
        onOpenChange={setMasterControlOpen}
        onBack={() => {
          setMasterControlOpen(false);
          setTimeout(() => setSettingsOpen(true), 260);
        }}
      />

      {/* Google Sign-In Modal */}
      <GoogleSignInModal
        open={signInModalOpen}
        onOpenChange={setSignInModalOpen}
      />

      {/* Quota exceeded modal */}
      <QuotaModal
        open={quotaModalOpen}
        onOpenChange={setQuotaModalOpen}
        isAdmin={isAdmin}
      />

      {/* Main Content */}
      <div className="bg-card rounded-2xl border border-border shadow-xl overflow-hidden backdrop-blur-xl">
        <Tabs
          value={activeTab}
          onValueChange={(v) => {
            if (v === "video" && !user) {
              setSignInModalOpen(true);
              return;
            }
            setActiveTab(v as "photo" | "video");
            setSelectedStyles([]);
            setSelectedMoods([]);
            setSelectedSize(null);
            setPromptLength("balanced");
            setStyleQuery("");
            setMoodQuery("");
          }}
          className="w-full"
        >
          <div className="p-4 border-b border-border bg-background/50">
            <TabsList className="grid w-full max-w-md mx-auto grid-cols-2 bg-black/40 p-1 rounded-xl">
              <TabsTrigger value="photo" className="rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground transition-all duration-300">
                <ImageIcon className="w-4 h-4 mr-2" />
                Photo Prompts
              </TabsTrigger>
              <TabsTrigger value="video" className="rounded-lg data-[state=active]:bg-primary data-[state=active]:text-primary-foreground transition-all duration-300">
                {!user ? <Lock className="w-3.5 h-3.5 mr-2 text-slate-400" /> : <Video className="w-4 h-4 mr-2" />}
                Video Prompts
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="p-4 md:p-6 space-y-6">

            {/* Reference Images — Unlimited */}
            <div className="w-full space-y-2">

              {/* Always-visible upload zone */}
              <div
                className="relative w-full border-2 border-dashed border-border/60 rounded-xl p-5 flex items-center justify-center hover:border-primary/40 hover:bg-primary/5 transition-all cursor-pointer group overflow-hidden"
                onClick={() => {
                  if (!user) { setSignInModalOpen(true); return; }
                  fileInputRef.current?.click();
                }}
                data-testid="upload-zone"
              >
                {!user && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/50 rounded-xl z-10 backdrop-blur-[2px]">
                    <Lock className="w-4 h-4 text-cyan-400" />
                    <span className="text-xs text-slate-300 font-medium">Sign in to upload images</span>
                  </div>
                )}
                <div className="p-3 rounded-full bg-primary/10 group-hover:bg-primary/20 transition-colors group-hover:scale-110 transform duration-200">
                  <Upload className="w-5 h-5 text-primary" />
                </div>
              </div>

              {/* Thumbnails row */}
              {uploadedImages.length > 0 && (
                <div className="flex gap-2 flex-wrap pt-1">
                  {uploadedImages.map((src, idx) => (
                    <div key={idx} className="relative w-14 h-14 rounded-lg overflow-hidden border border-border/60 shrink-0">
                      <img src={src} alt={`Reference ${idx + 1}`} className="w-full h-full object-cover" />
                      {/* Always-visible X badge */}
                      <button
                        onClick={() => removeImage(idx)}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 border border-white/20 flex items-center justify-center hover:bg-red-500/80 transition-colors"
                        data-testid={`remove-image-${idx}`}
                        title="Remove image"
                      >
                        <X className="w-2.5 h-2.5 text-white" />
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-14 h-14 rounded-lg border-2 border-dashed border-border/60 flex items-center justify-center hover:bg-primary/10 hover:border-primary/40 transition-colors shrink-0"
                    data-testid="add-image-btn"
                  >
                    <Plus className="w-4 h-4 text-muted-foreground" />
                  </button>
                </div>
              )}

              <input
                type="file"
                className="hidden"
                accept="image/*"
                multiple
                ref={fileInputRef}
                onChange={handleImageUpload}
                data-testid="file-input"
              />
            </div>

            {/* Prompt Ideas Input */}
            <div className="space-y-2">
              {/* Header row: label + Turbo toggle */}
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">
                  Prompt Ideas
                </h3>
                <div className="flex items-center gap-2">
                  {/* Model badge */}
                  <span
                    className={cn(
                      "flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full transition-all duration-300",
                      turboMode && uploadedImages.length === 0
                        ? "bg-orange-500/15 text-orange-300 border border-orange-500/30"
                        : "bg-primary/10 text-primary/70 border border-primary/20"
                    )}
                  >
                    {turboMode && uploadedImages.length === 0
                      ? <><Zap className="w-2.5 h-2.5" /> Groq</>
                      : <><Sparkles className="w-2.5 h-2.5" /> Gemini</>
                    }
                  </span>
                  {/* Turbo toggle */}
                  <label className="flex items-center gap-1.5 cursor-pointer select-none group">
                    <Zap className={cn(
                      "w-3 h-3 transition-colors duration-200",
                      turboMode ? "text-orange-400" : "text-muted-foreground/50"
                    )} />
                    <span className={cn(
                      "text-[10px] font-bold uppercase tracking-widest transition-colors duration-200",
                      turboMode ? "text-orange-400" : "text-muted-foreground/50"
                    )}>Turbo</span>
                    <Switch
                      checked={turboMode}
                      onCheckedChange={setTurboMode}
                      className={cn(
                        "scale-75 transition-all duration-200",
                        turboMode && "[&>span]:bg-orange-400 bg-orange-500/30"
                      )}
                    />
                  </label>
                </div>
              </div>

              <div className={cn(
                "relative rounded-xl transition-all duration-300",
                turboMode && uploadedImages.length === 0
                  ? "shadow-[0_0_0_1px_rgba(249,115,22,0.4),0_0_12px_rgba(249,115,22,0.15)]"
                  : ""
              )}>
                <textarea
                  ref={textareaRef}
                  value={prompt}
                  disabled={quotaModalOpen}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      setIsSendGenerating(true);
                      generatePrompt();
                    }
                  }}
                  rows={4}
                  className={cn(
                    "w-full resize-none rounded-xl bg-black/30 border text-sm text-foreground focus:outline-none transition-all pb-12 placeholder:text-transparent disabled:opacity-40 disabled:cursor-not-allowed",
                    turboMode && uploadedImages.length === 0
                      ? "border-orange-500/40 focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500/60"
                      : "border-border focus:ring-2 focus:ring-primary/50 focus:border-primary/50",
                    prompt.length > 0 ? "pt-3 pl-3 pr-8" : "p-3"
                  )}
                  data-testid="prompt-input"
                />

                <TypewriterPlaceholder examples={examples} isActive={prompt.length === 0} />

                {/* Clear button top-right */}
                {prompt.length > 0 && (
                  <button
                    onClick={() => setPrompt("")}
                    className="absolute top-2 right-2 z-20 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors"
                    title="Clear"
                    data-testid="clear-prompt-btn"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Mic + Send buttons bottom-right */}
                <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2">
                  {/* ✦ Magic Eye — Gemini-exclusive */}
                  <div className="relative group/magic-eye">
                    <button
                      onClick={() => {
                        setIsMagicSpinning(true);
                        generatePrompt();
                      }}
                      disabled={isGenerating || cooldown > 0 || quotaModalOpen || isGroqActive}
                      className={cn(
                        "magic-eye-btn relative flex items-center justify-center p-1.5 rounded-lg transition-opacity duration-200",
                        isGroqActive
                          ? "opacity-25 cursor-not-allowed"
                          : "disabled:opacity-40 disabled:cursor-not-allowed"
                      )}
                      title={
                        isGroqActive
                          ? "Image analysis is only available with Gemini models"
                          : "Magic Eye — generate a detailed AI prompt from your image or idea"
                      }
                      data-testid="magic-enhance-btn"
                    >
                      {/* Neon aura ring */}
                      <span
                        className={isGroqActive ? "" : isMagicSpinning ? "magic-eye-aura-scan" : "magic-eye-aura-idle"}
                        style={{
                          position: "absolute",
                          inset: 0,
                          borderRadius: 8,
                          pointerEvents: "none",
                        }}
                      />
                      {/* Eye icon */}
                      <img
                        src="/magic-eye.png"
                        alt="Magic Eye"
                        className={isGroqActive ? "" : isMagicSpinning ? "magic-eye-icon-scan" : "magic-eye-icon-idle"}
                        style={{
                          width: 18,
                          height: 18,
                          objectFit: "contain",
                          position: "relative",
                          zIndex: 1,
                        }}
                      />
                    </button>

                    {/* Tooltip on hover when Groq is active */}
                    {isGroqActive && (
                      <div
                        className="pointer-events-none absolute bottom-full right-0 mb-2 w-44 rounded-lg border border-orange-500/25 bg-[#0d1222]/95 px-2.5 py-1.5 opacity-0 group-hover/magic-eye:opacity-100 transition-opacity duration-150 shadow-lg"
                        style={{ zIndex: 50 }}
                      >
                        <p className="text-[10px] leading-snug text-orange-300/90 text-center">
                          Requires Gemini — turn off Turbo to use Magic Eye
                        </p>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={toggleMic}
                    className={cn(
                      "p-2 rounded-lg transition-all duration-200",
                      isListening
                        ? "bg-red-500/20 text-red-400 ring-1 ring-red-500/50 animate-pulse"
                        : "text-muted-foreground hover:text-primary hover:bg-primary/10"
                    )}
                    title={isListening ? "Stop listening" : "Speak your idea (any language)"}
                    data-testid="mic-btn"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => { setIsSendGenerating(true); generatePrompt(); }}
                    disabled={isGenerating || cooldown > 0 || quotaModalOpen}
                    className={cn(
                      "relative p-2 rounded-lg text-primary-foreground transition-all duration-200 shadow-md min-w-[36px] flex items-center justify-center",
                      !isGenerating && cooldown === 0 && !quotaModalOpen
                        ? "bg-primary hover:bg-primary/80 hover:shadow-[0_0_12px_rgba(59,130,246,0.6)] hover:scale-105"
                        : "bg-primary opacity-60 cursor-not-allowed"
                    )}
                    title={cooldown > 0 ? `Please wait ${cooldown}s` : "Generate prompt (Ctrl+Enter)"}
                    data-testid="send-btn"
                  >
                    {isSendGenerating ? (
                      <Sparkles className="w-4 h-4 animate-spin" />
                    ) : cooldown > 0 ? (
                      <span className="text-xs font-bold tabular-nums leading-none">{cooldown}s</span>
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
              {isListening && (
                <p className="text-xs text-red-400 animate-pulse pl-1">
                  Listening... speak in any language
                </p>
              )}
            </div>

            {/* 3-step Prompt Length slider */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">
                Prompt Length
              </h3>
              <div className="relative flex bg-white/[0.04] border border-white/10 rounded-lg overflow-hidden">
                {/* Sliding pill */}
                <div
                  className="absolute inset-y-0 w-1/3 bg-white/8 transition-transform duration-200 ease-out"
                  style={{
                    transform: `translateX(${promptLength === "short" ? "0" : promptLength === "balanced" ? "100" : "200"}%)`,
                  }}
                />
                {/* Dividers */}
                <div className="absolute inset-y-2 left-1/3 w-px bg-white/10 z-0" />
                <div className="absolute inset-y-2 left-2/3 w-px bg-white/10 z-0" />
                {(["short", "balanced", "detailed"] as const).map((val) => (
                  <button
                    key={val}
                    onClick={() => setPromptLength(val)}
                    className={cn(
                      "relative z-10 flex-1 py-2 text-[10px] font-bold uppercase tracking-widest transition-colors duration-200",
                      promptLength === val
                        ? "text-foreground"
                        : "text-muted-foreground/40 hover:text-muted-foreground/70"
                    )}
                  >
                    {val}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-muted-foreground/40 text-center leading-tight">
                {promptLength === "short"
                  ? "~100 words · focused with clear detail"
                  : promptLength === "balanced"
                  ? "~150 words · rich cinematic depth"
                  : "Full cinematic descriptions"}
              </p>
            </div>

            {/* Negative Prompt */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest flex items-center gap-1.5">
                <span>Avoid in Image</span>
                <span>🚫</span>
              </h3>
              <div className="relative">
                <textarea
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  onFocus={() => setNegativePromptFocused(true)}
                  onBlur={() => setNegativePromptFocused(false)}
                  rows={2}
                  className="w-full resize-none rounded-xl text-sm text-foreground/80 focus:outline-none focus:ring-1 focus:ring-primary/30 focus:border-primary/30 transition-all pr-8 py-2.5 px-3 placeholder:text-transparent"
                  style={{
                    background: "rgba(0,0,0,0.45)",
                    border: "1px solid rgba(255,255,255,0.07)",
                  }}
                />
                <FadingPlaceholder
                  phrases={[
                    "E.g. blur, low quality...",
                    "E.g. extra fingers, distorted limbs...",
                    "E.g. text, watermarks, signature...",
                    "E.g. dark faces, bad anatomy...",
                  ]}
                  isActive={!negativePrompt && !negativePromptFocused}
                  interval={2800}
                />
                {negativePrompt.length > 0 && (
                  <button
                    onClick={() => setNegativePrompt("")}
                    className="absolute top-2 right-2 p-1 rounded-md text-muted-foreground/50 hover:text-muted-foreground hover:bg-white/8 transition-colors"
                    title="Clear"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Advanced Settings — collapsible */}
            {(() => {
              const advancedCount = (selectedSize ? 1 : 0) + selectedStyles.length + selectedMoods.length;
              return (
                <Collapsible>
                  <CollapsibleTrigger className="flex items-center justify-between w-full group">
                    <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-widest group-hover:text-foreground/70 transition-colors">
                      Advanced Settings
                      {advancedCount > 0 && (
                        <span className="flex items-center justify-center w-4 h-4 rounded-full bg-primary/20 text-primary text-[9px] font-bold">
                          {advancedCount}
                        </span>
                      )}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/50 transition-transform duration-200 [[data-state=open]_&]:rotate-180" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="overflow-hidden data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:slide-out-to-top-1 data-[state=open]:slide-in-from-top-1">
                    <div className="pt-3 space-y-4">
                      <div>
                        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-2">Size</h3>
                        <div className="flex flex-wrap gap-2">
                          {SIZE_OPTIONS.map(size => (
                            <Badge
                              key={size}
                              variant={selectedSize === size ? "default" : "outline"}
                              className={cn(
                                "cursor-pointer hover:bg-primary/80 transition-all text-xs py-1 px-3 border-border/50",
                                selectedSize === size && "shadow-[0_0_10px_rgba(59,130,246,0.3)] bg-primary text-primary-foreground border-primary"
                              )}
                              onClick={() => setSelectedSize(prev => prev === size ? null : size)}
                            >
                              {size}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Style</h3>
                          {selectedStyles.length > 0 && (
                            <span className="text-[10px] text-primary/70 font-medium">{selectedStyles.length} selected</span>
                          )}
                        </div>
                        <div className="relative mb-2.5">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground/50 pointer-events-none" />
                          <input
                            type="text"
                            placeholder="Search styles…"
                            value={styleQuery}
                            onChange={e => setStyleQuery(e.target.value)}
                            className="w-full bg-white/5 border border-border/40 rounded-lg pl-7 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
                          />
                          {styleQuery && (
                            <button
                              onClick={() => setStyleQuery("")}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/40 hover:text-muted-foreground transition-colors"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2.5 min-h-[2rem] content-start">
                          {styles
                            .filter(s => s.toLowerCase().includes(styleQuery.toLowerCase()))
                            .map(style => (
                              <Badge
                                key={style}
                                variant={selectedStyles.includes(style) ? "default" : "outline"}
                                className={cn(
                                  "cursor-pointer hover:bg-primary/80 transition-all text-xs py-1.5 px-3 border-border/50 rounded-full",
                                  selectedStyles.includes(style) && "shadow-[0_0_10px_rgba(59,130,246,0.3)] bg-primary text-primary-foreground border-primary"
                                )}
                                onClick={() => handleStyleToggle(style)}
                                data-testid={`style-badge-${style}`}
                              >
                                {style}
                              </Badge>
                            ))}
                          {styles.filter(s => s.toLowerCase().includes(styleQuery.toLowerCase())).length === 0 && (
                            <p className="text-xs text-muted-foreground/50 italic">No styles match &quot;{styleQuery}&quot;</p>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Mood</h3>
                          {selectedMoods.length > 0 && (
                            <span className="text-[10px] text-primary/70 font-medium">{selectedMoods.length} selected</span>
                          )}
                        </div>
                        <div className="relative mb-2.5">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground/50 pointer-events-none" />
                          <input
                            type="text"
                            placeholder="Search moods…"
                            value={moodQuery}
                            onChange={e => setMoodQuery(e.target.value)}
                            className="w-full bg-white/5 border border-border/40 rounded-lg pl-7 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
                          />
                          {moodQuery && (
                            <button
                              onClick={() => setMoodQuery("")}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/40 hover:text-muted-foreground transition-colors"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2.5 min-h-[2rem] content-start">
                          {moods
                            .filter(m => m.toLowerCase().includes(moodQuery.toLowerCase()))
                            .map(mood => (
                              <Badge
                                key={mood}
                                variant={selectedMoods.includes(mood) ? "default" : "outline"}
                                className={cn(
                                  "cursor-pointer hover:bg-primary/80 transition-all text-xs py-1.5 px-3 border-border/50 rounded-full",
                                  selectedMoods.includes(mood) && "shadow-[0_0_10px_rgba(59,130,246,0.3)] bg-primary text-primary-foreground border-primary"
                                )}
                                onClick={() => handleMoodToggle(mood)}
                                data-testid={`mood-badge-${mood}`}
                              >
                                {mood}
                              </Badge>
                            ))}
                          {moods.filter(m => m.toLowerCase().includes(moodQuery.toLowerCase())).length === 0 && (
                            <p className="text-xs text-muted-foreground/50 italic">No moods match &quot;{moodQuery}&quot;</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              );
            })()}

            {/* Your AI Vision Output — always present */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">
                Your AI Vision
              </h3>

              {/* Output box */}
              <div className={cn(
                "relative w-full rounded-xl border transition-all duration-500 min-h-[110px]",
                generatedPrompt || isGenerating
                  ? "bg-primary/5 border-primary/30 shadow-[0_0_24px_rgba(59,130,246,0.1)]"
                  : "bg-black/20 border-border/40"
              )}>
                {/* Top accent gradient line */}
                <div className={cn(
                  "absolute top-0 left-0 w-full h-[2px] rounded-t-xl bg-gradient-to-r from-transparent via-primary to-transparent transition-opacity duration-500",
                  generatedPrompt || isGenerating ? "opacity-70" : "opacity-0"
                )} />

                <div className="p-4 pr-12">
                  {isGenerating ? (
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <Sparkles className="w-4 h-4 animate-spin text-primary shrink-0" />
                      <span
                        className="text-sm text-muted-foreground/80 italic transition-opacity duration-300"
                        style={{ opacity: loadingMsgVisible ? 1 : 0 }}
                      >
                        {LOADING_MESSAGES[loadingMsgIdx]}
                      </span>
                    </div>
                  ) : generatedPrompt ? (
                    <p className="text-sm leading-relaxed text-foreground font-medium selection:bg-primary/30 selection:text-white" data-testid="generated-prompt-text">
                      {displayedText}
                      {isTyping && (
                        <span className="inline-block w-[2px] h-[1em] bg-primary ml-[1px] align-middle animate-[blink_0.7s_step-end_infinite]" />
                      )}
                    </p>
                  ) : (
                    <p
                      className="text-sm text-muted-foreground/50 italic transition-opacity duration-400"
                      style={{ opacity: outputPlaceholderVisible ? 1 : 0 }}
                    >
                      {OUTPUT_PLACEHOLDERS[outputPlaceholderIdx]}
                    </p>
                  )}
                </div>

                {/* Copy button — top-right inside the box */}
                {generatedPrompt && !isGenerating && (
                  <button
                    onClick={copyToClipboard}
                    className={cn(
                      "absolute top-3 right-3 p-1.5 rounded-lg transition-all duration-200",
                      copied
                        ? "text-green-400 bg-green-400/10 scale-110"
                        : "text-muted-foreground hover:text-primary hover:bg-primary/10"
                    )}
                    title={copied ? "Copied! Clearing..." : "Copy & clear"}
                    data-testid="copy-result-btn"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Action row — like/unlike left, regenerate right */}
              {generatedPrompt && !isGenerating && !isTyping && (
                <div className="flex items-center justify-between pt-1 animate-in fade-in duration-300">
                  {/* Like / Unlike */}
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        const next = likeState === "liked" ? null : "liked";
                        setLikeState(next);
                        if (next === "liked") { setFeedbackType("liked"); setFeedbackOptions([]); setFeedbackSubmitted(false); setFeedbackOpen(true); }
                        else { setFeedbackOpen(false); }
                      }}
                      className={cn(
                        "flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl border backdrop-blur-sm transition-all duration-200",
                        likeState === "liked"
                          ? "text-emerald-300 border-emerald-400/30 scale-105"
                          : "text-muted-foreground/60 border-white/8 hover:text-emerald-300 hover:border-emerald-400/25"
                      )}
                      style={{
                        background: likeState === "liked"
                          ? "rgba(52,211,153,0.08)"
                          : "rgba(255,255,255,0.04)",
                      }}
                      title="Like this prompt"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                    <button
                      onClick={() => {
                        const next = likeState === "disliked" ? null : "disliked";
                        setLikeState(next);
                        if (next === "disliked") { setFeedbackType("disliked"); setFeedbackOptions([]); setFeedbackSubmitted(false); setFeedbackOpen(true); }
                        else { setFeedbackOpen(false); }
                      }}
                      className={cn(
                        "flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl border backdrop-blur-sm transition-all duration-200",
                        likeState === "disliked"
                          ? "text-rose-300 border-rose-400/30 scale-105"
                          : "text-muted-foreground/60 border-white/8 hover:text-rose-300 hover:border-rose-400/25"
                      )}
                      style={{
                        background: likeState === "disliked"
                          ? "rgba(251,113,133,0.08)"
                          : "rgba(255,255,255,0.04)",
                      }}
                      title="Dislike this prompt"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>

                  {/* Regenerate */}
                  <button
                    onClick={generatePrompt}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors px-3 py-1.5 rounded-lg hover:bg-primary/10"
                    data-testid="regenerate-btn"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Regenerate
                  </button>
                </div>
              )}
            </div>

          </div>
        </Tabs>
      </div>

      {/* History Section — logged-in users only */}
      {user && history.length > 0 && (() => {
        // ── Date grouping helper ──────────────────────────────────────────
        const getDateGroup = (ts: number): string => {
          const now = new Date();
          const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          const yesterday = new Date(today.getTime() - 86_400_000);
          const d = new Date(ts);
          const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
          if (day.getTime() === today.getTime()) return "Today";
          if (day.getTime() === yesterday.getTime()) return "Yesterday";
          const diff = Math.floor((today.getTime() - day.getTime()) / 86_400_000);
          if (diff < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
          return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
        };

        let lastGroup = "";
        return (
          <Collapsible className="rounded-2xl border border-white/10 overflow-hidden bg-white/[0.03] backdrop-blur-xl">
            <CollapsibleTrigger className="flex items-center justify-between w-full px-4 py-3.5 hover:bg-white/5 transition-colors group">
              <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                <Clock className="w-4 h-4" />
                Prompt History
                <Badge variant="secondary" className="ml-0.5 text-[10px] px-1.5 py-0 rounded-full">{history.length}</Badge>
              </span>
              <ChevronDown className="w-4 h-4 text-muted-foreground/60 transition-transform duration-200 [[data-state=open]_&]:rotate-180" />
            </CollapsibleTrigger>

            <CollapsibleContent>
              <div className="px-3 pb-3 pt-1 space-y-1 max-h-[480px] overflow-y-auto scrollbar-thin scrollbar-thumb-white/10">
                {history.map((item, i) => {
                  const isExpanded = expandedHistoryId === item.id;
                  const isPhoto = item.type === "photo";
                  const group = getDateGroup(item.timestamp);
                  const showGroupHeader = group !== lastGroup;
                  lastGroup = group;

                  const timeStr = new Date(item.timestamp).toLocaleTimeString(undefined, {
                    hour: "2-digit", minute: "2-digit",
                  });

                  return (
                    <div key={item.id} className="animate-in fade-in slide-in-from-top-1" style={{ animationDelay: `${i * 35}ms` }}>
                      {/* Date group separator */}
                      {showGroupHeader && (
                        <div className="flex items-center gap-2 py-2 px-1">
                          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/50">{group}</span>
                          <div className="flex-1 h-px bg-white/5" />
                        </div>
                      )}

                      {/* Glassmorphism card */}
                      <div
                        className={cn(
                          "relative rounded-xl border border-white/10 overflow-hidden transition-all duration-200 cursor-pointer",
                          "hover:scale-[1.012] active:scale-[0.998]",
                          "bg-white/[0.04] backdrop-blur-md",
                          "border-l-2",
                          isPhoto
                            ? "border-l-blue-500/60 shadow-[0_2px_20px_rgba(59,130,246,0.08)] hover:shadow-[0_4px_28px_rgba(59,130,246,0.20)] hover:border-blue-500/80"
                            : "border-l-orange-500/60 shadow-[0_2px_20px_rgba(249,115,22,0.08)] hover:shadow-[0_4px_28px_rgba(249,115,22,0.20)] hover:border-orange-500/80"
                        )}
                        onClick={() => setExpandedHistoryId(isExpanded ? null : item.id)}
                      >
                        {/* Subtle top glow stripe */}
                        <div className={cn(
                          "absolute top-0 left-0 right-0 h-px opacity-60",
                          isPhoto ? "bg-gradient-to-r from-blue-500/60 via-blue-400/20 to-transparent"
                                  : "bg-gradient-to-r from-orange-500/60 via-orange-400/20 to-transparent"
                        )} />

                        {/* Header row */}
                        <div className="flex items-start gap-2 px-3 pt-3 pb-2">
                          {/* Type badge */}
                          <span className={cn(
                            "flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 mt-px",
                            isPhoto
                              ? "bg-blue-500/15 text-blue-300 border border-blue-500/25"
                              : "bg-orange-500/15 text-orange-300 border border-orange-500/25"
                          )}>
                            {isPhoto
                              ? <><ImageIcon className="w-2.5 h-2.5" /> Vision</>
                              : <><Zap className="w-2.5 h-2.5" /> Text</>
                            }
                          </span>

                          {/* Length badge — only if saved */}
                          {item.promptLength && (
                            <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-full border border-white/10 text-muted-foreground/40 shrink-0 mt-px tracking-wide">
                              {item.promptLength === "short" ? "Short" : item.promptLength === "balanced" ? "Balanced" : "Detailed"}
                            </span>
                          )}

                          {/* Original idea preview */}
                          <span className="flex-1 text-xs text-foreground/70 truncate leading-5">
                            {item.originalPrompt || "Image Reference"}
                          </span>

                          {/* Time + expand arrow */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] text-muted-foreground/50">{timeStr}</span>
                            {isExpanded
                              ? <ChevronUp className="w-3 h-3 text-muted-foreground/50" />
                              : <ChevronDown className="w-3 h-3 text-muted-foreground/50" />}
                          </div>
                        </div>

                        {/* Preview text (collapsed) */}
                        {!isExpanded && (
                          <p className="px-3 pb-3 text-xs text-foreground/60 line-clamp-2 leading-relaxed">
                            {item.enhancedPrompt}
                          </p>
                        )}

                        {/* Expanded: full prompt + action row */}
                        {isExpanded && (
                          <div className="px-3 pb-3 space-y-3">
                            <p className={cn(
                              "text-xs text-foreground/90 leading-relaxed rounded-lg p-3 border",
                              isPhoto ? "bg-blue-950/20 border-blue-500/15" : "bg-orange-950/20 border-orange-500/15"
                            )}>
                              {item.enhancedPrompt}
                            </p>
                            <div className="flex justify-end gap-2">
                              <button
                                onClick={(e) => { e.stopPropagation(); deleteHistoryItem(item.id); }}
                                className="flex items-center gap-1.5 text-xs text-red-400/60 hover:text-red-400 px-2.5 py-1.5 rounded-lg hover:bg-red-500/10 transition-all"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); copyHistoryItem(item.enhancedPrompt); }}
                                className={cn(
                                  "flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg transition-all",
                                  isPhoto
                                    ? "text-blue-400/80 hover:text-blue-300 hover:bg-blue-500/10"
                                    : "text-orange-400/80 hover:text-orange-300 hover:bg-orange-500/10"
                                )}
                              >
                                <Copy className="w-3.5 h-3.5" />
                                Copy
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CollapsibleContent>
          </Collapsible>
        );
      })()}

      {/* Prompt history teaser for guests */}
      {!user && (
        <button
          onClick={() => setSignInModalOpen(true)}
          className="w-full flex items-center justify-center gap-2 p-3.5 rounded-xl border border-border/50 bg-card/50 text-muted-foreground hover:text-foreground hover:border-primary/30 hover:bg-primary/5 transition-all text-sm"
        >
          <LogIn className="w-4 h-4" />
          Sign in to save your prompt history
        </button>
      )}
    </motion.div>
    </AnimatePresence>

    {/* Feedback modal */}
    <FeedbackModal
      open={feedbackOpen}
      type={feedbackType}
      selected={feedbackOptions}
      onToggle={(opt) =>
        setFeedbackOptions(prev =>
          prev.includes(opt) ? prev.filter(o => o !== opt) : [...prev, opt]
        )
      }
      onSubmit={() => {
        setFeedbackSubmitted(true);
        setFeedbackOpen(false);
        toast({
          title: "✦ Thank you for your feedback!",
          duration: 2500,
          className: [
            "border border-white/10 shadow-2xl",
            "text-slate-100 font-medium",
            "backdrop-blur-xl rounded-2xl",
          ].join(" "),
          style: { background: "rgba(10,18,40,0.96)" },
        });
      }}
      onCancel={() => {
        setFeedbackOpen(false);
      }}
    />
    </>
  );
}
