import React from "react";
import { Wifi, WifiOff, AlertTriangle } from "lucide-react";

export type ConnectionState =
  | "Online"
  | "Connecting"
  | "Reconnecting"
  | "Unstable Connection"
  | "Disconnected"
  | "Opponent Reconnecting";

export type ConnectionQuality = "Excellent" | "Good" | "Fair" | "Poor";

export interface PlayerTelemetry {
  name: string;
  connection: ConnectionState;
  latencyMs: number | null;
  lastHeartbeatAt?: number | null;
  graceRemainingSec?: number | null;
}

export function deriveConnectionQuality(latencyMs: number | null, state: ConnectionState): ConnectionQuality {
  if (state === "Disconnected") return "Poor";
  if (state === "Reconnecting" || state === "Opponent Reconnecting" || state === "Unstable Connection") {
    return "Fair";
  }
  if (state === "Connecting") return "Good";
  if (latencyMs === null) return "Good";
  if (latencyMs < 80) return "Excellent";
  if (latencyMs < 180) return "Good";
  if (latencyMs < 350) return "Fair";
  return "Poor";
}

export function formatHeartbeatAge(lastHeartbeatAt?: number | null, nowMs = Date.now()): string {
  if (!lastHeartbeatAt || !Number.isFinite(lastHeartbeatAt)) return "Waiting";
  const sec = Math.max(0, Math.floor((nowMs - lastHeartbeatAt) / 1000));
  if (sec < 3) return "Just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  return `${min}m ago`;
}

interface ConnectionStatusBarProps {
  me: PlayerTelemetry;
  opponent: PlayerTelemetry;
  surfaceBg: string;
  borderColor: string;
  textPrimary: string;
  textMuted: string;
}

export default function ConnectionStatusBar({
  me,
  opponent,
  surfaceBg,
  borderColor,
  textPrimary,
  textMuted,
}: ConnectionStatusBarProps) {
  const myQuality = deriveConnectionQuality(me.latencyMs, me.connection);
  const oppQuality = deriveConnectionQuality(opponent.latencyMs, opponent.connection);
  const poorWarning =
    myQuality === "Poor" ||
    oppQuality === "Poor" ||
    me.connection === "Unstable Connection" ||
    opponent.connection === "Unstable Connection";

  const recoveryTarget =
    me.connection === "Reconnecting" || me.connection === "Disconnected"
      ? { who: "Your connection", state: me.connection, sec: me.graceRemainingSec }
      : opponent.connection === "Disconnected" || opponent.connection === "Opponent Reconnecting"
        ? { who: opponent.name, state: opponent.connection, sec: opponent.graceRemainingSec }
        : null;

  const renderBadge = (p: PlayerTelemetry, quality: ConnectionQuality, label: string) => {
    const color =
      p.connection === "Disconnected"
        ? "#ef4444"
        : p.connection === "Reconnecting" ||
          p.connection === "Opponent Reconnecting" ||
          p.connection === "Unstable Connection" ||
          quality === "Poor"
        ? "#f59e0b"
        : quality === "Excellent"
        ? "#10b981"
        : "#3b82f6";

    return (
      <div className="flex items-center justify-between gap-2 min-w-0 flex-1 px-2.5 py-1.5 rounded-lg border" style={{ borderColor }}>
        <div className="flex items-center gap-1.5 min-w-0">
          {p.connection === "Disconnected" ? (
            <WifiOff className="w-3.5 h-3.5 shrink-0" style={{ color }} />
          ) : (
            <Wifi className="w-3.5 h-3.5 shrink-0" style={{ color }} />
          )}
          <div className="min-w-0">
            <div className="text-[11px] font-bold truncate" style={{ color: textPrimary }}>
              {p.name} <span className="font-normal opacity-70">({label})</span>
            </div>
            <div className="text-[10px] flex flex-wrap items-center gap-1.5" style={{ color: textMuted }}>
              <span className="font-semibold" style={{ color }}>
                {p.connection}
                {p.connection !== "Online" && p.graceRemainingSec != null && p.graceRemainingSec > 0
                  ? ` (${p.graceRemainingSec}s)`
                  : ""}
              </span>
              <span>•</span>
              <span className="tabular-nums">
                Ping: {p.latencyMs !== null ? `${p.latencyMs} ms` : "—"}
              </span>
              <span>•</span>
              <span>Heartbeat: {formatHeartbeatAge(p.lastHeartbeatAt)}</span>
            </div>
          </div>
        </div>
        <span
          className="text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0"
          style={{ background: `${color}1a`, color }}
        >
          {quality}
        </span>
      </div>
    );
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-2 sm:px-4 pt-2 space-y-1.5">
      <div
        className="rounded-xl p-2 border flex flex-col sm:flex-row gap-2"
        style={{ background: surfaceBg, borderColor }}
      >
        {renderBadge(me, myQuality, "You")}
        {renderBadge(opponent, oppQuality, "Opponent")}
      </div>
      {recoveryTarget && (
        <div className="px-3 py-1.5 rounded-lg border-2 border-red-500 bg-red-600/15 text-red-600 dark:text-red-400 text-[11px] font-semibold flex items-center justify-between gap-2 animate-pulse">
          <div className="flex items-center gap-1.5 min-w-0">
            <WifiOff className="w-3.5 h-3.5 shrink-0 text-red-500" />
            <span className="truncate">
              {recoveryTarget.who === "Your connection"
                ? "Connection lost — Reconnecting..."
                : `${recoveryTarget.who} disconnected — Recovery window active`}
            </span>
          </div>
          {recoveryTarget.sec != null && (
            <span className="px-2 py-0.5 rounded bg-red-600 text-white font-mono font-bold text-[11px] tabular-nums shrink-0">
              {recoveryTarget.sec}s
            </span>
          )}
        </div>
      )}
      {poorWarning && !recoveryTarget && (
        <div className="px-3 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-[11px] flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Connection quality is currently degraded. Moves remain protected by server sequence validation.</span>
        </div>
      )}
    </div>
  );
}
