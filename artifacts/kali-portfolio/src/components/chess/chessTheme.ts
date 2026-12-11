import React, { createContext, useContext } from "react";
import type { TimeControl } from "@/lib/chess/types";

export type ChessThemeMode = "light" | "dark";

export interface ChessThemePalette {
  mode: ChessThemeMode;
  bg: string;
  surface: string;
  surfaceAlt: string;
  surfaceBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  danger: string;
  dangerBg: string;
  warning: string;
  warningBg: string;
  squareLight: string;
  squareDark: string;
  selectedBg: string;
  lastMoveBg: string;
  legalDot: string;
  checkBg: string;
  wFill: string;
  wStroke: string;
  bFill: string;
  bStroke: string;
}

export const CHESS_LIGHT_PALETTE: ChessThemePalette = {
  mode: "light",
  bg: "#f4f3ef",
  surface: "#ffffff",
  surfaceAlt: "#f8fafc",
  surfaceBorder: "#e2e8f0",
  textPrimary: "#1e293b",
  textSecondary: "#475569",
  textMuted: "#64748b",
  accent: "#16a34a",
  accentHover: "#15803d",
  accentBg: "rgba(22, 163, 74, 0.10)",
  accentBorder: "rgba(22, 163, 74, 0.35)",
  accentText: "#15803d",
  danger: "#dc2626",
  dangerBg: "rgba(220, 38, 38, 0.10)",
  warning: "#d97706",
  warningBg: "rgba(217, 119, 6, 0.10)",
  squareLight: "#eeeed2",
  squareDark: "#769656",
  selectedBg: "rgba(246, 246, 105, 0.72)",
  lastMoveBg: "rgba(246, 246, 105, 0.48)",
  legalDot: "rgba(0, 0, 0, 0.18)",
  checkBg: "rgba(239, 68, 68, 0.65)",
  wFill: "#ffffff",
  wStroke: "#1e293b",
  bFill: "#1e293b",
  bStroke: "#0f172a",
};

export const CHESS_DARK_PALETTE: ChessThemePalette = {
  mode: "dark",
  bg: "#161512",
  surface: "#262522",
  surfaceAlt: "#302e2b",
  surfaceBorder: "#3d3b36",
  textPrimary: "#f8fafc",
  textSecondary: "#cbd5e1",
  textMuted: "#94a3b8",
  accent: "#81b64c",
  accentHover: "#6fa33c",
  accentBg: "rgba(129, 182, 76, 0.16)",
  accentBorder: "rgba(129, 182, 76, 0.45)",
  accentText: "#a3d160",
  danger: "#f87171",
  dangerBg: "rgba(248, 113, 113, 0.15)",
  warning: "#fbbf24",
  warningBg: "rgba(251, 191, 36, 0.15)",
  squareLight: "#eeeed2",
  squareDark: "#769656",
  selectedBg: "rgba(246, 246, 105, 0.68)",
  lastMoveBg: "rgba(246, 246, 105, 0.44)",
  legalDot: "rgba(0, 0, 0, 0.22)",
  checkBg: "rgba(239, 68, 68, 0.72)",
  wFill: "#ffffff",
  wStroke: "#1e293b",
  bFill: "#1e293b",
  bStroke: "#0f172a",
};

export interface ChessThemeContextValue {
  themeMode: ChessThemeMode;
  setThemeMode: React.Dispatch<React.SetStateAction<ChessThemeMode>>;
  toggleTheme: () => void;
  palette: ChessThemePalette;
}

export const ChessThemeContext = createContext<ChessThemeContextValue>({
  themeMode: "light",
  setThemeMode: () => {},
  toggleTheme: () => {},
  palette: CHESS_LIGHT_PALETTE,
});

export function useChessTheme(): ChessThemeContextValue {
  return useContext(ChessThemeContext);
}

export interface TimeControlMeta {
  id: string;
  label: string;
  shortLabel: string;
  seconds: number;
  category: "Bullet" | "Blitz" | "Rapid" | "Classical";
  description: string;
}

export const ALL_SEVEN_TIME_CONTROLS: readonly TimeControlMeta[] = [
  { id: "30s", label: "30 seconds", shortLabel: "30 sec", seconds: 30, category: "Bullet", description: "Ultra-fast hyper-bullet" },
  { id: "1m", label: "1 minute", shortLabel: "1 min", seconds: 60, category: "Bullet", description: "Fast-paced bullet" },
  { id: "3m", label: "3 minutes", shortLabel: "3 min", seconds: 180, category: "Blitz", description: "Standard competitive blitz" },
  { id: "5m", label: "5 minutes", shortLabel: "5 min", seconds: 300, category: "Blitz", description: "Classic 5-minute blitz" },
  { id: "10m", label: "10 minutes", shortLabel: "10 min", seconds: 600, category: "Rapid", description: "Quick tactical rapid" },
  { id: "15m", label: "15 minutes", shortLabel: "15 min", seconds: 900, category: "Rapid", description: "Balanced rapid chess" },
  { id: "30m", label: "30 minutes", shortLabel: "30 min", seconds: 1800, category: "Classical", description: "Deep classical strategy" },
] as const;

export function getTimeControlMeta(tc: TimeControl | string): TimeControlMeta {
  return (
    ALL_SEVEN_TIME_CONTROLS.find((item) => item.id === tc) ||
    ALL_SEVEN_TIME_CONTROLS[4]
  );
}
