import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { format } from "date-fns";
import type { ConfirmationResult } from "firebase/auth";
import {
  CheckCircle2,
  AlertCircle,
  Lock,
  LogOut,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { useOSStore } from "@/lib/store";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import {
  ChessAuthService,
  COUNTRY_CODES,
  formatE164Phone,
} from "@/lib/chess/auth/chessAuthService";
import wallpaperFallback from "@assets/kali-ferrofluid_1775178957082.jpg";

interface LoginScreenProps {
  onLogin: () => void;
  isLockMode?: boolean;
}

const RESEND_COOLDOWN_SEC = 60;
const MAX_OTP_REQUESTS = 5;
const OTP_RATE_WINDOW_MS = 10 * 60 * 1000;

export default function LoginScreen({ onLogin, isLockMode = false }: LoginScreenProps) {
  const [time, setTime] = useState(new Date());
  const currentWallpaper = useOSStore((s) => s.currentWallpaper);
  const bgImage = isLockMode ? currentWallpaper : wallpaperFallback;
  const prefersReducedMotion = useReducedMotion();

  const {
    user,
    authState,
    error: storeError,
    isConfigured,
    initialized,
    signIn,
    reauthenticateGoogle,
    completePhoneVerification,
    signOut,
    clearError,
  } = useChessAuth();

  const [countryCode, setCountryCode] = useState("+91");
  const [nationalNumber, setNationalNumber] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [justVerified, setJustVerified] = useState(false);

  const otpSentTimestampsRef = useRef<number[]>([]);

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const t = setInterval(() => {
      setResendCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  useEffect(() => {
    return () => {
      ChessAuthService.clearRecaptchaVerifier();
    };
  }, []);

  // Subtle verified success animation before revealing desktop
  useEffect(() => {
    if (isLockMode) return undefined;
    if (user && user.phoneNumber && authState === "authenticated") {
      setJustVerified(true);
      const timer = setTimeout(() => {
        onLogin();
      }, prefersReducedMotion ? 200 : 750);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isLockMode, user, authState, onLogin, prefersReducedMotion]);

  const stage: "google" | "phone" | "verified" =
    justVerified || (user && user.phoneNumber && authState === "authenticated")
      ? "verified"
      : user && !user.phoneNumber
        ? "phone"
        : "google";

  const displayError = localError || storeError?.message || null;

  const clearAllErrors = () => {
    setLocalError(null);
    setNeedsReauth(false);
    clearError();
  };

  const handleSendOtp = async () => {
    if (isSendingOtp) return;
    clearAllErrors();

    const e164 = formatE164Phone(countryCode, nationalNumber);
    if (!e164) {
      setLocalError("Enter a valid mobile number.");
      return;
    }

    const now = Date.now();
    otpSentTimestampsRef.current = otpSentTimestampsRef.current.filter(
      (ts) => now - ts < OTP_RATE_WINDOW_MS
    );
    if (otpSentTimestampsRef.current.length >= MAX_OTP_REQUESTS) {
      setLocalError("Too many attempts. Please wait a few minutes.");
      return;
    }

    setIsSendingOtp(true);
    try {
      const verifier = ChessAuthService.createRecaptchaVerifier("monix-phone-recaptcha");
      const conf = await ChessAuthService.sendPhoneVerificationOtp(e164, verifier);
      otpSentTimestampsRef.current.push(now);
      setConfirmationResult(conf);
      setResendCooldown(RESEND_COOLDOWN_SEC);
    } catch (err: any) {
      if (err?.code === "auth/requires-recent-login") {
        setNeedsReauth(true);
      }
      setLocalError(err?.message || "Could not send verification code.");
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (isVerifyingOtp) return;
    clearAllErrors();

    if (!confirmationResult) {
      setLocalError("Request an OTP first.");
      return;
    }
    const cleanOtp = otpCode.replace(/\D/g, "");
    if (cleanOtp.length < 6) {
      setLocalError("Enter the 6-digit OTP.");
      return;
    }

    setIsVerifyingOtp(true);
    try {
      await completePhoneVerification(confirmationResult, cleanOtp);
    } catch (err: any) {
      if (err?.code === "auth/requires-recent-login") {
        setNeedsReauth(true);
      }
      setLocalError(err?.message || "Invalid or expired OTP.");
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleChangeNumber = () => {
    clearAllErrors();
    setConfirmationResult(null);
    setOtpCode("");
    ChessAuthService.clearRecaptchaVerifier();
  };

  const transition = prefersReducedMotion
    ? { duration: 0.1 }
    : { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <motion.div
      className="fixed inset-0 select-none font-sans overflow-y-auto"
      style={{ background: "#000000", zIndex: isLockMode ? 99999 : 40 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={
        prefersReducedMotion
          ? { opacity: 0 }
          : { opacity: 0, scale: 1.03, filter: "blur(8px)" }
      }
      transition={transition}
    >
      {/* Ambient MONIX wallpaper backdrop */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          backgroundImage: `url(${bgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          filter: "blur(20px) brightness(0.28)",
          transform: "scale(1.06)",
        }}
      />
      <div
        style={{
          position: "fixed",
          inset: 0,
          background:
            "radial-gradient(circle at 50% 35%, rgba(6,182,212,0.08), rgba(3,6,14,0.82) 70%)",
        }}
      />

      <div className="relative z-10 min-h-full flex flex-col items-center justify-center px-4 py-8">
        {/* Restrained OS Clock */}
        <div className="text-center mb-7">
          <div
            className="text-5xl sm:text-6xl font-extralight tracking-tight text-white/95 leading-none"
            style={{ fontFamily: "'Ubuntu', sans-serif" }}
          >
            {format(time, "HH:mm")}
          </div>
          <div className="text-xs text-slate-400 mt-1.5 tracking-wide">
            {format(time, "EEEE, MMMM d")}
          </div>
        </div>

        {/* Compact Glassmorphic Auth Card */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={transition}
          className="w-full max-w-sm rounded-2xl border border-white/12 bg-[#0b121e]/80 backdrop-blur-2xl shadow-2xl shadow-black/80 p-6 space-y-5"
        >
          {/* Minimal MONIX Branding */}
          <div className="text-center space-y-1">
            <div className="text-lg font-extrabold tracking-[0.22em] text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-blue-400">
              MONIX
            </div>
            <p className="text-xs text-slate-400">
              {isLockMode
                ? "Workstation locked"
                : stage === "google"
                  ? "Sign in to continue"
                  : stage === "phone"
                    ? "Verify your mobile number"
                    : "Verified"}
            </p>
          </div>

          <AnimatePresence mode="wait">
            {/* Lock Screen Mode */}
            {isLockMode && user && user.phoneNumber ? (
              <motion.div
                key="lock"
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                <div className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.04] border border-white/10">
                  <img
                    src={user.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.uid}`}
                    alt={user.displayName || "User"}
                    className="w-10 h-10 rounded-full object-cover border border-cyan-400/50"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white truncate">
                      {user.displayName || "MONIX User"}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
                  </div>
                  <Lock className="w-4 h-4 text-cyan-400 shrink-0" />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onLogin}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-95 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Unlock</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </motion.div>
            ) : !initialized ? (
              <motion.div
                key="init"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="py-6 flex justify-center"
              >
                <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
              </motion.div>
            ) : stage === "google" ? (
              /* Stage 1: Google Sign-In */
              <motion.div
                key="google"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="space-y-3.5"
              >
                {displayError && (
                  <div className="flex items-start gap-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{displayError}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    clearAllErrors();
                    void signIn();
                  }}
                  disabled={authState === "authenticating" || !isConfigured}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2.5 shadow-md transition-all disabled:opacity-50 cursor-pointer"
                >
                  {authState === "authenticating" ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                      <span>Signing in…</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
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
                      <span>Continue with Google</span>
                    </>
                  )}
                </button>
              </motion.div>
            ) : stage === "phone" && user ? (
              /* Stage 2: Mandatory Mobile OTP Verification */
              <motion.div
                key="phone"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                {/* Selected Google Account */}
                <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={user.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.uid}`}
                      alt={user.displayName || "User"}
                      className="w-8 h-8 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {user.displayName || "Google Account"}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearAllErrors();
                      handleChangeNumber();
                      void signOut();
                    }}
                    className="text-[11px] text-slate-400 hover:text-white px-2 py-1 rounded-lg hover:bg-white/5 shrink-0 cursor-pointer"
                  >
                    Switch
                  </button>
                </div>

                {displayError && (
                  <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-xs space-y-1.5">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{displayError}</span>
                    </div>
                    {needsReauth && (
                      <button
                        type="button"
                        onClick={() => {
                          clearAllErrors();
                          void reauthenticateGoogle().catch(() => {});
                        }}
                        className="text-[11px] text-cyan-300 hover:underline font-medium"
                      >
                        Re-authenticate Google
                      </button>
                    )}
                  </div>
                )}

                {!confirmationResult ? (
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        aria-label="Country dial code"
                        className="px-2.5 py-2.5 rounded-xl bg-black/40 border border-white/12 text-xs text-white font-mono outline-none focus:border-cyan-400/70"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={`${c.code}_${c.dial}`} value={c.dial} className="bg-[#0b121e]">
                            {c.code} {c.dial}
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        value={nationalNumber}
                        onChange={(e) => setNationalNumber(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleSendOtp();
                        }}
                        placeholder="Mobile number"
                        maxLength={15}
                        className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-black/40 border border-white/12 text-sm text-white font-mono outline-none focus:border-cyan-400/70"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSendOtp()}
                      disabled={isSendingOtp}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-95 text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isSendingOtp ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Sending OTP…</span>
                        </>
                      ) : (
                        <span>Send OTP</span>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleVerifyOtp();
                      }}
                      placeholder="6-digit OTP"
                      maxLength={6}
                      className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-cyan-400/40 text-center text-base tracking-[0.35em] font-mono text-white outline-none focus:border-cyan-400"
                    />

                    <button
                      type="button"
                      onClick={() => void handleVerifyOtp()}
                      disabled={isVerifyingOtp || otpCode.length < 6}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-95 text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isVerifyingOtp ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Verifying…</span>
                        </>
                      ) : (
                        <span>Verify</span>
                      )}
                    </button>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                      <button
                        type="button"
                        onClick={handleChangeNumber}
                        className="hover:text-white cursor-pointer"
                      >
                        Change number
                      </button>
                      <button
                        type="button"
                        disabled={resendCooldown > 0 || isSendingOtp}
                        onClick={() => void handleSendOtp()}
                        className="text-cyan-400 hover:text-cyan-300 disabled:text-slate-500 cursor-pointer"
                      >
                        {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend OTP"}
                      </button>
                    </div>
                  </div>
                )}

                <div id="monix-phone-recaptcha" />
              </motion.div>
            ) : (
              /* Stage 3: Subtle Post-Login Success Transition */
              <motion.div
                key="verified"
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.25 }}
                className="py-4 flex flex-col items-center gap-2.5 text-center"
              >
                <div className="w-11 h-11 rounded-full bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="text-xs font-medium text-emerald-300">
                  Welcome, {user?.displayName || "Operative"}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </motion.div>
  );
}
