import React, { useState, useRef, useEffect } from "react";
import { Bell, Check, CheckCheck, Trash2, X } from "lucide-react";
import type { ChessNotification } from "@/lib/chess/notificationService";
import type { ChessChallenge } from "@/lib/chess/types";
import { useChessTheme } from "./chessTheme";

interface NotificationCenterBellProps {
  notifications: ChessNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClear: (id: string) => void;
  onOpenMatch?: (matchId: string) => void;
  pendingChallenges?: ChessChallenge[];
  outgoingChallenge?: ChessChallenge | null;
  onAcceptChallenge?: (challengeId: string) => void;
  onDeclineChallenge?: (challengeId: string) => void;
  onCancelChallenge?: (challengeId: string) => void;
  isProcessingChallenge?: boolean;
  challengeError?: string | null;
}

export default function NotificationCenterBell({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onClear,
  onOpenMatch,
  pendingChallenges = [],
  outgoingChallenge = null,
  onAcceptChallenge,
  onDeclineChallenge,
  onCancelChallenge,
  isProcessingChallenge = false,
  challengeError = null,
}: NotificationCenterBellProps) {
  const { palette } = useChessTheme();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const unreadCount = notifications.filter((n) => !n.read).length + pendingChallenges.length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const formatTime = (ts: number) => {
    try {
      const d = new Date(ts);
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    } catch {
      return "";
    }
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative w-8 h-8 flex items-center justify-center rounded-lg border transition-colors hover:opacity-85"
        style={{
          background: palette.surface,
          borderColor: unreadCount > 0 ? palette.accentBorder : palette.surfaceBorder,
          color: unreadCount > 0 ? palette.accentText : palette.textSecondary,
        }}
        title="Match Notification Centre"
        aria-label="Notifications"
      >
        <Bell className="w-3.5 h-3.5" />
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center"
            style={{ background: "#ef4444" }}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border shadow-2xl z-50 overflow-hidden"
          style={{
            background: palette.surface,
            borderColor: palette.surfaceBorder,
            color: palette.textPrimary,
          }}
        >
          <div
            className="px-3.5 py-2.5 border-b flex items-center justify-between"
            style={{ borderColor: palette.surfaceBorder }}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Bell className="w-3.5 h-3.5" style={{ color: palette.accent }} />
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-full" style={{ background: palette.accentBg, color: palette.accentText }}>
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="text-[10px] font-semibold flex items-center gap-1 px-2 py-0.5 rounded hover:opacity-80"
                  style={{ color: palette.accentText }}
                >
                  <CheckCheck className="w-3 h-3" /> Read all
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-0.5 opacity-60 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y" style={{ borderColor: palette.surfaceBorder }}>
            {challengeError && (
              <div className="p-2.5 text-[11px]" style={{ background: palette.dangerBg, color: palette.danger }}>
                {challengeError}
              </div>
            )}

            {pendingChallenges.map((c) => (
              <div
                key={`chal_${c.id}`}
                className="px-3.5 py-2.5 space-y-2"
                style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold truncate">
                    {c.isRematch ? "Rematch: " : "Challenge: "}
                    {c.challengerName}
                  </span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded" style={{ background: palette.accentBg, color: palette.accentText }}>
                    {c.timeControl}
                  </span>
                </div>
                {(onAcceptChallenge || onDeclineChallenge) && (
                  <div className="flex items-center gap-1.5">
                    {onAcceptChallenge && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onAcceptChallenge(c.id);
                        }}
                        disabled={isProcessingChallenge}
                        className="flex-1 py-1 rounded-lg text-white text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                        style={{ background: palette.accent }}
                      >
                        <Check className="w-3.5 h-3.5" /> Accept & Play
                      </button>
                    )}
                    {onDeclineChallenge && (
                      <button
                        type="button"
                        onClick={() => onDeclineChallenge(c.id)}
                        disabled={isProcessingChallenge}
                        className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold disabled:opacity-50"
                        style={{ borderColor: palette.surfaceBorder, color: palette.textSecondary }}
                      >
                        Decline
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {outgoingChallenge && (
              <div
                className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    Waiting for {outgoingChallenge.recipientName}
                  </div>
                  <div className="text-[10px]" style={{ color: palette.textMuted }}>
                    Time Control: {outgoingChallenge.timeControl}
                  </div>
                </div>
                {onCancelChallenge && (
                  <button
                    type="button"
                    onClick={() => onCancelChallenge(outgoingChallenge.id)}
                    disabled={isProcessingChallenge}
                    className="px-2 py-1 rounded-lg border text-[11px] font-semibold"
                    style={{ borderColor: palette.surfaceBorder, color: palette.danger }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            )}

            {notifications.length === 0 && pendingChallenges.length === 0 && !outgoingChallenge ? (
              <div className="p-6 text-center text-xs" style={{ color: palette.textMuted }}>
                No notifications yet. Match moves, challenges, draws, and connection events appear here.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.read) onMarkRead(n.id);
                    if (n.matchId && onOpenMatch) onOpenMatch(n.matchId);
                  }}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-2 cursor-pointer transition-colors hover:opacity-90"
                  style={{
                    background: n.read ? "transparent" : palette.accentBg,
                    borderColor: palette.surfaceBorder,
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] leading-snug font-medium" style={{ color: palette.textPrimary }}>
                      {!n.read && (
                        <span
                          className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle"
                          style={{ background: palette.accent }}
                        />
                      )}
                      {n.text}
                    </div>
                    <div className="text-[10px] mt-0.5 flex items-center gap-2" style={{ color: palette.textMuted }}>
                      <span>{formatTime(n.createdAt)}</span>
                      {n.senderName && <span>• {n.senderName}</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClear(n.id);
                    }}
                    className="p-1 opacity-50 hover:opacity-100 shrink-0"
                    title="Dismiss"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
