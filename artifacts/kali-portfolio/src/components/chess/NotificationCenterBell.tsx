import React, { useState, useRef, useEffect } from "react";
import { Bell, CheckCheck, Trash2, X } from "lucide-react";
import type { ChessNotification } from "@/lib/chess/notificationService";
import { useChessTheme } from "./chessTheme";

interface NotificationCenterBellProps {
  notifications: ChessNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClear: (id: string) => void;
  onOpenMatch?: (matchId: string) => void;
}

export default function NotificationCenterBell({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onClear,
  onOpenMatch,
}: NotificationCenterBellProps) {
  const { palette } = useChessTheme();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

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

          <div className="max-h-72 overflow-y-auto divide-y" style={{ borderColor: palette.surfaceBorder }}>
            {notifications.length === 0 ? (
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
