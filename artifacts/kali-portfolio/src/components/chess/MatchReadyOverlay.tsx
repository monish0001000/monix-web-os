import React, { useState, useEffect } from "react";
import { CheckCircle2, Copy, Check, Sparkles } from "lucide-react";
import type { ChessMatch } from "@/lib/chess/types";
import { getTimeControlMeta, useChessTheme } from "./chessTheme";

interface MatchReadyOverlayProps {
  match: ChessMatch;
  myUserId: string;
  onConfirmReady: () => Promise<void>;
  onStartBoard: () => void;
}

export default function MatchReadyOverlay({
  match,
  myUserId,
  onConfirmReady,
  onStartBoard,
}: MatchReadyOverlayProps) {
  const { palette } = useChessTheme();
  const [copied, setCopied] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  const isWhite = match.whitePlayer.id === myUserId;
  const myPlayer = isWhite ? match.whitePlayer : match.blackPlayer;

  useEffect(() => {
    if (!myPlayer.confirmed) {
      onConfirmReady();
    }
  }, [match.id, myPlayer.confirmed, onConfirmReady]);

  useEffect(() => {
    if (match.status === "IN_PROGRESS" && countdown === null) {
      setCountdown(2);
    }
  }, [match.status, countdown]);

  useEffect(() => {
    if (countdown === null) return undefined;
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 800);
      return () => clearTimeout(timer);
    } else if (countdown === 0) {
      onStartBoard();
    }
    return undefined;
  }, [countdown, onStartBoard]);

  const copyMatchId = () => {
    navigator.clipboard.writeText(match.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const tcMeta = getTimeControlMeta(match.timeControl);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg rounded-2xl border p-6 shadow-2xl flex flex-col space-y-5"
        style={{
          background: palette.surface,
          borderColor: palette.surfaceBorder,
          color: palette.textPrimary,
        }}
      >
        <div className="text-center space-y-1.5">
          <div
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold uppercase tracking-wider"
            style={{ background: palette.accentBg, borderColor: palette.accentBorder, color: palette.accentText }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Match Ready
          </div>
          <h2 className="text-xl font-extrabold">Live Rated Match</h2>
        </div>

        <div className="flex items-center justify-center gap-2 flex-wrap">
          <span className="text-xs" style={{ color: palette.textMuted }}>Match ID:</span>
          <div
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold"
            style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
          >
            <span className="truncate max-w-[140px]">{match.id}</span>
            <button onClick={copyMatchId} className="p-0.5 hover:opacity-75" title="Copy Match ID">
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <span
            className="text-xs font-semibold px-2.5 py-1 rounded-lg border"
            style={{ background: palette.accentBg, borderColor: palette.accentBorder, color: palette.accentText }}
          >
            {tcMeta.label} ({tcMeta.category})
          </span>
        </div>

        <div
          className="grid grid-cols-2 gap-3 p-4 rounded-xl border"
          style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
        >
          {/* White */}
          <div
            className="p-3 rounded-xl border flex flex-col items-center text-center"
            style={{
              background: palette.surface,
              borderColor: isWhite ? palette.accent : palette.surfaceBorder,
              boxShadow: isWhite ? `0 0 0 1px ${palette.accent}` : "none",
            }}
          >
            <div className="w-7 h-7 rounded-full bg-white text-slate-900 border border-slate-300 font-bold flex items-center justify-center text-sm mb-2 shadow-sm">
              ♔
            </div>
            <img
              src={match.whitePlayer.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${match.whitePlayer.id}`}
              alt={match.whitePlayer.name}
              className="w-12 h-12 rounded-full border mb-2 object-cover"
              style={{ borderColor: palette.surfaceBorder }}
            />
            <span className="text-xs font-bold truncate max-w-[120px]">{match.whitePlayer.name}</span>
            <span className="text-[10px] uppercase tracking-wider mt-0.5" style={{ color: palette.textMuted }}>
              White
            </span>
            {isWhite && (
              <span
                className="mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                style={{ background: palette.accent }}
              >
                YOU
              </span>
            )}
            <div className="mt-2 text-[11px] flex items-center gap-1">
              {match.whitePlayer.confirmed ? (
                <span className="text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                </span>
              ) : (
                <span className="text-amber-600 animate-pulse">Syncing...</span>
              )}
            </div>
          </div>

          {/* Black */}
          <div
            className="p-3 rounded-xl border flex flex-col items-center text-center"
            style={{
              background: palette.surface,
              borderColor: !isWhite ? palette.accent : palette.surfaceBorder,
              boxShadow: !isWhite ? `0 0 0 1px ${palette.accent}` : "none",
            }}
          >
            <div className="w-7 h-7 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center text-sm mb-2 shadow-sm">
              ♚
            </div>
            <img
              src={match.blackPlayer.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${match.blackPlayer.id}`}
              alt={match.blackPlayer.name}
              className="w-12 h-12 rounded-full border mb-2 object-cover"
              style={{ borderColor: palette.surfaceBorder }}
            />
            <span className="text-xs font-bold truncate max-w-[120px]">{match.blackPlayer.name}</span>
            <span className="text-[10px] uppercase tracking-wider mt-0.5" style={{ color: palette.textMuted }}>
              Black
            </span>
            {!isWhite && (
              <span
                className="mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                style={{ background: palette.accent }}
              >
                YOU
              </span>
            )}
            <div className="mt-2 text-[11px] flex items-center gap-1">
              {match.blackPlayer.confirmed ? (
                <span className="text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                </span>
              ) : (
                <span className="text-amber-600 animate-pulse">Syncing...</span>
              )}
            </div>
          </div>
        </div>

        <div className="text-center pt-1">
          {countdown !== null ? (
            <div className="text-base font-extrabold" style={{ color: palette.accentText }}>
              Starting match in {countdown}s...
            </div>
          ) : (
            <div className="text-xs font-medium" style={{ color: palette.textMuted }}>
              Confirming both players are connected...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
