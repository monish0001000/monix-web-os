import React, { memo } from "react";
import type { PieceSymbol } from "chess.js";

export type Theme = "dark" | "light";

export interface ThemeConfig {
  bg: string;
  surface: string;
  surfaceBorder: string;
  panel: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textAccent: string;
  squareLight: string;
  squareDark: string;
  accent: string;
  accentDim: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  accentHover: string;
  enemy: string;
  enemyBg: string;
  ctrlBorder: string;
  ctrlText: string;
  ctrlHoverBorder: string;
  ctrlHoverText: string;
  wFill: string;
  wStroke: string;
  bFill: string;
  bStroke: string;
  selectedBg: string;
  selectedBorder: string;
  legalDot: string;
  legalCapture: string;
  hintFrom: string;
  hintTo: string;
  lastMoveBg: string;
  lastMoveBorder: string;
  checkBg: string;
  checkBorder: string;
  gridLine: string;
  timerActive: string;
  timerInactive: string;
}

export const DARK_THEME: ThemeConfig = {
  bg: "#050505",
  surface: "#0a0a14",
  surfaceBorder: "#1a1a2e",
  panel: "#080810",
  textPrimary: "#e0f0ff",
  textSecondary: "#7090b0",
  textMuted: "#304050",
  textAccent: "#00e5ff",
  squareLight: "#0d2233",
  squareDark: "#071525",
  accent: "#00e5ff",
  accentDim: "#005566",
  accentBg: "rgba(0,229,255,0.08)",
  accentBorder: "rgba(0,229,255,0.5)",
  accentText: "#00e5ff",
  accentHover: "rgba(0,229,255,0.15)",
  enemy: "#ff0080",
  enemyBg: "rgba(255,0,128,0.08)",
  ctrlBorder: "#1e2a35",
  ctrlText: "#607080",
  ctrlHoverBorder: "#00e5ff88",
  ctrlHoverText: "#00e5ff",
  wFill: "#ddeeff",
  wStroke: "#00e5ff",
  bFill: "#100820",
  bStroke: "#ff0080",
  selectedBg: "rgba(0,229,255,0.25)",
  selectedBorder: "rgba(0,229,255,0.7)",
  legalDot: "rgba(0,229,255,0.65)",
  legalCapture: "rgba(0,229,255,0.55)",
  hintFrom: "rgba(255,200,0,0.3)",
  hintTo: "rgba(255,200,0,0.2)",
  lastMoveBg: "rgba(255,160,0,0.22)",
  lastMoveBorder: "rgba(255,160,0,0.6)",
  checkBg: "rgba(255,40,40,0.4)",
  checkBorder: "#ff2222",
  gridLine: "rgba(0,229,255,0.03)",
  timerActive: "#00e5ff",
  timerInactive: "#203040",
};

export const LIGHT_THEME: ThemeConfig = {
  bg: "#f0f2f5",
  surface: "#ffffff",
  surfaceBorder: "#dde3ec",
  panel: "#f8fafc",
  textPrimary: "#1a2535",
  textSecondary: "#4a6080",
  textMuted: "#a0b0c0",
  textAccent: "#1a7fcc",
  squareLight: "#e8eff7",
  squareDark: "#b0c8de",
  accent: "#1a7fcc",
  accentDim: "#c0daf0",
  accentBg: "rgba(26,127,204,0.08)",
  accentBorder: "rgba(26,127,204,0.45)",
  accentText: "#1a7fcc",
  accentHover: "rgba(26,127,204,0.14)",
  enemy: "#1a2535",
  enemyBg: "rgba(26,37,53,0.07)",
  ctrlBorder: "#ccd6e0",
  ctrlText: "#607080",
  ctrlHoverBorder: "#1a7fcc",
  ctrlHoverText: "#1a7fcc",
  wFill: "#f5f8ff",
  wStroke: "#1a7fcc",
  bFill: "#1a2535",
  bStroke: "#0a1220",
  selectedBg: "rgba(26,127,204,0.2)",
  selectedBorder: "rgba(26,127,204,0.7)",
  legalDot: "rgba(26,127,204,0.55)",
  legalCapture: "rgba(26,127,204,0.5)",
  hintFrom: "rgba(220,150,0,0.25)",
  hintTo: "rgba(220,150,0,0.15)",
  lastMoveBg: "rgba(200,130,0,0.18)",
  lastMoveBorder: "rgba(200,130,0,0.55)",
  checkBg: "rgba(220,40,40,0.25)",
  checkBorder: "#cc2222",
  gridLine: "rgba(0,0,0,0.03)",
  timerActive: "#1a7fcc",
  timerInactive: "#c8d8e8",
};

export const PieceSVG = memo(function PieceSVG({
  type,
  color,
  th = DARK_THEME,
}: {
  type: PieceSymbol;
  color: "w" | "b";
  th?: ThemeConfig;
}) {
  const fill = color === "w" ? th.wFill : th.bFill;
  const stroke = color === "w" ? th.wStroke : th.bStroke;
  const glow =
    color === "w"
      ? th === DARK_THEME
        ? "drop-shadow(0 0 5px rgba(0,229,255,0.7))"
        : "drop-shadow(0 1px 3px rgba(26,127,204,0.4))"
      : th === DARK_THEME
      ? "drop-shadow(0 0 5px rgba(255,0,128,0.7))"
      : "drop-shadow(0 1px 3px rgba(0,0,0,0.5))";

  const commonProps = {
    viewBox: "0 0 45 45" as const,
    style: { width: "100%", height: "100%", filter: glow },
  };

  const paths: Record<PieceSymbol, React.ReactElement> = {
    k: (
      <svg {...commonProps}>
        <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M22.5 11.63V6M20 8h5" strokeLinecap="round" />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V17s.5-1.5-2-1.5-2 1.5-2 1.5v6.5c-2.5-7.5-12-10.5-16-4-3 6 5 10 5 10V37z" />
          <path
            d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0"
            strokeLinecap="round"
          />
        </g>
      </svg>
    ),
    q: (
      <svg {...commonProps}>
        <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2.75" />
          <circle cx="14" cy="9" r="2.75" />
          <circle cx="22.5" cy="8" r="2.75" />
          <circle cx="31" cy="9" r="2.75" />
          <circle cx="39" cy="12" r="2.75" />
          <path d="M9 26c8.5-8.5 15.5-8.5 27 0l2.5-12.5L31 25l-.3-14.1-8.2 13.4-8.2-13.5L14 25 6.5 13.5 9 26zM9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4" />
          <path d="M11.5 30c3.5-1 18.5-1 22 0" strokeLinecap="round" />
          <path d="M12 33.5c4-1.5 17-1.5 21 0" strokeLinecap="round" />
        </g>
      </svg>
    ),
    r: (
      <svg {...commonProps}>
        <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <path d="M11 14h23" strokeLinecap="round" />
        </g>
      </svg>
    ),
    b: (
      <svg {...commonProps}>
        <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round">
          <g fill="none" strokeLinecap="round">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z" />
          </g>
          <path d="M17.5 26h10M15 30h15" strokeLinecap="round" />
        </g>
      </svg>
    ),
    n: (
      <svg {...commonProps}>
        <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 5.12-5.39 6.37-8 9-3 3.5-5 7-4.5 14.5" />
          <circle cx="9.5" cy="25.5" r="0.5" />
          <path
            d="M14.933 15.75a5 5 0 0 1-2.233 6.59 5 5 0 0 1-6.59-2.233 5 5 0 0 1 2.233-6.59 5 5 0 0 1 6.59 2.233z"
            strokeWidth="1.5"
          />
        </g>
      </svg>
    ),
    p: (
      <svg {...commonProps}>
        <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" />
        </g>
      </svg>
    ),
  };

  return paths[type] || null;
});
