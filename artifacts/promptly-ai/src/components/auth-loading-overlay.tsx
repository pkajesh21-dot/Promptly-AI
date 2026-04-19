import { motion, AnimatePresence } from "framer-motion";
import promptlyLogo from "@assets/1776355107023_1776360976928.jpg";

interface AuthLoadingOverlayProps {
  visible: boolean;
}

export function AuthLoadingOverlay({ visible }: AuthLoadingOverlayProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="auth-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: "easeInOut" }}
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center"
          style={{
            background: "radial-gradient(ellipse at 50% 40%, #0b1729 0%, #060d1a 100%)",
          }}
        >
          {/* Ambient outer glow ring */}
          <motion.div
            animate={{
              scale: [1, 1.18, 1],
              opacity: [0.25, 0.55, 0.25],
            }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            style={{
              position: "absolute",
              width: 160,
              height: 160,
              borderRadius: "50%",
              background:
                "radial-gradient(circle, rgba(0,180,255,0.45) 0%, transparent 72%)",
              pointerEvents: "none",
            }}
          />

          {/* Mid ring border pulse */}
          <motion.div
            animate={{
              scale: [1, 1.08, 1],
              opacity: [0.6, 1, 0.6],
            }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            style={{
              position: "absolute",
              width: 108,
              height: 108,
              borderRadius: "50%",
              border: "1.5px solid rgba(0,200,255,0.4)",
              pointerEvents: "none",
            }}
          />

          {/* Logo */}
          <motion.img
            src={promptlyLogo}
            alt="Promptly.AI"
            style={{
              width: 88,
              height: 88,
              borderRadius: "50%",
              objectFit: "cover",
              border: "2px solid rgba(0,200,255,0.55)",
              position: "relative",
            }}
            animate={{
              boxShadow: [
                "0 0 20px rgba(0,140,255,0.35)",
                "0 0 48px rgba(0,200,255,0.65)",
                "0 0 20px rgba(0,140,255,0.35)",
              ],
            }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />

          {/* Text + dots */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18, duration: 0.4, ease: "easeOut" }}
            style={{ marginTop: 28, textAlign: "center" }}
          >
            <p
              style={{
                color: "white",
                fontWeight: 600,
                fontSize: 15,
                letterSpacing: "0.01em",
              }}
            >
              Signing you in
            </p>
            <div
              style={{
                display: "flex",
                gap: 6,
                justifyContent: "center",
                marginTop: 10,
              }}
            >
              {[0, 0.22, 0.44].map((delay, i) => (
                <motion.span
                  key={i}
                  animate={{ opacity: [0.25, 1, 0.25], scale: [0.8, 1, 0.8] }}
                  transition={{
                    duration: 1.1,
                    repeat: Infinity,
                    delay,
                    ease: "easeInOut",
                  }}
                  style={{
                    display: "block",
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: "rgba(0,200,255,0.85)",
                  }}
                />
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
