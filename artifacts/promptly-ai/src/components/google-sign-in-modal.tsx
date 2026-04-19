import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { signInWithGoogle } from "@/lib/firebase";
import { AuthLoadingOverlay } from "./auth-loading-overlay";
import promptlyLogo from "@assets/1776355107023_1776360976928.jpg";

interface GoogleSignInModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function GoogleSignInModal({ open, onOpenChange, onSuccess }: GoogleSignInModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
      onOpenChange(false);
      onSuccess?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign-in failed. Please try again.";
      if (!msg.includes("popup-closed")) {
        setError("Sign-in failed. Please try again.");
      }
      setLoading(false);
    }
  };

  return (
    <>
      <AuthLoadingOverlay visible={loading} />

      <Dialog open={open && !loading} onOpenChange={(v) => { if (!loading) onOpenChange(v); }}>
        <DialogContent className="max-w-sm w-full p-0 border-0 bg-transparent shadow-none flex items-center justify-center">
          <AnimatePresence>
            {open && !loading && (
              <motion.div
                key="signin-card"
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 8 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                className="w-full rounded-2xl overflow-hidden"
                style={{
                  background: "linear-gradient(145deg, #0a1628 0%, #060e1a 100%)",
                  border: "1px solid rgba(0,200,255,0.2)",
                  boxShadow: "0 0 60px rgba(0,150,255,0.15), 0 20px 60px rgba(0,0,0,0.6)",
                }}
              >
                {/* Top accent line */}
                <div
                  className="h-[2px] w-full"
                  style={{ background: "linear-gradient(90deg, transparent, #00c8ff, #3b82f6, transparent)" }}
                />

                <div className="px-8 py-8 flex flex-col items-center text-center space-y-6">
                  {/* Logo */}
                  <motion.img
                    src={promptlyLogo}
                    alt="Promptly.AI"
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.1, duration: 0.35, ease: "easeOut" }}
                    style={{
                      width: 88,
                      height: 88,
                      objectFit: "cover",
                      borderRadius: "50%",
                      display: "block",
                      boxShadow: "0 0 24px rgba(0,150,255,0.35)",
                    }}
                  />

                  {/* Text */}
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.15, duration: 0.3 }}
                    className="space-y-2"
                  >
                    <h2 className="text-xl font-bold text-white tracking-tight">
                      Sign in to Generate
                    </h2>
                    <p className="text-sm text-slate-400 leading-relaxed max-w-[240px]">
                      Create your account to unlock the full potential of Promptly.AI.
                    </p>
                  </motion.div>

                  {/* Google Sign-In Button */}
                  <motion.button
                    onClick={handleSignIn}
                    disabled={loading}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.22, duration: 0.3 }}
                    whileTap={{ scale: 0.97 }}
                    whileHover={{ backgroundColor: "rgba(255,255,255,0.14)" }}
                    className="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-xl font-semibold text-sm transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed text-white"
                    style={{
                      background: "rgba(255,255,255,0.09)",
                      border: "1px solid rgba(255,255,255,0.15)",
                      backdropFilter: "blur(10px)",
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                    </svg>
                    Continue with Google
                  </motion.button>

                  {/* Error */}
                  <AnimatePresence>
                    {error && (
                      <motion.p
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2 w-full text-center"
                      >
                        {error}
                      </motion.p>
                    )}
                  </AnimatePresence>

                  {/* Footer note */}
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    By signing in, you agree to our Terms of Service.
                    <br />Promptly AI Systems — Free to use.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </DialogContent>
      </Dialog>
    </>
  );
}
