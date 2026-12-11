import React, { useState } from "react";
import { Clock, Swords, CheckCircle2, X, AlertCircle, Shield, ChevronRight, ArrowLeft } from "lucide-react";
import type { FriendPresence, TimeControl } from "@/lib/chess/types";
import TimeControlSelector from "./TimeControlSelector";
import { getTimeControlMeta, useChessTheme } from "./chessTheme";

interface ChallengeModalProps {
  friend: FriendPresence | null;
  isOpen: boolean;
  onClose: () => void;
  onSendChallenge: (friend: FriendPresence, timeControl: TimeControl) => Promise<void>;
  isSending: boolean;
  error?: string | null;
}

export default function ChallengeModal({
  friend,
  isOpen,
  onClose,
  onSendChallenge,
  isSending,
  error,
}: ChallengeModalProps) {
  const { palette } = useChessTheme();
  const [selectedTimeControl, setSelectedTimeControl] = useState<TimeControl>("10m");
  const [stage, setStage] = useState<"select" | "confirm">("select");

  if (!isOpen || !friend) return null;

  const tcMeta = getTimeControlMeta(selectedTimeControl);

  const handleNextOrSubmit = async () => {
    if (stage === "select") {
      setStage("confirm");
    } else {
      await onSendChallenge(friend, selectedTimeControl);
    }
  };

  const handleClose = () => {
    setStage("select");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{
          background: palette.surface,
          borderColor: palette.surfaceBorder,
          color: palette.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="p-2 rounded-xl"
              style={{ background: palette.accentBg, color: palette.accentText }}
            >
              <Swords className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                {stage === "select" ? "Challenge Player" : "Confirm Challenge"}
              </h3>
              <p className="text-xs" style={{ color: palette.textMuted }}>
                {stage === "select" ? "Choose a time control for both players" : "Review match details"}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={isSending}
            className="p-1.5 rounded-lg transition-colors disabled:opacity-40"
            style={{ color: palette.textMuted }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Opponent Card */}
          <div
            className="p-3.5 rounded-xl border flex items-center justify-between"
            style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
          >
            <div className="flex items-center gap-3">
              <img
                src={friend.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${friend.id}`}
                alt={friend.name}
                className="w-10 h-10 rounded-full border object-cover"
                style={{ borderColor: palette.surfaceBorder }}
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold">{friend.name}</span>
                  {friend.rating && (
                    <span
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                      style={{ background: palette.accentBg, color: palette.accentText }}
                    >
                      {friend.rating} ELO
                    </span>
                  )}
                </div>
                <span className="text-xs flex items-center gap-1.5 mt-0.5 text-emerald-600 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {friend.status === "online" ? "Online & Available" : "Invited"}
                </span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wider block" style={{ color: palette.textMuted }}>
                Format
              </span>
              <span className="text-xs font-bold">Rated 1v1</span>
            </div>
          </div>

          {stage === "select" ? (
            <div className="space-y-2">
              <label className="text-xs font-semibold flex items-center gap-1.5" style={{ color: palette.textSecondary }}>
                <Clock className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                Select Time Control (applied equally to White & Black)
              </label>
              <TimeControlSelector
                selected={selectedTimeControl}
                onSelect={setSelectedTimeControl}
                compact
              />
            </div>
          ) : (
            <div
              className="p-4 rounded-xl border space-y-3"
              style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
            >
              <div className="flex items-center gap-2 text-xs font-bold" style={{ color: palette.accentText }}>
                <Shield className="w-4 h-4" />
                <span>Match Summary</span>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b" style={{ borderColor: palette.surfaceBorder }}>
                  <span style={{ color: palette.textMuted }}>Opponent</span>
                  <span className="font-semibold">{friend.name}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b" style={{ borderColor: palette.surfaceBorder }}>
                  <span style={{ color: palette.textMuted }}>Time Control</span>
                  <span className="font-semibold" style={{ color: palette.accentText }}>
                    {tcMeta.label} ({tcMeta.category})
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span style={{ color: palette.textMuted }}>Colors</span>
                  <span className="font-semibold">Randomly Assigned</span>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div
              className="p-3 rounded-xl border text-xs flex items-center gap-2"
              style={{ background: palette.dangerBg, borderColor: `${palette.danger}40`, color: palette.danger }}
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 border-t flex items-center justify-between gap-3"
          style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
        >
          {stage === "confirm" ? (
            <button
              onClick={() => setStage("select")}
              disabled={isSending}
              className="px-4 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-40"
              style={{ borderColor: palette.surfaceBorder, color: palette.textSecondary }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          ) : (
            <button
              onClick={handleClose}
              disabled={isSending}
              className="px-4 py-2 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-40"
              style={{ borderColor: palette.surfaceBorder, color: palette.textSecondary }}
            >
              Cancel
            </button>
          )}

          <button
            onClick={handleNextOrSubmit}
            disabled={isSending}
            className="flex-1 py-2.5 px-4 rounded-xl text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm disabled:opacity-50"
            style={{ background: palette.accent }}
          >
            {isSending ? (
              <span className="animate-pulse">Sending Challenge...</span>
            ) : stage === "select" ? (
              <>
                <span>Continue</span>
                <ChevronRight className="w-4 h-4" />
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Send Challenge</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
