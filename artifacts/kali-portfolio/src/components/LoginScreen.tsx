import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { format } from "date-fns";
import type { ConfirmationResult, RecaptchaVerifier } from "firebase/auth";
import {
  ShieldCheck,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  LogOut,
  ArrowRight,
  Lock,
  Loader2,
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
const OTP_EXPIRY_SEC = 300;
const MAX_OTP_REQUESTS = 5;
const OTP_RATE_WINDOW_MS = 10 * 60 * 1000;

export default function LoginScreen({ onLogin, isLockMode = false }: LoginScreenProps) {
  const [time, setTime] = useState(new Date());
  const currentWallpaper = useOSStore((s) => s.currentWallpaper);
  const bgImage = isLockMode ? currentWallpaper : wallpaperFallback;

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

  // Phone OTP local workflow state
  const [countryCode, setCountryCode] = useState("+91");
  const [nationalNumber, setNationalNumber] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localErrorCode, setLocalErrorCode] = useState<string | null>(null);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpExpirySec, setOtpExpirySec] = useState(0);
  const [justCompleted, setJustCompleted] = useState(false);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const otpSentTimestampsRef = useRef<number[]>([]);

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Resend cooldown & OTP expiry countdown
  useEffect(() => {
    if (resendCooldown <= 0 && otpExpirySec <= 0) return;
    const t = setInterval(() => {
      setResendCooldown((c) => (c > 0 ? c - 1 : 0));
      setOtpExpirySec((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [resendCooldown, otpExpirySec]);

  // Clean up reCAPTCHA verifier on unmount
  useEffect(() => {
    return () => {
      try {
        recaptchaRef.current?.clear();
      } catch {}
      recaptchaRef.current = null;
    };
  }, []);

  // Auto-advance Step 3 -> Desktop after brief profile confirmation
  useEffect(() => {
    if (isLockMode) return undefined;
    if (user && user.phoneNumber && authState === "authenticated") {
      setJustCompleted(true);
      const timer = setTimeout(() => {
        onLogin();
      }, 900);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isLockMode, user, authState, onLogin]);

  const activeStep: 1 | 2 | 3 =
    justCompleted || (user && user.phoneNumber && authState === "authenticated")
      ? 3
      : user && !user.phoneNumber
        ? 2
        : 1;

  const displayError = localError || storeError?.message || null;
  const displayErrorCode = localErrorCode || storeError?.code || null;

  const clearAllErrors = () => {
    setLocalError(null);
    setLocalErrorCode(null);
    clearError();
  };

  const resetRecaptcha = () => {
    try {
      recaptchaRef.current?.clear();
    } catch {}
    recaptchaRef.current = null;
  };

  const handleSendOtp = async () => {
    clearAllErrors();

    const e164 = formatE164Phone(countryCode, nationalNumber);
    if (!e164) {
      setLocalError("Enter a valid mobile number (7–15 digits, without spaces or symbols).");
      setLocalErrorCode("auth/invalid-phone-number");
      return;
    }

    const now = Date.now();
    otpSentTimestampsRef.current = otpSentTimestampsRef.current.filter(
      (ts) => now - ts < OTP_RATE_WINDOW_MS
    );
    if (otpSentTimestampsRef.current.length >= MAX_OTP_REQUESTS) {
      setLocalError("Too many OTP requests sent. Please wait a few minutes before trying again.");
      setLocalErrorCode("auth/too-many-requests");
      return;
    }

    setIsSendingOtp(true);
    try {
      resetRecaptcha();
      const verifier = ChessAuthService.createRecaptchaVerifier("monix-phone-recaptcha");
      recaptchaRef.current = verifier;
      const conf = await ChessAuthService.sendPhoneVerificationOtp(e164, verifier);
      otpSentTimestampsRef.current.push(now);
      setConfirmationResult(conf);
      setResendCooldown(RESEND_COOLDOWN_SEC);
      setOtpExpirySec(OTP_EXPIRY_SEC);
    } catch (err: any) {
      resetRecaptcha();
      setLocalError(err?.message || "Failed to send verification OTP.");
      setLocalErrorCode(err?.code || "auth/phone-error");
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    clearAllErrors();
    if (!confirmationResult) {
      setLocalError("Request an OTP first before verifying.");
      return;
    }
    const cleanOtp = otpCode.replace(/\D/g, "");
    if (cleanOtp.length < 6) {
      setLocalError("Enter the 6-digit OTP sent to your mobile number.");
      return;
    }

    setIsVerifyingOtp(true);
    try {
      await completePhoneVerification(confirmationResult, cleanOtp);
    } catch (err: any) {
      setLocalError(err?.message || "Invalid or expired OTP code.");
      setLocalErrorCode(err?.code || "auth/invalid-verification-code");
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleChangeNumber = () => {
    clearAllErrors();
    setConfirmationResult(null);
    setOtpCode("");
    setOtpExpirySec(0);
    resetRecaptcha();
  };

  const formatMmSs = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <motion.div
      className="fixed inset-0 select-none font-sans overflow-y-auto"
      style={{ background: "#000000", zIndex: isLockMode ? 99999 : 40 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
    >
      {/* Blurred wallpaper backdrop */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          backgroundImage: `url(${bgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          filter: "blur(18px) brightness(0.3)",
          transform: "scale(1.06)",
        }}
      />
      <div style={{ position: "fixed", inset: 0, background: "rgba(5, 8, 16, 0.68)" }} />

      {/* Main Centered Auth Container */}
      <div className="relative z-10 min-h-full flex flex-col items-center justify-center px-4 py-8">
        {/* Live OS Clock */}
        <div className="text-center mb-6">
          <div
            className="text-5xl sm:text-6xl font-extralight tracking-tight text-white/95 leading-none"
            style={{ fontFamily: "'Ubuntu', sans-serif" }}
          >
            {format(time, "HH:mm")}
          </div>
          <div className="text-xs sm:text-sm text-white/60 mt-1.5 tracking-wider">
            {format(time, "EEEE, MMMM d")}
          </div>
        </div>

        {/* Auth Card */}
        <div className="w-full max-w-md rounded-2xl border border-cyan-500/25 bg-[#0b111b]/90 backdrop-blur-xl shadow-2xl shadow-black/80 p-5 sm:p-6 space-y-5">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/25 to-blue-600/25 border border-cyan-400/40 flex items-center justify-center text-cyan-400">
                {isLockMode ? <Lock className="w-4 h-4" /> : <ShieldCheck className="w-5 h-5" />}
              </div>
              <div>
                <div className="text-sm font-extrabold tracking-wide text-white">
                  {isLockMode ? "MONIX WORKSTATION LOCKED" : "MONIX WEBOS SECURITY"}
                </div>
                <div className="text-[11px] text-slate-400">
                  {isLockMode
                    ? "Verified Google + Mobile Session"
                    : "Centralized Google + Mobile OTP Identity"}
                </div>
              </div>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
              v2.0
            </span>
          </div>

          {/* 3-Step Progress Indicator (Login Flow) */}
          {!isLockMode && (
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { step: 1, label: "1. Google Auth" },
                { step: 2, label: "2. Mobile OTP" },
                { step: 3, label: "3. Verified" },
              ].map((s) => {
                const done = activeStep > s.step;
                const current = activeStep === s.step;
                return (
                  <div
                    key={s.step}
                    className="px-2 py-1.5 rounded-lg border text-[10px] sm:text-[11px] font-semibold transition-all"
                    style={{
                      background: done
                        ? "rgba(16, 185, 129, 0.14)"
                        : current
                          ? "rgba(6, 182, 212, 0.16)"
                          : "rgba(255, 255, 255, 0.03)",
                      borderColor: done
                        ? "rgba(16, 185, 129, 0.45)"
                        : current
                          ? "rgba(6, 182, 212, 0.5)"
                          : "rgba(255, 255, 255, 0.08)",
                      color: done ? "#34d399" : current ? "#67e8f9" : "#64748b",
                    }}
                  >
                    {s.label}
                  </div>
                );
              })}
            </div>
          )}

          {/* Lock Mode UI */}
          {isLockMode && user && user.phoneNumber ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3.5 rounded-xl bg-white/5 border border-white/10">
                <img
                  src={user.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.uid}`}
                  alt={user.displayName || "User"}
                  className="w-12 h-12 rounded-full border-2 border-cyan-400/60 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white truncate">
                    {user.displayName || "MONIX Operative"}
                  </div>
                  <div className="text-xs text-slate-400 truncate">{user.email}</div>
                  <div className="text-[11px] text-emerald-400 font-mono mt-0.5">
                    {user.phoneNumber} • Verified
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onLogin}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ArrowRight className="w-4 h-4" />
                  Unlock Workstation
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="py-2.5 px-3 rounded-xl border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : !initialized ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
              <span className="text-xs">Restoring Firebase authentication session…</span>
            </div>
          ) : activeStep === 1 ? (
            /* STEP 1: Google Sign-In */
            <div className="space-y-4">
              <div className="text-xs text-slate-300 leading-relaxed">
                Sign in with your verified Google account to begin. After Google authentication,
                mandatory mobile OTP verification will link to your same Firebase UID.
              </div>

              {!isConfigured && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs">
                  Firebase Web SDK keys are missing in `.env` (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`).
                </div>
              )}

              {displayError && (
                <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{displayErrorCode || "Authentication Error"}</span>
                  </div>
                  <p className="leading-relaxed opacity-90">{displayError}</p>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  clearAllErrors();
                  void signIn();
                }}
                disabled={authState === "authenticating" || !isConfigured}
                className="w-full py-3 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-sm flex items-center justify-center gap-3 shadow-lg transition-all disabled:opacity-50 cursor-pointer"
              >
                {authState === "authenticating" ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-slate-700" />
                    <span>Connecting to Google…</span>
                  </>
                ) : (
                  <>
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
                    <span>Continue with Google</span>
                  </>
                )}
              </button>
            </div>
          ) : activeStep === 2 && user ? (
            /* STEP 2: Mandatory Mobile OTP Verification & Linking */
            <div className="space-y-4">
              {/* Authenticated Google Profile Banner */}
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={user.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.uid}`}
                    alt={user.displayName || "Google User"}
                    className="w-9 h-9 rounded-full border border-cyan-400/50 object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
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
                  className="text-[11px] text-slate-300 hover:text-white px-2 py-1 rounded-lg bg-white/5 border border-white/10 shrink-0"
                >
                  Switch
                </button>
              </div>

              {displayError && (
                <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{displayErrorCode || "Verification Error"}</span>
                  </div>
                  <p className="leading-relaxed opacity-90">{displayError}</p>
                  {displayErrorCode === "auth/requires-recent-login" && (
                    <button
                      type="button"
                      onClick={() => void reauthenticateGoogle().catch(() => {})}
                      className="mt-1 px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold text-[11px]"
                    >
                      Re-authenticate Google Account
                    </button>
                  )}
                </div>
              )}

              {!confirmationResult ? (
                <div className="space-y-3">
                  <div className="text-xs text-slate-300 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>Enter your mobile number to receive a Firebase SMS OTP:</span>
                  </div>

                  <div className="flex gap-2">
                    <select
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      aria-label="Country dial code"
                      className="px-2.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-xs text-white font-mono outline-none focus:border-cyan-400"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={`${c.code}_${c.dial}`} value={c.dial} className="bg-[#0b111b]">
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
                      placeholder="9876543210"
                      maxLength={15}
                      className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white font-mono outline-none focus:border-cyan-400"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSendOtp()}
                    disabled={isSendingOtp}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isSendingOtp ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Sending OTP…</span>
                      </>
                    ) : (
                      <span>Send Verification OTP</span>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      OTP sent to{" "}
                      <strong className="text-cyan-300 font-mono">
                        {countryCode} {nationalNumber}
                      </strong>
                    </span>
                    {otpExpirySec > 0 && (
                      <span className="text-[11px] font-mono text-amber-300">
                        Expires {formatMmSs(otpExpirySec)}
                      </span>
                    )}
                  </div>

                  <input
                    type="text"
                    inputMode="numeric"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleVerifyOtp();
                    }}
                    placeholder="Enter 6-digit OTP"
                    maxLength={6}
                    className="w-full px-4 py-3 rounded-xl bg-black/50 border border-cyan-500/40 text-center text-lg tracking-[0.4em] font-mono text-white outline-none focus:border-cyan-400"
                  />

                  <button
                    type="button"
                    onClick={() => void handleVerifyOtp()}
                    disabled={isVerifyingOtp || otpCode.length < 6}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isVerifyingOtp ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying & Linking…</span>
                      </>
                    ) : (
                      <span>Verify OTP & Enter Desktop</span>
                    )}
                  </button>

                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <button
                      type="button"
                      onClick={handleChangeNumber}
                      className="text-slate-400 hover:text-white underline"
                    >
                      Change Number
                    </button>
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || isSendingOtp}
                      onClick={() => void handleSendOtp()}
                      className="text-cyan-400 hover:text-cyan-300 disabled:text-slate-500 font-semibold"
                    >
                      {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend OTP"}
                    </button>
                  </div>
                </div>
              )}

              {/* Firebase invisible reCAPTCHA mount node */}
              <div id="monix-phone-recaptcha" />
            </div>
          ) : (
            /* STEP 3: Authentication Complete */
            user && (
              <div className="space-y-4 text-center py-2">
                <div className="w-12 h-12 rounded-2xl mx-auto bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Authentication Complete</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Google & Mobile linked to unified Firebase UID
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-xl bg-white/5 border border-white/10 text-left">
                  <img
                    src={user.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.uid}`}
                    alt={user.displayName || "User"}
                    className="w-11 h-11 rounded-full border border-emerald-400/60 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">{user.displayName}</div>
                    <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
                    <div className="text-[11px] text-emerald-400 font-mono truncate">
                      {user.phoneNumber}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLogin}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 text-white text-xs font-bold"
                >
                  Enter MONIX WEBOS Desktop
                </button>
              </div>
            )
          )}
        </div>
      </div>
    </motion.div>
  );
}
