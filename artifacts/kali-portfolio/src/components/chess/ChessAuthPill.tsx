import React, { useState } from "react";
import { User, AlertTriangle, RefreshCw, ChevronDown, Info } from "lucide-react";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import { getFirebaseConfigDiagnostics } from "@/lib/chess/firebase";
import { useChessTheme } from "./chessTheme";

interface ChessAuthPillProps {
  onOpenProfile: () => void;
  variant?: "header" | "card";
}

export default function ChessAuthPill({ onOpenProfile }: ChessAuthPillProps) {
  const { palette } = useChessTheme();
  const { profile, authState, error, signIn, clearError, isConfigured } = useChessAuth();
  const [hovered, setHovered] = useState(false);
  const [showDiag, setShowDiag] = useState(false);

  const diag = getFirebaseConfigDiagnostics();

  const getActionableGuidance = (errCode?: string, errMsg?: string): string => {
    if (!diag.isConfigured) {
      return `Missing Firebase config (${diag.missingKeys.join(", ")}) for project "${diag.projectId}".`;
    }
    const combined = `${errCode || ""} ${errMsg || ""}`.toLowerCase();
    if (combined.includes("unauthorized-domain") || combined.includes("app-not-authorized")) {
      return `Domain "${diag.currentHost || "localhost"}" is not authorized. Add it in Firebase Console → Authentication → Settings → Authorized domains (project: ${diag.projectId}).`;
    }
    if (combined.includes("operation-not-allowed")) {
      return `Google Sign-In provider is disabled in Firebase project "${diag.projectId}". Open Firebase Console → Authentication → Sign-in method → enable Google, then click Retry.`;
    }
    return errMsg || "Google Sign-In failed. Please try again.";
  };

  const getShortErrorLabel = (errCode?: string): string => {
    if (!errCode) return "Auth error";
    const c = errCode.toLowerCase();
    if (c.includes("operation-not-allowed")) return "Google Sign-In disabled";
    if (c.includes("unauthorized-domain")) return "Domain unauthorized";
    if (c.includes("popup-blocked")) return "Popup blocked";
    if (c.includes("network-request-failed")) return "Network error";
    return errCode.replace(/^auth\//, "");
  };

  if (authState === "authenticating") {
    return (
      <div
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium animate-pulse"
        style={{
          borderColor: palette.accentBorder,
          background: palette.accentBg,
          color: palette.accentText,
        }}
      >
        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
        <span className="hidden sm:inline">Signing in...</span>
      </div>
    );
  }

  if (authState === "error" && error) {
    const guidance = getActionableGuidance(error.code, error.message);
    const shortLabel = getShortErrorLabel(error.code);
    return (
      <div className="relative flex items-center gap-1.5">
        <button
          onClick={signIn}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all"
          style={{
            borderColor: `${palette.danger}50`,
            background: palette.dangerBg,
            color: palette.danger,
          }}
          title={guidance}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate max-w-[170px]">{shortLabel}</span>
          <span className="underline ml-0.5">Retry</span>
        </button>
        <button
          onClick={() => setShowDiag((v) => !v)}
          className="p-1.5 rounded-lg border text-xs hover:opacity-80"
          style={{ borderColor: palette.surfaceBorder, color: palette.textMuted }}
          title="View Firebase Auth diagnostics"
        >
          <Info className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => {
            setShowDiag(false);
            clearError();
          }}
          className="text-xs px-1.5 py-1 rounded-md hover:opacity-75"
          style={{ color: palette.textMuted }}
          title="Dismiss error"
        >
          ✕
        </button>

        {showDiag && (
          <div
            className="absolute right-0 top-full mt-2 w-80 p-3 rounded-xl border shadow-xl z-50 text-xs space-y-1.5"
            style={{ background: palette.surface, borderColor: palette.surfaceBorder, color: palette.textPrimary }}
          >
            <div className="font-bold" style={{ color: palette.danger }}>
              Firebase Auth Diagnostics ({error.code || "auth-error"})
            </div>
            <p className="leading-relaxed" style={{ color: palette.textSecondary }}>
              {guidance}
            </p>
            <div className="text-[11px] pt-1 border-t" style={{ borderColor: palette.surfaceBorder, color: palette.textMuted }}>
              Project: <span className="font-mono">{diag.projectId}</span> • Host:{" "}
              <span className="font-mono">{diag.currentHost || "unknown"}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (authState === "authenticated" && profile) {
    const avatarUrl = profile.customAvatarUrl || profile.photoURL;
    const ratingDisplay = profile.ratings?.rapid ?? profile.ratings?.blitz ?? profile.rating ?? 1200;
    const epaDisplay = profile.epa ?? 0;

    return (
      <button
        onClick={onOpenProfile}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="group flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition-all text-left shadow-xs"
        style={{
          borderColor: hovered ? palette.accent : palette.surfaceBorder,
          background: palette.surface,
          color: palette.textPrimary,
        }}
        title="View & edit chess profile"
      >
        <div
          className="w-6 h-6 rounded-full overflow-hidden flex items-center justify-center border shrink-0"
          style={{
            borderColor: palette.accentBorder,
            background: palette.surfaceAlt,
          }}
        >
          {avatarUrl ? (
            <img src={avatarUrl} alt={profile.displayName} className="w-full h-full object-cover" />
          ) : (
            <User className="w-3.5 h-3.5" style={{ color: palette.accent }} />
          )}
        </div>

        <div className="flex items-center gap-1.5 leading-none">
          {profile.title && (
            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 border border-amber-500/30">
              {profile.title}
            </span>
          )}
          <span className="font-semibold truncate max-w-[110px]">
            @{profile.username}
          </span>
        </div>

        <div
          className="hidden sm:flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md tabular-nums"
          style={{
            background: palette.accentBg,
            color: palette.accentText,
          }}
        >
          <span>{epaDisplay} EPA · {ratingDisplay} Elo</span>
        </div>

        <span className="w-2 h-2 rounded-full bg-emerald-500" />
        <ChevronDown className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 transition-opacity" />
      </button>
    );
  }

  return (
    <button
      onClick={signIn}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all duration-150 shadow-xs"
      style={{
        borderColor: hovered ? palette.accent : palette.surfaceBorder,
        background: palette.surface,
        color: palette.textPrimary,
      }}
      title={
        isConfigured
          ? "Sign in with Google"
          : `Firebase config missing (${diag.missingKeys.join(", ")})`
      }
    >
      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
        <path
          fill="#EA4335"
          d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z"
        />
        <path
          fill="#4285F4"
          d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z"
        />
        <path
          fill="#FBBC05"
          d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15s.7 5.3 1.9 7.7l3.7-2.9z"
        />
        <path
          fill="#34A853"
          d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16c1.8 3.7 5.6 7 10.1 7z"
        />
      </svg>
      <span>Sign in with Google</span>
    </button>
  );
}
