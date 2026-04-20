import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Moon, Sun, Vibrate, Shield, FileText,
  Bug, Mail, Info, ChevronRight, ChevronLeft, Terminal,
  LogOut, Trash2, AlertTriangle, LogIn,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { User } from "@/lib/firebase";
import promptlyLogo from "@assets/1776355107023_1776360976928.jpg";

interface SettingsPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVersionTap: () => void;
  versionTapCount: number;
  isDark: boolean;
  onThemeToggle: (dark: boolean) => void;
  isAdmin?: boolean;
  onMasterControl?: () => void;
  user?: User | null;
  onLogout?: () => void;
  onDeleteAccount?: () => void;
  onSignIn?: () => void;
}

export function SettingsPanel({
  open,
  onOpenChange,
  onVersionTap,
  isDark,
  onThemeToggle,
  isAdmin = false,
  onMasterControl,
  user,
  onLogout,
  onDeleteAccount,
  onSignIn,
}: SettingsPanelProps) {
  const [haptic, setHaptic] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [legalView, setLegalView] = useState<null | "privacy" | "terms">(null);

  const handleClose = () => {
    setConfirmDelete(false);
    setLegalView(null);
    onOpenChange(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          if (legalView) {
            setLegalView(null);
          } else {
            handleClose();
          }
        } else {
          onOpenChange(true);
        }
      }}
    >
      <SheetContent
        side="right"
        className="w-full max-w-sm bg-[#090e1a] border-l border-[#1a2a4a] text-white overflow-y-auto p-0"
      >
        <SheetHeader className="px-5 pt-6 pb-4 border-b border-[#1a2a4a]">
          <AnimatePresence mode="wait" initial={false}>
            {legalView ? (
              <motion.div
                key="legal-header"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
              >
                <motion.button
                  onClick={() => setLegalView(null)}
                  whileHover={{ x: -2 }}
                  whileTap={{ scale: 0.94 }}
                  transition={{ type: "spring", stiffness: 400, damping: 25 }}
                  className="flex items-center gap-1 mb-3 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Settings
                </motion.button>
                <SheetTitle className="text-white text-lg font-bold tracking-wide">
                  <span
                    className="text-transparent bg-clip-text"
                    style={{ backgroundImage: "linear-gradient(90deg,#00c8ff,#3b82f6)" }}
                  >
                    {legalView === "privacy" ? "Privacy Policy" : "Terms of Service"}
                  </span>
                </SheetTitle>
                <p className="text-xs text-slate-500 mt-0.5">Promptly AI Labs</p>
              </motion.div>
            ) : (
              <motion.div
                key="settings-header"
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
              >
                <SheetTitle className="text-white text-lg font-bold tracking-wide">
                  <span
                    className="text-transparent bg-clip-text"
                    style={{ backgroundImage: "linear-gradient(90deg,#00c8ff,#3b82f6)" }}
                  >
                    Settings
                  </span>
                </SheetTitle>
                <p className="text-xs text-slate-500 mt-0.5">Promptly AI Systems</p>
              </motion.div>
            )}
          </AnimatePresence>
        </SheetHeader>

        <AnimatePresence mode="wait" initial={false}>
          {legalView ? (
            <motion.div
              key={legalView}
              initial={{ opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 28 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="px-5 py-8 space-y-6"
            >
              {legalView === "privacy" ? <LegalPrivacyContent /> : <LegalTermsContent />}
            </motion.div>
          ) : (
            <motion.div
              key="settings"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
        <div className="px-5 py-4 space-y-6">

          {/* ── LOGGED OUT: Sign-In prompt ───────────────────────────────── */}
          <AnimatePresence mode="wait">
            {!user ? (
              <motion.div
                key="signed-out"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: "easeOut" }}
              >
                <div
                  className="rounded-2xl overflow-hidden p-5 flex flex-col items-center text-center gap-4"
                  style={{
                    background: "linear-gradient(145deg, #0c1830 0%, #080f1e 100%)",
                    border: "1px solid rgba(0,200,255,0.18)",
                  }}
                >
                  {/* Top accent */}
                  <div
                    className="absolute left-0 right-0 top-0 h-[2px] rounded-t-2xl"
                    style={{ background: "linear-gradient(90deg, transparent, #00c8ff, #3b82f6, transparent)" }}
                  />

                  <img
                    src={promptlyLogo}
                    alt="Promptly.AI"
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: "50%",
                      objectFit: "cover",
                      border: "2px solid rgba(0,200,255,0.4)",
                      boxShadow: "0 0 18px rgba(0,150,255,0.3)",
                    }}
                  />

                  <div>
                    <p className="text-white font-semibold text-sm">You're not signed in</p>
                    <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                      Sign in to save history, generate video prompts, and more.
                    </p>
                  </div>

                  <button
                    onClick={() => { handleClose(); setTimeout(() => onSignIn?.(), 200); }}
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl font-semibold text-sm text-white transition-all duration-150 active:scale-[0.97]"
                    style={{
                      background: "linear-gradient(135deg, rgba(0,200,255,0.2) 0%, rgba(59,130,246,0.2) 100%)",
                      border: "1px solid rgba(0,200,255,0.35)",
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "linear-gradient(135deg, rgba(0,200,255,0.28) 0%, rgba(59,130,246,0.28) 100%)"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "linear-gradient(135deg, rgba(0,200,255,0.2) 0%, rgba(59,130,246,0.2) 100%)"; }}
                  >
                    <LogIn className="w-4 h-4 text-cyan-400" />
                    Sign In with Google
                  </button>
                </div>
              </motion.div>
            ) : (
              /* ── LOGGED IN: Profile card + account section ─────────────── */
              <motion.div
                key="signed-in"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: "easeOut" }}
                className="space-y-4"
              >
                {/* Profile card */}
                <div
                  className="rounded-xl border border-[#1a2a4a] bg-[#0d1528] p-4 flex items-center gap-4"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName ?? "User"}
                      className="w-14 h-14 rounded-full object-cover shrink-0"
                      style={{
                        border: "2px solid rgba(0,200,255,0.5)",
                        boxShadow: "0 0 14px rgba(0,200,255,0.3)",
                      }}
                    />
                  ) : (
                    <div
                      className="w-14 h-14 rounded-full shrink-0 flex items-center justify-center text-xl font-bold text-white"
                      style={{
                        background: "linear-gradient(135deg,#00c8ff,#3b82f6)",
                        border: "2px solid rgba(0,200,255,0.5)",
                        boxShadow: "0 0 14px rgba(0,200,255,0.3)",
                      }}
                    >
                      {(user.displayName ?? user.email ?? "U")[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    {user.displayName && (
                      <p className="text-sm font-semibold text-white truncate">{user.displayName}</p>
                    )}
                    <p className="text-xs text-slate-400 truncate">{user.email}</p>
                    {isAdmin && (
                      <span
                        className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider"
                        style={{
                          background: "linear-gradient(90deg,rgba(0,200,255,0.15),rgba(59,130,246,0.15))",
                          border: "1px solid rgba(0,200,255,0.3)",
                          color: "#00c8ff",
                        }}
                      >
                        ADMIN
                      </span>
                    )}
                  </div>
                </div>

                {/* Account actions */}
                <Section label="Account">
                  {isAdmin && onMasterControl && (
                    <SettingRow
                      icon={<Terminal className="w-4 h-4 text-cyan-400" />}
                      label="Master Control"
                      sublabel="Admin panel"
                      right={<ChevronRight className="w-4 h-4 text-slate-500" />}
                      onClick={() => { onOpenChange(false); setTimeout(() => onMasterControl(), 200); }}
                    />
                  )}

                  {/* Sign Out — red accent */}
                  <div
                    className="flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors duration-150 group"
                    style={{ background: "transparent" }}
                    onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background = "rgba(220,38,38,0.06)"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background = "transparent"; }}
                    onMouseDown={e => { (e.currentTarget as HTMLDivElement).style.background = "rgba(220,38,38,0.1)"; }}
                    onMouseUp={e => { (e.currentTarget as HTMLDivElement).style.background = "rgba(220,38,38,0.06)"; }}
                    onClick={onLogout}
                  >
                    <div
                      className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ background: "rgba(220,38,38,0.12)", border: "1px solid rgba(220,38,38,0.2)" }}
                    >
                      <LogOut className="w-4 h-4 text-red-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-red-400">Sign Out</p>
                      <p className="text-xs text-slate-500 truncate">Sign out of your account</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-red-500/50 shrink-0" />
                  </div>

                  {/* Delete account */}
                  <div>
                    {!confirmDelete ? (
                      <SettingRow
                        icon={<Trash2 className="w-4 h-4 text-red-600" />}
                        label="Delete Account"
                        sublabel="Permanently remove your account"
                        right={<ChevronRight className="w-4 h-4 text-slate-500" />}
                        onClick={() => setConfirmDelete(true)}
                        danger
                      />
                    ) : (
                      <div className="px-4 py-4 bg-red-950/30 border-t border-red-900/40">
                        <div className="flex items-start gap-3 mb-4">
                          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-red-300">Delete your account?</p>
                            <p className="text-xs text-red-400/80 mt-0.5 leading-relaxed">
                              This action is permanent and cannot be undone. All your data will be erased.
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            className="flex-1 py-2 rounded-lg text-xs font-semibold bg-white/5 text-slate-300 hover:bg-white/10 active:bg-white/15 transition-colors"
                            onClick={() => setConfirmDelete(false)}
                          >
                            Cancel
                          </button>
                          <button
                            className="flex-1 py-2 rounded-lg text-xs font-bold text-white transition-colors"
                            style={{ background: "linear-gradient(90deg,#dc2626,#b91c1c)" }}
                            onClick={() => { setConfirmDelete(false); onDeleteAccount?.(); }}
                          >
                            Yes, Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </Section>
                <Separator className="bg-[#1a2a4a]" />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Preferences */}
          <Section label="Preferences">
            <SettingRow
              icon={isDark ? <Moon className="w-4 h-4 text-blue-400" /> : <Sun className="w-4 h-4 text-yellow-400" />}
              label={isDark ? "Dark Mode" : "Light Mode"}
              right={
                <Switch
                  checked={isDark}
                  onCheckedChange={onThemeToggle}
                  className="data-[state=checked]:bg-blue-500"
                />
              }
            />
            <SettingRow
              icon={<Vibrate className="w-4 h-4 text-purple-400" />}
              label="Haptic Feedback"
              right={
                <Switch
                  checked={haptic}
                  onCheckedChange={setHaptic}
                  className="data-[state=checked]:bg-purple-500"
                />
              }
            />
          </Section>

          <Separator className="bg-[#1a2a4a]" />

          {/* Legal */}
          <Section label="Legal">
            <SettingRow
              icon={<Shield className="w-4 h-4 text-cyan-400" />}
              label="Privacy Policy"
              sublabel="Promptly AI Labs"
              right={<ChevronRight className="w-4 h-4 text-slate-500" />}
              onClick={() => setLegalView("privacy")}
            />
            <SettingRow
              icon={<FileText className="w-4 h-4 text-cyan-400" />}
              label="Terms of Service"
              sublabel="Promptly AI Labs"
              right={<ChevronRight className="w-4 h-4 text-slate-500" />}
              onClick={() => setLegalView("terms")}
            />
          </Section>

          <Separator className="bg-[#1a2a4a]" />

          {/* Support */}
          <Section label="Support">
            <SettingRow
              icon={<Bug className="w-4 h-4 text-red-400" />}
              label="Report a Bug"
              right={<ChevronRight className="w-4 h-4 text-slate-500" />}
              onClick={() => window.open("mailto:support@promptlyai.com?subject=Bug Report", "_blank")}
            />
            <SettingRow
              icon={<Mail className="w-4 h-4 text-green-400" />}
              label="Contact Support"
              sublabel="support@promptlyai.com"
              right={<ChevronRight className="w-4 h-4 text-slate-500" />}
              onClick={() => window.open("mailto:support@promptlyai.com", "_blank")}
            />
          </Section>

          <Separator className="bg-[#1a2a4a]" />

          {/* About */}
          <Section label="About">
            <VersionRow onVersionTap={onVersionTap} />
            <div className="mt-3 text-center">
              <p className="text-[11px] text-slate-600">
                © 2026 Promptly AI Systems. All rights reserved.
              </p>
            </div>
          </Section>

        </div>
            </motion.div>
          )}
        </AnimatePresence>
      </SheetContent>
    </Sheet>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 mb-2 px-1">{label}</p>
      <div className="rounded-xl overflow-hidden border border-[#1a2a4a] bg-[#0d1528] divide-y divide-[#1a2a4a]">
        {children}
      </div>
    </div>
  );
}

function SettingRow({
  icon,
  label,
  sublabel,
  right,
  onClick,
  danger = false,
}: {
  icon: React.ReactNode;
  label: string;
  sublabel?: string;
  right?: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 px-4 py-3",
        onClick ? "cursor-pointer hover:bg-white/5 active:bg-white/10 transition-colors" : ""
      )}
      onClick={onClick}
    >
      <div className="shrink-0 w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm font-medium", danger ? "text-red-500" : "text-white")}>{label}</p>
        {sublabel && <p className="text-xs text-slate-500 truncate">{sublabel}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

function VersionRow({ onVersionTap }: { onVersionTap: () => void }) {
  return (
    <div
      className="flex items-center gap-3 px-4 py-3 cursor-pointer select-none hover:bg-white/5 active:bg-white/10 transition-colors"
      onClick={onVersionTap}
    >
      <div className="shrink-0 w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
        <Info className="w-4 h-4 text-slate-400" />
      </div>
      <div className="flex-1">
        <p className="text-sm font-medium text-white">Version</p>
      </div>
      <span className="text-xs font-mono text-slate-400">v1.0.0</span>
    </div>
  );
}

function LegalCard({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="rounded-2xl p-5"
      style={{
        background: "linear-gradient(145deg, #0c1830 0%, #080f1e 100%)",
        border: "1px solid rgba(0,200,255,0.12)",
      }}
    >
      {children}
    </div>
  );
}

function LegalPrivacyContent() {
  return (
    <div className="space-y-6">
      {/* Icon + heading */}
      <div className="flex flex-col items-center text-center gap-3">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center"
          style={{
            background: "linear-gradient(135deg, rgba(0,200,255,0.15), rgba(59,130,246,0.15))",
            border: "1px solid rgba(0,200,255,0.25)",
            boxShadow: "0 0 20px rgba(0,150,255,0.15)",
          }}
        >
          <Shield className="w-6 h-6 text-cyan-400" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Promptly AI Labs</p>
          <p className="text-[11px] text-slate-600 mt-0.5">Last updated: January 2025</p>
        </div>
      </div>

      {/* Content */}
      <LegalCard>
        <p className="text-sm leading-relaxed text-slate-300">
          We only use your email address for authentication purposes and do not sell it to anyone.
          Prompts are processed solely for your convenience.
        </p>
      </LegalCard>

      {/* Footer note */}
      <p className="text-[11px] text-center text-slate-600 leading-relaxed px-2">
        © 2026 Promptly AI Systems. All rights reserved.
      </p>
    </div>
  );
}

function LegalTermsContent() {
  return (
    <div className="space-y-6">
      {/* Icon + heading */}
      <div className="flex flex-col items-center text-center gap-3">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center"
          style={{
            background: "linear-gradient(135deg, rgba(0,200,255,0.15), rgba(59,130,246,0.15))",
            border: "1px solid rgba(0,200,255,0.25)",
            boxShadow: "0 0 20px rgba(0,150,255,0.15)",
          }}
        >
          <FileText className="w-6 h-6 text-cyan-400" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Promptly AI Labs</p>
          <p className="text-[11px] text-slate-600 mt-0.5">Last updated: January 2025</p>
        </div>
      </div>

      {/* Content */}
      <LegalCard>
        <p className="text-sm leading-relaxed text-slate-300">
          This app is for AI experimentation and learning purposes.
          All responses are generated by AI.
        </p>
      </LegalCard>

      {/* Footer note */}
      <p className="text-[11px] text-center text-slate-600 leading-relaxed px-2">
        © 2026 Promptly AI Systems. All rights reserved.
      </p>
    </div>
  );
}
