import { useState, useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { format } from "date-fns";
import { CheckCircle2, AlertCircle, Lock, LogOut, Loader2, ArrowRight } from "lucide-react";
import { useOSStore } from "@/lib/store";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import wallpaperFallback from "@assets/kali-ferrofluid_1775178957082.jpg";

interface LoginScreenProps {
  onLogin: () => void;
  isLockMode?: boolean;
}

export default function LoginScreen({ onLogin, isLockMode = false }: LoginScreenProps) {
  const [time, setTime] = useState(new Date());
  const currentWallpaper = useOSStore((s) => s.currentWallpaper);
  const bgImage = isLockMode ? currentWallpaper : wallpaperFallback;
  const prefersReducedMotion = useReducedMotion();

  const { user, authState, error: storeError, isConfigured, initialized, signIn, signOut, clearError } =
    useChessAuth();

  const [justVerified, setJustVerified] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (isLockMode) return undefined;
    if (user && authState === "authenticated") {
      setJustVerified(true);
      const timer = setTimeout(() => {
        onLogin();
      }, prefersReducedMotion ? 180 : 650);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isLockMode, user, authState, onLogin, prefersReducedMotion]);

  const stage: "google" | "verified" =
    justVerified || (user && authState === "authenticated") ? "verified" : "google";

  const isAuthenticating = authState === "authenticating" || !initialized;

  const handleGoogleLogin = async () => {
    clearError();
    await signIn();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={
        prefersReducedMotion
          ? { opacity: 0 }
          : { opacity: 0, scale: 1.025, filter: "blur(10px)" }
      }
      transition={{ duration: prefersReducedMotion ? 0.15 : 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 flex flex-col items-center justify-between select-none overflow-hidden font-sans px-4 py-6 sm:py-10"
      style={{ background: "#000000", zIndex: isLockMode ? 99999 : 40 }}
    >
      {/* Background Wallpaper */}
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: `url(${bgImage})`,
          filter: "brightness(0.42) contrast(1.12)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 45%, rgba(0,229,255,0.08) 0%, rgba(5,9,17,0.72) 55%, rgba(0,0,0,0.92) 100%)",
        }}
      />

      {/* Top Clock & Date */}
      <motion.div
        initial={{ y: prefersReducedMotion ? 0 : -10, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.08 }}
        className="relative z-10 text-center pt-2"
      >
        <div
          className="text-4xl sm:text-6xl font-extralight text-white tracking-tight"
          style={{ textShadow: "0 2px 24px rgba(0,0,0,0.65)" }}
        >
          {format(time, "HH:mm")}
        </div>
        <div className="text-xs sm:text-sm text-white/60 mt-1 font-normal tracking-wide">
          {format(time, "EEEE, MMMM d")}
        </div>
      </motion.div>

      {/* Center Minimal Glass Card */}
      <motion.div
        initial={prefersReducedMotion ? { opacity: 0 } : { scale: 0.96, opacity: 0, y: 8 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[380px] rounded-2xl border border-white/12 bg-[#0b111e]/78 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.75)] p-6 sm:p-7"
      >
        {/* Subtle Cyan Top Accent Line */}
        <div className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent" />

        {/* MONIX Branding */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/12 border border-cyan-400/25 flex items-center justify-center mb-3 shadow-[0_0_24px_rgba(0,229,255,0.16)]">
            <svg viewBox="0 0 100 100" className="w-7 h-7" fill="none">
              <defs>
                <linearGradient id="monixLoginGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#00e5ff" />
                  <stop offset="100%" stopColor="#3b82f6" />
                </linearGradient>
              </defs>
              <path
                d="M15 80 V20 L50 55 L85 20 V80"
                stroke="url(#monixLoginGrad)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h1 className="text-lg font-semibold tracking-tight text-white">MONIX OS</h1>
          <p className="text-xs text-white/55 mt-1">
            {isLockMode
              ? "Session locked"
              : "Sign in with your Google account to unlock MONIX OS"}
          </p>
        </div>

        {/* Inline Error Message (clean, short) */}
        <AnimatePresence mode="wait">
          {storeError?.message && (
            <motion.div
              key={storeError.message}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="mb-4 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-200"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{storeError.message}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Lock Mode (Already Authenticated) */}
        {isLockMode && user ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || "User"}
                  className="w-10 h-10 rounded-full object-cover border border-cyan-400/30"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-cyan-500/20 flex items-center justify-center text-cyan-300 font-semibold text-sm">
                  {(user.displayName || user.email || "M")[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white truncate">
                  {user.displayName || "MONIX User"}
                </p>
                <p className="text-xs text-white/55 truncate">{user.email}</p>
              </div>
            </div>

            <button
              onClick={onLogin}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_8px_24px_rgba(6,182,212,0.25)]"
            >
              <Lock className="w-4 h-4" />
              <span>Unlock Desktop</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => void signOut()}
              className="w-full h-9 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-white/70 hover:text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {stage === "google" && (
              <motion.div
                key="stage-google"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="space-y-3"
              >
                <button
                  type="button"
                  disabled={!isConfigured || isAuthenticating}
                  onClick={() => void handleGoogleLogin()}
                  className="w-full h-11 rounded-xl bg-white hover:bg-white/95 active:scale-[0.99] text-[#0b111e] font-semibold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_6px_20px_rgba(255,255,255,0.12)]"
                >
                  {isAuthenticating ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#0b111e]" />
                  ) : (
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                  )}
                  <span>
                    {isAuthenticating ? "Connecting..." : "Continue with Google"}
                  </span>
                </button>
              </motion.div>
            )}

            {stage === "verified" && (
              <motion.div
                key="stage-verified"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.25 }}
                className="py-4 flex flex-col items-center text-center gap-3"
              >
                <div className="relative">
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || "User"}
                      className="w-12 h-12 rounded-full object-cover border border-emerald-400/50"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                    </div>
                  )}
                  <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#0b111e] flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  </div>
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {user?.displayName || "Welcome back"}
                  </p>
                  <p className="text-xs text-emerald-300/85 mt-0.5">
                    Launching MONIX OS...
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </motion.div>

      {/* Bottom Status */}
      <div className="relative z-10 text-[11px] text-white/35 tracking-wide">
        MONIX WebOS
      </div>
    </motion.div>
  );
}
