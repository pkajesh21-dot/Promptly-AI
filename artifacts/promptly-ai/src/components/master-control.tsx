import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Key, Cpu, Zap, Save, RefreshCw, Eye, EyeOff, CheckCircle2, AlertCircle, ChevronLeft,
  Users, Activity, Sparkles
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { auth } from "@/lib/firebase";

async function getAdminHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const token = await user.getIdToken();
  return { "Content-Type": "application/json", "Authorization": `Bearer ${token}` };
}

const MODELS = [
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", badge: "Fast", provider: "gemini" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", badge: "Best", provider: "gemini" },
  { id: "gemini-1.5-flash", label: "Gemini 1.5 Flash", badge: "Stable", provider: "gemini" },
  { id: "gemini-1.5-pro", label: "Gemini 1.5 Pro", badge: "Balanced", provider: "gemini" },
  { id: "groq:llama-3.1-8b-instant", label: "Llama 3.1 8B", badge: "Groq", provider: "groq" },
];

const MAX_KEYS = 10;
const MAX_GROQ_KEYS = 5;

interface MasterControlProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBack?: () => void;
}

interface KeySlot { index: number; masked: string; hasValue: boolean }

export function MasterControlPanel({ open, onOpenChange, onBack }: MasterControlProps) {
  const { toast } = useToast();

  const [keys, setKeys] = useState<string[]>(Array(MAX_KEYS).fill(""));
  const [keySlots, setKeySlots] = useState<KeySlot[]>([]);
  const [showKeys, setShowKeys] = useState<boolean[]>(Array(MAX_KEYS).fill(false));
  const [groqKeys, setGroqKeys] = useState<string[]>(Array(MAX_GROQ_KEYS).fill(""));
  const [groqKeySlots, setGroqKeySlots] = useState<KeySlot[]>([]);
  const [showGroqKeys, setShowGroqKeys] = useState<boolean[]>(Array(MAX_GROQ_KEYS).fill(false));
  const [groqActiveKeyIndex, setGroqActiveKeyIndex] = useState(0);
  const [savingGroq, setSavingGroq] = useState(false);
  const [selectedModel, setSelectedModel] = useState("gemini-2.5-flash");
  const [intensity, setIntensity] = useState(50);
  const [activeKeyIndex, setActiveKeyIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // ── Analytics state ──────────────────────────────────────────────────────────
  interface AnalyticsData { totalUsers: number; dailyActiveUsers: number; totalPromptsGenerated: number; asOf: string }
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState(false);

  const fetchAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    setAnalyticsError(false);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/analytics", { headers });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json() as AnalyticsData;
      setAnalytics(data);
    } catch {
      setAnalyticsError(true);
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  const fetchKeys = useCallback(async () => {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/keys", { headers });
      if (!res.ok) return;
      const data = await res.json();
      setKeySlots(data.keys);
      setActiveKeyIndex(data.activeIndex);
      setKeys(Array(MAX_KEYS).fill(""));
    } catch { /* ignore */ }
  }, []);

  const fetchGroqKeys = useCallback(async () => {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/groq-keys", { headers });
      if (!res.ok) return;
      const data = await res.json();
      setGroqKeySlots(data.keys);
      setGroqActiveKeyIndex(data.activeIndex);
      setGroqKeys(Array(MAX_GROQ_KEYS).fill(""));
    } catch { /* ignore */ }
  }, []);

  const fetchConfig = useCallback(async () => {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/config", { headers });
      if (!res.ok) return;
      const data = await res.json();
      setSelectedModel(data.model ?? "gemini-2.5-flash");
      setIntensity(data.creativeIntensity ?? 50);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (open) {
      fetchKeys();
      fetchGroqKeys();
      fetchConfig();
      fetchAnalytics();
    }
  }, [open, fetchKeys, fetchGroqKeys, fetchConfig, fetchAnalytics]);

  const handleSaveKeys = async () => {
    setSaving(true);
    try {
      const payload = keys.map((k, i) => {
        if (k.trim()) return k.trim();
        const existing = keySlots.find(s => s.index === i);
        return existing?.hasValue ? "__KEEP__" : "";
      });
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/keys", {
        method: "POST",
        headers,
        body: JSON.stringify({ keys: payload }),
      });
      if (!res.ok) throw new Error("Failed to save");
      toast({ title: "API Keys Saved", description: "Key rotation pool updated." });
      fetchKeys();
    } catch {
      toast({ title: "Error", description: "Could not save keys.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers,
        body: JSON.stringify({ model: selectedModel, creativeIntensity: intensity }),
      });
      if (!res.ok) throw new Error("Failed");
      toast({ title: "Config Saved", description: `Model: ${selectedModel} | Intensity: ${intensity}` });
    } catch {
      toast({ title: "Error", description: "Could not save config.", variant: "destructive" });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveGroqKeys = async () => {
    setSavingGroq(true);
    try {
      const payload = groqKeys.map((k, i) => {
        if (k.trim()) return k.trim();
        const existing = groqKeySlots.find(s => s.index === i);
        return existing?.hasValue ? "__KEEP__" : "";
      });
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/groq-keys", {
        method: "POST",
        headers,
        body: JSON.stringify({ keys: payload }),
      });
      if (!res.ok) throw new Error("Failed to save");
      toast({ title: "Groq Keys Saved", description: "Groq API key pool updated." });
      fetchGroqKeys();
    } catch {
      toast({ title: "Error", description: "Could not save Groq keys.", variant: "destructive" });
    } finally {
      setSavingGroq(false);
    }
  };

  const toggleShowKey = (i: number) => {
    setShowKeys(prev => {
      const next = [...prev];
      next[i] = !next[i];
      return next;
    });
  };

  const toggleShowGroqKey = (i: number) => {
    setShowGroqKeys(prev => {
      const next = [...prev];
      next[i] = !next[i];
      return next;
    });
  };

  const intensityLabel =
    intensity < 25 ? "Conservative" :
    intensity < 50 ? "Balanced" :
    intensity < 75 ? "Creative" : "Maximum";

  const handleClose = () => {
    if (onBack) {
      onBack();
    } else {
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-lg w-full bg-[#06080f] border border-[#00c8ff]/30 text-white overflow-y-auto max-h-[90vh] p-0">
        {/* Header */}
        <DialogHeader className="px-4 pt-5 pb-4 border-b border-[#0d2040]">
          {/* Back button row */}
          <div className="flex items-center gap-2 mb-3">
            <motion.button
              onClick={handleClose}
              whileHover={{ x: -2 }}
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 400, damping: 25 }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-white hover:bg-white/8 active:bg-white/12 transition-colors duration-150"
              aria-label="Back to Settings"
            >
              <ChevronLeft className="w-4 h-4" />
              Settings
            </motion.button>
          </div>

          <DialogTitle className="flex items-center gap-2 px-2">
            <span
              className="text-transparent bg-clip-text text-xl font-black tracking-widest uppercase"
              style={{ backgroundImage: "linear-gradient(90deg,#00c8ff,#3b82f6,#a855f7)" }}
            >
              Master Control
            </span>
            <Badge className="bg-red-500/20 text-red-400 border-red-500/30 text-[10px] font-bold tracking-wider">
              ADMIN
            </Badge>
          </DialogTitle>
          <p className="text-xs text-slate-500 mt-0.5 px-2">Promptly AI Systems — Restricted Access</p>
        </DialogHeader>

        <div className="px-6 py-5 space-y-6">

          {/* AI Model Selection */}
          <div>
            <SectionLabel icon={<Cpu className="w-3.5 h-3.5" />} label="AI Model" />
            <div className="grid grid-cols-2 gap-2 mt-2">
              {MODELS.map(m => (
                <button
                  key={m.id}
                  onClick={() => setSelectedModel(m.id)}
                  className={cn(
                    "relative rounded-xl border px-3 py-2.5 text-left transition-all duration-200",
                    selectedModel === m.id
                      ? m.provider === "groq"
                        ? "border-orange-400/60 bg-orange-400/10"
                        : "border-[#00c8ff]/60 bg-[#00c8ff]/10"
                      : "border-[#1a2a4a] bg-[#0d1528] hover:border-[#1a3a5a]"
                  )}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-xs font-semibold text-white">{m.label}</span>
                    <span className={cn(
                      "text-[10px] font-bold px-1.5 py-0.5 rounded-full",
                      m.badge === "Best" ? "bg-purple-500/20 text-purple-300" :
                      m.badge === "Fast" ? "bg-cyan-500/20 text-cyan-300" :
                      m.badge === "Groq" ? "bg-orange-500/20 text-orange-300" :
                      "bg-slate-500/20 text-slate-300"
                    )}>{m.badge}</span>
                  </div>
                  {m.provider === "groq" && (
                    <p className="text-[9px] text-orange-400/70 mt-0.5">Text-only · Ultra-fast</p>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Creative Intensity */}
          <div>
            <SectionLabel icon={<Zap className="w-3.5 h-3.5" />} label="Creative Intensity" />
            <div className="mt-3 px-1 space-y-3">
              <Slider
                value={[intensity]}
                onValueChange={([v]) => setIntensity(v)}
                min={0}
                max={100}
                step={1}
                className="w-full [&_.slider-thumb]:border-cyan-400 [&_.slider-track]:bg-cyan-500"
              />
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Conservative</span>
                <span
                  className="font-bold text-sm"
                  style={{ color: intensity < 30 ? "#94a3b8" : intensity < 60 ? "#00c8ff" : intensity < 85 ? "#3b82f6" : "#a855f7" }}
                >
                  {intensity}% — {intensityLabel}
                </span>
                <span className="text-slate-500">Maximum</span>
              </div>
            </div>
          </div>

          <Button
            onClick={handleSaveConfig}
            disabled={savingConfig}
            className="w-full bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-semibold text-sm h-9"
          >
            {savingConfig ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            Save Model & Intensity
          </Button>

          <Separator className="bg-[#0d2040]" />

          {/* API Key Pool */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <SectionLabel icon={<Key className="w-3.5 h-3.5" />} label="API Key Rotation Pool" />
              <div className="flex items-center gap-1.5 text-[11px]">
                <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                <span className="text-slate-400">Active: Key #{activeKeyIndex + 1}</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mb-3">
              Enter up to {MAX_KEYS} Gemini API keys. The server auto-rotates on quota errors.
            </p>
            <div className="space-y-2">
              {Array.from({ length: MAX_KEYS }).map((_, i) => {
                const slot = keySlots.find(s => s.index === i);
                const isActive = activeKeyIndex === i && slot?.hasValue;
                return (
                  <div key={i} className="flex items-center gap-2">
                    <div className={cn(
                      "shrink-0 w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center",
                      isActive ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/50" : "bg-white/5 text-slate-500"
                    )}>
                      {i + 1}
                    </div>
                    <div className="relative flex-1">
                      <Input
                        type={showKeys[i] ? "text" : "password"}
                        placeholder={slot?.hasValue ? slot.masked : `API Key ${i + 1} (optional)`}
                        value={keys[i]}
                        onChange={e => {
                          const updated = [...keys];
                          updated[i] = e.target.value;
                          setKeys(updated);
                        }}
                        className="bg-[#0d1528] border-[#1a2a4a] text-white text-xs h-8 pr-8 placeholder:text-slate-600 focus:border-cyan-500/40"
                      />
                      <button
                        type="button"
                        onClick={() => toggleShowKey(i)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                      >
                        {showKeys[i] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {slot?.hasValue && !keys[i] && (
                      <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />
                    )}
                    {!slot?.hasValue && !keys[i] && (
                      <AlertCircle className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] text-slate-600 mt-2">
              Leave a field blank to keep the existing key. Keys are stored securely server-side.
            </p>
          </div>

          <Button
            onClick={handleSaveKeys}
            disabled={saving}
            className="w-full bg-gradient-to-r from-blue-700 to-purple-700 hover:from-blue-600 hover:to-purple-600 text-white font-semibold text-sm h-9"
          >
            {saving ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            Save Gemini Key Pool
          </Button>

          <Separator className="bg-[#0d2040]" />

          {/* Groq API Key Pool */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <SectionLabel icon={<Key className="w-3.5 h-3.5 text-orange-400" />} label="Groq API Keys" />
              <div className="flex items-center gap-1.5 text-[11px]">
                <div className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
                <span className="text-slate-400">Active: Key #{groqActiveKeyIndex + 1}</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mb-3">
              Enter up to {MAX_GROQ_KEYS} Groq API keys (Bearer auth). Used when a Groq model is selected.
            </p>
            <div className="space-y-2">
              {Array.from({ length: MAX_GROQ_KEYS }).map((_, i) => {
                const slot = groqKeySlots.find(s => s.index === i);
                const isActive = groqActiveKeyIndex === i && slot?.hasValue;
                return (
                  <div key={i} className="flex items-center gap-2">
                    <div className={cn(
                      "shrink-0 w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center",
                      isActive ? "bg-orange-500/20 text-orange-300 ring-1 ring-orange-500/50" : "bg-white/5 text-slate-500"
                    )}>
                      {i + 1}
                    </div>
                    <div className="relative flex-1">
                      <Input
                        type={showGroqKeys[i] ? "text" : "password"}
                        placeholder={slot?.hasValue ? slot.masked : `Groq Key ${i + 1}${i === 0 ? " (required)" : " (optional)"}`}
                        value={groqKeys[i]}
                        onChange={e => {
                          const updated = [...groqKeys];
                          updated[i] = e.target.value;
                          setGroqKeys(updated);
                        }}
                        className="bg-[#0d1528] border-[#2a1a0a] text-white text-xs h-8 pr-8 placeholder:text-slate-600 focus:border-orange-500/40"
                      />
                      <button
                        type="button"
                        onClick={() => toggleShowGroqKey(i)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                      >
                        {showGroqKeys[i] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {slot?.hasValue && !groqKeys[i] && (
                      <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />
                    )}
                    {!slot?.hasValue && !groqKeys[i] && (
                      <AlertCircle className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] text-slate-600 mt-2">
              Get your free key at <span className="text-orange-400/70">console.groq.com</span>. Leave blank to keep existing.
            </p>
          </div>

          <Button
            onClick={handleSaveGroqKeys}
            disabled={savingGroq}
            className="w-full bg-gradient-to-r from-orange-700 to-amber-700 hover:from-orange-600 hover:to-amber-600 text-white font-semibold text-sm h-9"
          >
            {savingGroq ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            Save Groq Key Pool
          </Button>

          {/* ── User Analytics ─────────────────────────────────────────────── */}
          <Separator className="bg-[#0d2040]" />
          <div>
            <div className="flex items-center justify-between mb-3">
              <SectionLabel icon={<Users className="w-3.5 h-3.5" />} label="User Analytics" />
              <button
                onClick={fetchAnalytics}
                disabled={analyticsLoading}
                className="flex items-center gap-1 text-[10px] text-slate-500 hover:text-cyan-400 transition-colors disabled:opacity-40"
              >
                <RefreshCw className={cn("w-3 h-3", analyticsLoading && "animate-spin")} />
                Refresh
              </button>
            </div>

            {analyticsError ? (
              <div className="rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-center">
                <p className="text-xs text-red-400">Could not load analytics.</p>
                <button onClick={fetchAnalytics} className="text-[10px] text-red-400/70 hover:text-red-400 mt-1 underline">
                  Try again
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {/* Row 1: Total Users + Total Prompts Generated */}
                <div className="grid grid-cols-2 gap-3">
                  {/* Total Users */}
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35 }}
                    className="rounded-xl border border-[#1a3a5a] bg-gradient-to-br from-[#0d1e38] to-[#060e1a] px-4 py-3.5 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center gap-1.5 text-cyan-400">
                      <Users className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Total Users</span>
                    </div>
                    {analyticsLoading ? (
                      <div className="h-7 w-16 rounded-md bg-white/5 animate-pulse" />
                    ) : (
                      <span
                        className="text-2xl font-black tabular-nums text-transparent bg-clip-text"
                        style={{ backgroundImage: "linear-gradient(135deg,#00c8ff,#3b82f6)" }}
                      >
                        {analytics?.totalUsers ?? "–"}
                      </span>
                    )}
                    <p className="text-[9px] text-slate-600 leading-tight">Registered accounts</p>
                  </motion.div>

                  {/* Total Prompts Generated */}
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: 0.06 }}
                    className="rounded-xl border border-[#1a3a2a] bg-gradient-to-br from-[#0d2218] to-[#060e1a] px-4 py-3.5 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center gap-1.5 text-emerald-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Prompts Made</span>
                    </div>
                    {analyticsLoading ? (
                      <div className="h-7 w-16 rounded-md bg-white/5 animate-pulse" />
                    ) : (
                      <span
                        className="text-2xl font-black tabular-nums text-transparent bg-clip-text"
                        style={{ backgroundImage: "linear-gradient(135deg,#34d399,#10b981)" }}
                      >
                        {analytics?.totalPromptsGenerated?.toLocaleString() ?? "–"}
                      </span>
                    )}
                    <p className="text-[9px] text-slate-600 leading-tight">All-time prompts generated</p>
                  </motion.div>
                </div>

                {/* Row 2: Daily Active Users — full width */}
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.12 }}
                  className="rounded-xl border border-[#2a1a4a] bg-gradient-to-br from-[#150d2a] to-[#060e1a] px-4 py-3.5 flex flex-col gap-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-purple-400" />
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Active Today</span>
                  </div>
                  {analyticsLoading ? (
                    <div className="h-7 w-12 rounded-md bg-white/5 animate-pulse" />
                  ) : (
                    <span
                      className="text-2xl font-black tabular-nums text-transparent bg-clip-text"
                      style={{ backgroundImage: "linear-gradient(135deg,#a855f7,#6366f1)" }}
                    >
                      {analytics?.dailyActiveUsers ?? "–"}
                    </span>
                  )}
                  <p className="text-[9px] text-slate-600 leading-tight">Daily active users</p>
                </motion.div>
              </div>
            )}

            {analytics && !analyticsError && (
              <p className="text-[9px] text-slate-700 mt-2 text-right">
                Updated {new Date(analytics.asOf).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
          </div>

        </div>
      </DialogContent>
    </Dialog>
  );
}

function SectionLabel({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-cyan-400">{icon}</span>
      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{label}</span>
    </div>
  );
}
