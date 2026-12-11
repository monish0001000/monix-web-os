import React, { useState, useEffect } from "react";
import { Clock, XCircle, AlertCircle, CheckCircle, Swords } from "lucide-react";
import type { ChessChallenge } from "@/lib/chess/types";
import { getTimeControlMeta, useChessTheme } from "./chessTheme";

interface OutgoingChallengeCardProps {
  challenge: ChessChallenge;
  onCancel: (challengeId: string) => Promise<void>;
  onDismiss: () => void;
  isCancelling?: boolean;
}

export default function OutgoingChallengeCard({
  challenge,
  onCancel,
  onDismiss,
  isCancelling,
}: OutgoingChallengeCardProps) {
  const { palette } = useChessTheme();
  const [secondsRemaining, setSecondsRemaining] = useState(() =>
    Math.max(0, Math.floor((challenge.expiresAt - Date.now()) / 1000))
  );

  useEffect(() => {
    if (challenge.status !== "PENDING") return;
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((challenge.expiresAt - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      if (remaining === 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [challenge.status, challenge.expiresAt]);

  const isPending = challenge.status === "PENDING";
  const isAccepted = challenge.status === "ACCEPTED";
  const isDeclined = challenge.status === "DECLINED";
  const isExpired = challenge.status === "EXPIRED" || (isPending && secondsRemaining === 0);
  const isCancelled = challenge.status === "CANCELLED";
  const tcMeta = getTimeControlMeta(challenge.timeControl);

  const getStatusBadge = () => {
    if (isAccepted) {
      return (
        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 border border-emerald-500/30 text-[10px] font-bold flex items-center gap-1">
          <CheckCircle className="w-3 h-3" /> ACCEPTED
        </span>
      );
    }
    if (isDeclined) {
      return (
        <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-600 border border-red-500/30 text-[10px] font-bold flex items-center gap-1">
          <XCircle className="w-3 h-3" /> DECLINED
        </span>
      );
    }
    if (isCancelled) {
      return (
        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 border border-amber-500/30 text-[10px] font-bold flex items-center gap-1">
          <AlertCircle className="w-3 h-3" /> CANCELLED
        </span>
      );
    }
    if (isExpired) {
      return (
        <span className="px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-500 border border-slate-400/30 text-[10px] font-bold flex items-center gap-1">
          <Clock className="w-3 h-3" /> EXPIRED
        </span>
      );
    }
    return (
      <span
        className="px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 border"
        style={{ background: palette.accentBg, color: palette.accentText, borderColor: palette.accentBorder }}
      >
        <span className="w-1.5 h-1.5 rounded-full animate-ping" style={{ background: palette.accent }} /> PENDING
      </span>
    );
  };

  return (
    <div
      className="fixed bottom-6 right-6 z-50 w-80 md:w-96 rounded-2xl p-4 shadow-2xl border animate-in slide-in-from-bottom-5 duration-300"
      style={{
        background: palette.surface,
        borderColor: palette.surfaceBorder,
        color: palette.textPrimary,
      }}
    >
      <div
        className="flex items-center justify-between border-b pb-3 mb-3"
        style={{ borderColor: palette.surfaceBorder }}
      >
        <div className="flex items-center gap-2">
          <Swords className="w-4 h-4" style={{ color: palette.accent }} />
          <span className="text-xs font-bold tracking-wider uppercase">
            Outgoing Challenge
          </span>
        </div>
        {getStatusBadge()}
      </div>

      <div
        className="flex items-center gap-3 mb-3 p-2.5 rounded-xl border"
        style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
      >
        <img
          src={challenge.recipientAvatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${challenge.recipientId}`}
          alt={challenge.recipientName}
          className="w-10 h-10 rounded-full border object-cover"
          style={{ borderColor: palette.surfaceBorder }}
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold truncate">{challenge.recipientName}</div>
          <div className="text-xs flex items-center gap-1.5 mt-0.5" style={{ color: palette.textMuted }}>
            <Clock className="w-3 h-3" style={{ color: palette.accent }} />
            <span>{tcMeta.label}</span>
            <span>•</span>
            <span>{tcMeta.category}</span>
          </div>
        </div>
      </div>

      <div className="text-xs mb-3">
        {isPending && (
          <div
            className="flex items-center justify-between px-3 py-2 rounded-lg border"
            style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textSecondary }}
          >
            <span>Waiting for opponent response</span>
            <span className="font-bold tabular-nums" style={{ color: palette.accentText }}>{secondsRemaining}s</span>
          </div>
        )}

        {isAccepted && (
          <div
            className="p-2.5 rounded-lg border text-center font-semibold"
            style={{ background: palette.accentBg, borderColor: palette.accentBorder, color: palette.accentText }}
          >
            Opponent accepted! Entering match...
          </div>
        )}

        {isDeclined && (
          <div
            className="p-2.5 rounded-lg border text-center"
            style={{ background: palette.dangerBg, borderColor: `${palette.danger}40`, color: palette.danger }}
          >
            Opponent declined: {challenge.declineReason || "Unavailable"}
          </div>
        )}

        {isExpired && (
          <div
            className="p-2.5 rounded-lg border text-center"
            style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
          >
            Invitation expired without response.
          </div>
        )}

        {isCancelled && (
          <div
            className="p-2.5 rounded-lg border text-center"
            style={{ background: palette.warningBg, borderColor: `${palette.warning}40`, color: palette.warning }}
          >
            Challenge cancelled.
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: palette.surfaceBorder }}>
        {isPending ? (
          <button
            onClick={() => onCancel(challenge.id)}
            disabled={isCancelling}
            className="w-full py-2 px-3 rounded-xl border text-xs font-bold transition-colors disabled:opacity-50"
            style={{ background: palette.dangerBg, color: palette.danger, borderColor: `${palette.danger}40` }}
          >
            {isCancelling ? "Cancelling..." : "Cancel Challenge"}
          </button>
        ) : (
          <button
            onClick={onDismiss}
            className="w-full py-2 px-3 rounded-xl border text-xs font-semibold transition-colors"
            style={{ background: palette.surfaceAlt, color: palette.textSecondary, borderColor: palette.surfaceBorder }}
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}
