import React, { useState, useEffect } from "react";
import { Swords, Clock, Check, X, AlertCircle } from "lucide-react";
import type { ChessChallenge } from "@/lib/chess/types";
import { getTimeControlMeta, useChessTheme } from "./chessTheme";

interface IncomingInvitationCardProps {
  challenge: ChessChallenge;
  onAccept: (challengeId: string) => Promise<void>;
  onDecline: (challengeId: string) => Promise<void>;
  isProcessing?: boolean;
  error?: string | null;
}

export default function IncomingInvitationCard({
  challenge,
  onAccept,
  onDecline,
  isProcessing,
  error,
}: IncomingInvitationCardProps) {
  const { palette } = useChessTheme();
  const [secondsRemaining, setSecondsRemaining] = useState(() =>
    Math.max(0, Math.floor((challenge.expiresAt - Date.now()) / 1000))
  );

  useEffect(() => {
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((challenge.expiresAt - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      if (remaining === 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [challenge.expiresAt]);

  const tcMeta = getTimeControlMeta(challenge.timeControl);

  return (
    <div
      className="fixed top-6 right-6 z-[60] w-80 md:w-96 rounded-2xl p-4 shadow-2xl border-2 animate-in slide-in-from-top-4 duration-300"
      style={{
        background: palette.surface,
        borderColor: palette.accent,
        color: palette.textPrimary,
      }}
    >
      <div
        className="flex items-center justify-between border-b pb-3 mb-3"
        style={{ borderColor: palette.surfaceBorder }}
      >
        <div className="flex items-center gap-2">
          <div
            className="p-1.5 rounded-lg"
            style={{ background: palette.accentBg, color: palette.accentText }}
          >
            <Swords className="w-4 h-4" />
          </div>
          <span className="text-xs font-bold tracking-wider uppercase" style={{ color: palette.accentText }}>
            {challenge.isRematch ? "Rematch Challenge" : "Match Challenge"}
          </span>
        </div>
        <div
          className="flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border"
          style={{
            background: palette.warningBg,
            color: palette.warning,
            borderColor: `${palette.warning}40`,
          }}
        >
          <Clock className="w-3 h-3" />
          <span>{secondsRemaining}s</span>
        </div>
      </div>

      <div
        className="flex items-center gap-3 p-3 rounded-xl border mb-3"
        style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
      >
        <div className="relative">
          <img
            src={challenge.challengerAvatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${challenge.challengerId}`}
            alt={challenge.challengerName}
            className="w-12 h-12 rounded-full border-2 object-cover"
            style={{ borderColor: palette.accent }}
          />
          <span
            className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2"
            style={{ borderColor: palette.surfaceAlt }}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold truncate" style={{ color: palette.textPrimary }}>
            {challenge.challengerName}
          </div>
          <div className="text-xs mt-0.5" style={{ color: palette.textMuted }}>
            {challenge.isRematch ? "Requested a rematch against you" : "Challenged you to a live game"}
          </div>
          <div
            className="inline-flex items-center gap-1.5 mt-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold"
            style={{
              background: palette.accentBg,
              color: palette.accentText,
              borderColor: palette.accentBorder,
            }}
          >
            <Clock className="w-3 h-3" />
            <span>
              {tcMeta.label} • {tcMeta.category}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div
          className="p-2.5 mb-3 rounded-lg border text-xs flex items-center gap-1.5"
          style={{ background: palette.dangerBg, borderColor: `${palette.danger}40`, color: palette.danger }}
        >
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          onClick={() => onDecline(challenge.id)}
          disabled={isProcessing}
          className="py-2.5 px-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
          style={{
            background: palette.dangerBg,
            color: palette.danger,
            borderColor: `${palette.danger}40`,
          }}
        >
          <X className="w-3.5 h-3.5" />
          Decline
        </button>

        <button
          onClick={() => onAccept(challenge.id)}
          disabled={isProcessing || secondsRemaining === 0}
          className="py-2.5 px-3 rounded-xl text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
          style={{ background: palette.accent }}
        >
          {isProcessing ? (
            <span className="animate-pulse">Joining...</span>
          ) : (
            <>
              <Check className="w-4 h-4 stroke-[2.5]" />
              Accept
            </>
          )}
        </button>
      </div>
    </div>
  );
}
