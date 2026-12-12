import React from "react";
import { Wifi, WifiOff, AlertTriangle } from "lucide-react";

export type ConnectionState = "Online" | "Reconnecting" | "Disconnected";
export type ConnectionQuality = "Excellent" | "Good" | "Fair" | "Poor";

export interface PlayerTelemetry {
  name: string;
  connection: ConnectionState;
  latencyMs: number | null;
  downlinkMbps: number | null;
  graceRemainingSec?: number | null;
}

export function deriveConnectionQuality(latencyMs: number | null, state: ConnectionState): ConnectionQuality {
  if (state === "Disconnected") return "Poor";
  if (state === "Reconnecting") return "Fair";
  if (latencyMs === null) return "Good";
  if (latencyMs < 80) return "Excellent";
  if (latencyMs < 180) return "Good";
  if (latencyMs < 350) return "Fair";
  return "Poor";
}

export function getBrowserDownlinkMbps(): number | null {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & {
    connection?: { downlink?: number; effectiveType?: string };
  };
  const dl = nav.connection?.downlink;
  return typeof dl === "number" && Number.isFinite(dl) && dl > 0 ? Math.round(dl * 10) / 10 : null;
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
  const poorWarning = myQuality === "Poor" || oppQuality === "Poor";

  const renderBadge = (p: PlayerTelemetry, quality: ConnectionQuality, label: string) => {
    const color =
      p.connection === "Disconnected"
        ? "#ef4444"
        : p.connection === "Reconnecting" || quality === "Poor"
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
              <span>Latency: {p.latencyMs !== null ? `${p.latencyMs} ms` : "—"}</span>
              {p.downlinkMbps !== null && (
                <>
                  <span>•</span>
                  <span>Est. Speed: {p.downlinkMbps} Mbps</span>
                </>
              )}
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
      {poorWarning && (
        <div className="px-3 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-[11px] flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Connection quality is currently degraded. Moves remain protected by server sequence validation.</span>
        </div>
      )}
    </div>
  );
}
