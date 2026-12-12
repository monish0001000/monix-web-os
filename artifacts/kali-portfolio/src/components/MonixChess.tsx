import {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  memo,
} from "react";
import React from "react";
import { motion } from "framer-motion";
import { Chess, Square, PieceSymbol, Color } from "chess.js";
import {
  RotateCcw,
  Lightbulb,
  Flag,
  RefreshCw,
  LogOut,
  Clock,
  Trophy,
  ChevronRight,
  ChevronLeft,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
  Search,
  Users,
  Swords,
  X,
  Wifi,
  WifiOff,
  Handshake,
  Loader2,
  Globe,
  ShieldAlert,
} from "lucide-react";
import AIWorker from "./chess.worker?worker";
import { ChessMatchService } from "../lib/chess/matchService";
import type { ChessTermination, ChessGameResult, ChessWinner, ChessPlayerInfo } from "../lib/chess/types";
import ChessAuthPill from "./chess/ChessAuthPill";
import PlayerProfileModal from "./chess/PlayerProfileModal";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import ChessFriendsPanel from "./chess/ChessFriendsPanel";
import ChallengeModal from "./chess/ChallengeModal";
import OutgoingChallengeCard from "./chess/OutgoingChallengeCard";
import IncomingInvitationCard from "./chess/IncomingInvitationCard";
import MatchReadyOverlay from "./chess/MatchReadyOverlay";
import TimeControlSelector from "./chess/TimeControlSelector";
import MatchChatPanel from "./chess/MatchChatPanel";
import ConnectionStatusBar, { type ConnectionState } from "./chess/ConnectionStatusBar";
import NotificationCenterBell from "./chess/NotificationCenterBell";
import { useChessTheme } from "./chess/chessTheme";
import {
  getChessChallengeService,
  getChessMultiplayerService,
  getChessMatchmakingService,
  getChessPresenceService,
  getChessNotificationService,
  HEARTBEAT_STALE_THRESHOLD_MS,
  DISCONNECT_RECOVERY_WINDOW_MS,
  computeLiveClocks,
  shouldAcceptMatchSnapshot,
  syncServerTimeOffset,
  getServerNowMs,
  ALLOWED_TIME_CONTROLS,
  TIME_CONTROL_DESCRIPTIONS,
  ChessChallenge,
  ChessMatch,
  ChessNotification,
  FriendPresence,
  TimeControl,
  ChessUserIdentity,
} from "@/lib/chess";

// ─── Theme System ────────────────────────────────────────────────────────────────
type Theme = "dark" | "light";

interface ThemeConfig {
  // Backgrounds
  bg: string;
  surface: string;
  surfaceBorder: string;
  panel: string;
  // Text
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textAccent: string;
  // Board
  squareLight: string;
  squareDark: string;
  // Accents
  accent: string;
  accentDim: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  accentHover: string;
  // Enemy (black pieces in dark = pink, in light = charcoal)
  enemy: string;
  enemyBg: string;
  // Controls
  ctrlBorder: string;
  ctrlText: string;
  ctrlHoverBorder: string;
  ctrlHoverText: string;
  // Piece fills
  wFill: string;
  wStroke: string;
  bFill: string;
  bStroke: string;
  // Highlights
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
  // Grid bg lines
  gridLine: string;
  // Timer active/inactive
  timerActive: string;
  timerInactive: string;
}

const DARK_THEME: ThemeConfig = {
  bg: "#161512",
  surface: "#262522",
  surfaceBorder: "#3d3b36",
  panel: "#21201d",
  textPrimary: "#f8fafc",
  textSecondary: "#cbd5e1",
  textMuted: "#94a3b8",
  textAccent: "#a3d160",
  squareLight: "#eeeed2",
  squareDark: "#769656",
  accent: "#81b64c",
  accentDim: "#4e702d",
  accentBg: "rgba(129, 182, 76, 0.16)",
  accentBorder: "rgba(129, 182, 76, 0.45)",
  accentText: "#a3d160",
  accentHover: "rgba(129, 182, 76, 0.24)",
  enemy: "#e2e8f0",
  enemyBg: "rgba(255, 255, 255, 0.06)",
  ctrlBorder: "#3d3b36",
  ctrlText: "#cbd5e1",
  ctrlHoverBorder: "#81b64c",
  ctrlHoverText: "#a3d160",
  wFill: "#ffffff",
  wStroke: "#1e293b",
  bFill: "#1e293b",
  bStroke: "#0f172a",
  selectedBg: "rgba(246, 246, 105, 0.68)",
  selectedBorder: "rgba(234, 179, 8, 0.85)",
  legalDot: "rgba(0, 0, 0, 0.22)",
  legalCapture: "rgba(0, 0, 0, 0.30)",
  hintFrom: "rgba(255, 200, 0, 0.35)",
  hintTo: "rgba(255, 200, 0, 0.22)",
  lastMoveBg: "rgba(246, 246, 105, 0.45)",
  lastMoveBorder: "rgba(234, 179, 8, 0.65)",
  checkBg: "rgba(239, 68, 68, 0.62)",
  checkBorder: "#ef4444",
  gridLine: "rgba(255, 255, 255, 0.02)",
  timerActive: "#a3d160",
  timerInactive: "#64748b",
};

const LIGHT_THEME: ThemeConfig = {
  bg: "#f4f3ef",
  surface: "#ffffff",
  surfaceBorder: "#e2e8f0",
  panel: "#f8fafc",
  textPrimary: "#1e293b",
  textSecondary: "#475569",
  textMuted: "#64748b",
  textAccent: "#15803d",
  squareLight: "#eeeed2",
  squareDark: "#769656",
  accent: "#16a34a",
  accentDim: "#bbf7d0",
  accentBg: "rgba(22, 163, 74, 0.10)",
  accentBorder: "rgba(22, 163, 74, 0.40)",
  accentText: "#15803d",
  accentHover: "rgba(22, 163, 74, 0.16)",
  enemy: "#1e293b",
  enemyBg: "rgba(30, 41, 59, 0.06)",
  ctrlBorder: "#cbd5e1",
  ctrlText: "#475569",
  ctrlHoverBorder: "#16a34a",
  ctrlHoverText: "#15803d",
  wFill: "#ffffff",
  wStroke: "#1e293b",
  bFill: "#1e293b",
  bStroke: "#0f172a",
  selectedBg: "rgba(246, 246, 105, 0.72)",
  selectedBorder: "rgba(202, 138, 4, 0.85)",
  legalDot: "rgba(0, 0, 0, 0.18)",
  legalCapture: "rgba(0, 0, 0, 0.28)",
  hintFrom: "rgba(234, 179, 8, 0.35)",
  hintTo: "rgba(234, 179, 8, 0.22)",
  lastMoveBg: "rgba(246, 246, 105, 0.48)",
  lastMoveBorder: "rgba(202, 138, 4, 0.65)",
  checkBg: "rgba(239, 68, 68, 0.55)",
  checkBorder: "#dc2626",
  gridLine: "rgba(0, 0, 0, 0.02)",
  timerActive: "#15803d",
  timerInactive: "#64748b",
};

// ─── SVG Piece renderer — memoized & theme-aware ─────────────────────────────
const PieceSVG = memo(function PieceSVG({
  type,
  color,
  th,
}: {
  type: PieceSymbol;
  color: "w" | "b";
  th: ThemeConfig;
}) {
  const fill = color === "w" ? th.wFill : th.bFill;
  const stroke = color === "w" ? th.wStroke : th.bStroke;
  const glow = color === "w"
    ? th === DARK_THEME ? "drop-shadow(0 0 5px rgba(0,229,255,0.7))" : "drop-shadow(0 1px 3px rgba(26,127,204,0.4))"
    : th === DARK_THEME ? "drop-shadow(0 0 5px rgba(255,0,128,0.7))" : "drop-shadow(0 1px 3px rgba(0,0,0,0.5))";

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
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" strokeLinecap="round" />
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
          <path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0z" />
          <path d="M14.933 15.75a5 5 0 0 1-2.233 6.59 5 5 0 0 1-6.59-2.233 5 5 0 0 1 2.233-6.59 5 5 0 0 1 6.59 2.233z" strokeWidth="1.5" />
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
  return paths[type];
});

// ─── Difficulty Config ────────────────────────────────────────────────────────
// Each level builds on the previous: depth increases, randomness drops,
// evaluation quality improves, and ultimately Monish activates quiescence + full PST.
// randomRate  = probability of playing a random legal move instead of searching
// moveNoise   = centipawn noise added to root scores (humanises mid-level AI)
// usePST      = whether positional tables are used in evaluation
// useQuiescence = extend search at tactical positions (avoids horizon blunders)
// aggressive  = bonus weight on queens & rooks (Monish king-hunt style)
// timeMs      = search time budget for iterative deepening
const DIFFICULTIES = [
  // ── Beginner tiers ────────────────────────────────────────────────────────
  {
    name: "Easy",
    depth: 1, timeMs: 150,
    randomRate: 0.60, moveNoise: 0,
    usePST: false, useQuiescence: false, aggressive: false,
    hex: "#4ade80",
    tip: "Plays randomly 60% of the time",
  },
  {
    name: "Medium",
    depth: 2, timeMs: 300,
    randomRate: 0.30, moveNoise: 80,
    usePST: false, useQuiescence: false, aggressive: false,
    hex: "#86efac",
    tip: "Thinks 2 moves ahead with frequent blunders",
  },
  {
    name: "Hard",
    depth: 2, timeMs: 400,
    randomRate: 0.10, moveNoise: 50,
    usePST: true, useQuiescence: false, aggressive: false,
    hex: "#fbbf24",
    tip: "Rare blunders, basic positional play",
  },
  // ── Intermediate tiers ───────────────────────────────────────────────────
  {
    name: "Expert",
    depth: 3, timeMs: 500,
    randomRate: 0, moveNoise: 35,
    usePST: true, useQuiescence: false, aggressive: false,
    hex: "#f97316",
    tip: "3-ply search with slight evaluation noise",
  },
  {
    name: "Master",
    depth: 3, timeMs: 700,
    randomRate: 0, moveNoise: 12,
    usePST: true, useQuiescence: false, aggressive: false,
    hex: "#ef4444",
    tip: "Solid 3-ply, minimal imprecision",
  },
  {
    name: "Legend",
    depth: 4, timeMs: 900,
    randomRate: 0, moveNoise: 0,
    usePST: true, useQuiescence: false, aggressive: false,
    hex: "#a855f7",
    tip: "Clean 4-ply with full positional evaluation",
  },
  // ── Elite tiers ──────────────────────────────────────────────────────────
  {
    name: "Grandmaster",
    depth: 4, timeMs: 1200,
    randomRate: 0, moveNoise: 0,
    usePST: true, useQuiescence: true, aggressive: false,
    hex: "#00e5ff",
    tip: "4-ply + quiescence — won't miss hanging pieces",
  },
  {
    name: "God",
    depth: 5, timeMs: 1800,
    randomRate: 0, moveNoise: 0,
    usePST: true, useQuiescence: true, aggressive: false,
    hex: "#ff0080",
    tip: "5-ply deep search with quiescence",
  },
  // ── Maximum difficulty ────────────────────────────────────────────────────
  {
    name: "Monish",
    depth: 6, timeMs: 2500,
    randomRate: 0, moveNoise: 0,
    usePST: true, useQuiescence: true, aggressive: true,
    hex: "#ff6600",
    tip: "Max depth · quiescence · aggressive king-hunting",
  },
];


type GameMode = "pve" | "pvp" | "online";
type PlayerColor = "w" | "b";
type GamePhase = "setup" | "playing" | "over" | "review";

interface GameState {
  phase: GamePhase;
  mode: GameMode;
  playerColor: PlayerColor;
  diffIdx: number;
  winner: string | null;
  endReason: "checkmate" | "stalemate" | "draw" | "resign" | "forfeit" | "abandonment" | "timeout" | "aborted" | null;
  resignedBy?: string;
  forfeitedBy?: string;
}

// ─── Tooltip wrapper ──────────────────────────────────────────────────────────
function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      {children}
      {show && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 text-[10px] font-mono whitespace-nowrap bg-black/90 text-white border border-gray-700 rounded pointer-events-none z-50">
          {label}
        </div>
      )}
    </div>
  );
}

// ─── Timer display ────────────────────────────────────────────────────────────
function formatTime(secs: number) {
  const m = Math.floor(secs / 60).toString().padStart(2, "0");
  const s = (secs % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

// ─── Captured pieces panel ────────────────────────────────────────────────────
// Piece values used for material-advantage display only (AI logic lives in the worker)
const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000,
};

const CapturedPanel = memo(function CapturedPanel({
  pieces, label, th,
}: { pieces: PieceSymbol[]; label: string; th: ThemeConfig }) {
  const grouped = useMemo(() => {
    const g: Partial<Record<PieceSymbol, number>> = {};
    pieces.forEach((p) => { g[p] = (g[p] ?? 0) + 1; });
    return (["q","r","b","n","p"] as PieceSymbol[]).filter((t) => g[t]).map((t) => ({ type: t, count: g[t]! }));
  }, [pieces]);

  const material = useMemo(() => pieces.reduce((s, p) => s + PIECE_VALUES[p], 0), [pieces]);
  const pieceColor = label.includes("WHITE") ? "b" : "w";

  return (
    <div style={{ background: th.surface, border: `1px solid ${th.surfaceBorder}` }} className="rounded-sm p-2.5">
      <div className="flex items-center justify-between mb-1.5">
        <span style={{ color: th.textMuted }} className="text-[10px] font-mono tracking-widest uppercase">{label}</span>
        {material > 0 && (
          <span style={{ color: th.textAccent }} className="text-[10px] font-mono">+{Math.round(material / 100)}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1 min-h-[20px]">
        {grouped.length === 0 ? (
          <span style={{ color: th.textMuted }} className="text-[10px] font-mono">—</span>
        ) : (
          grouped.map(({ type, count }) => (
            <div key={type} className="flex items-center gap-0.5">
              <div className="w-4 h-4 shrink-0">
                <PieceSVG type={type} color={pieceColor} th={th} />
              </div>
              {count > 1 && (
                <span style={{ color: th.textSecondary }} className="text-[9px] font-mono">×{count}</span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
});

function getPremoveTargets(sq: Square, type: PieceSymbol, color: "w" | "b"): Square[] {
  const f = sq.charCodeAt(0) - 97;
  const r = parseInt(sq[1], 10);
  const out: Square[] = [];
  const push = (nf: number, nr: number) => {
    if (nf >= 0 && nf <= 7 && nr >= 1 && nr <= 8) {
      out.push((String.fromCharCode(97 + nf) + nr) as Square);
    }
  };
  if (type === "p") {
    const dir = color === "w" ? 1 : -1;
    push(f, r + dir);
    if ((color === "w" && r === 2) || (color === "b" && r === 7)) push(f, r + dir * 2);
    push(f - 1, r + dir);
    push(f + 1, r + dir);
  } else if (type === "n") {
    for (const [df, dr] of [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]]) {
      push(f + df, r + dr);
    }
  } else if (type === "k") {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df !== 0 || dr !== 0) push(f + df, r + dr);
      }
    }
    if ((color === "w" && sq === "e1") || (color === "b" && sq === "e8")) {
      push(f + 2, r);
      push(f - 2, r);
    }
  } else {
    const dirs: Array<[number, number]> = [];
    if (type === "b" || type === "q") dirs.push([1,1],[1,-1],[-1,1],[-1,-1]);
    if (type === "r" || type === "q") dirs.push([1,0],[-1,0],[0,1],[0,-1]);
    for (const [df, dr] of dirs) {
      for (let step = 1; step <= 7; step++) push(f + df * step, r + dr * step);
    }
  }
  return out;
}

// ─── Square component (memoized) ──────────────────────────────────────────────
const BoardSquare = memo(function BoardSquare({
  sq, piece, isSelected, isLegal, isHintFrom, isHintTo, isCheck,
  isLastMoveFrom, isLastMoveTo, isPremoveFrom, isPremoveTo,
  isDragTarget, isDragFrom, onPointerDown, onContextMenu,
  squareBg, th,
}: {
  sq: Square; piece: { type: PieceSymbol; color: "w" | "b" } | null;
  isSelected: boolean; isLegal: boolean; isHintFrom: boolean; isHintTo: boolean;
  isCheck: boolean; isLastMoveFrom: boolean; isLastMoveTo: boolean;
  isPremoveFrom: boolean; isPremoveTo: boolean;
  isDragTarget: boolean; isDragFrom: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  squareBg: string; th: ThemeConfig;
}) {
  return (
    <div
      data-square={sq}
      className="relative cursor-pointer select-none touch-none"
      style={{ backgroundColor: squareBg, aspectRatio: "1" }}
      onPointerDown={onPointerDown}
      onContextMenu={onContextMenu}
    >
      {/* Last move highlight — rendered first so other overlays sit on top */}
      {(isLastMoveFrom || isLastMoveTo) && !isSelected && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: th.lastMoveBg,
            border: `1.5px solid ${th.lastMoveBorder}`,
            opacity: isLastMoveTo ? 1 : 0.75,
          }}
        />
      )}

      {/* Pre-move highlight (Chess.com style crimson tint) */}
      {(isPremoveFrom || isPremoveTo) && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: "rgba(244, 63, 94, 0.42)",
            border: "1.5px solid rgba(244, 63, 94, 0.85)",
          }}
        />
      )}

      {/* Selection / check / hint overlays */}
      {isSelected && <div className="absolute inset-0 pointer-events-none" style={{ background: th.selectedBg, border: `1.5px solid ${th.selectedBorder}` }} />}
      {isCheck && <div className="absolute inset-0 pointer-events-none animate-pulse" style={{ background: th.checkBg, border: `2px solid ${th.checkBorder}` }} />}
      {isHintFrom && <div className="absolute inset-0 pointer-events-none" style={{ background: th.hintFrom, border: `1.5px solid rgba(255,200,0,0.6)` }} />}
      {isHintTo && <div className="absolute inset-0 pointer-events-none" style={{ background: th.hintTo, border: `1px solid rgba(255,200,0,0.4)` }} />}
      {isDragTarget && !isSelected && <div className="absolute inset-0 pointer-events-none" style={{ background: th.selectedBg }} />}

      {/* Legal move dot */}
      {isLegal && !piece && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-[30%] h-[30%] rounded-full" style={{ backgroundColor: th.legalDot }} />
        </div>
      )}
      {/* Legal capture ring */}
      {isLegal && piece && (
        <div className="absolute inset-0 pointer-events-none" style={{ border: `3px solid ${th.legalCapture}` }} />
      )}

      {/* Piece */}
      {piece && (
        <div
          className={`absolute inset-[4%] select-none pointer-events-none transition-transform duration-150 ease-out ${
            isSelected ? "scale-110 -translate-y-0.5" : isLastMoveTo ? "scale-[1.03]" : ""
          }`}
          style={{ opacity: isDragFrom ? 0.25 : 1, transition: "opacity 0.08s, transform 0.15s ease-out" }}
        >
          <PieceSVG type={piece.type} color={piece.color} th={th} />
        </div>
      )}
    </div>
  );
});

// ─── Review snapshot type ────────────────────────────────────────────────────
interface ReviewSnap {
  fen: string;          // board position after this move
  san: string;          // move in SAN notation
  moveFrom: Square;     // squares for last-move highlight
  moveTo: Square;
  capturedBy: "w" | "b" | null;
  captured: PieceSymbol | null;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export interface MonixChessProps {
  embeddedInChessApp?: boolean;
  onOpenDashboard?: () => void;
  playerUid?: string;
  playerDisplayName?: string;
  launchRequest?: { mode: "online" | "pve" | "pvp"; timeControl?: TimeControl; nonce: number } | null;
  challengeTargetRequest?: { friend: FriendPresence; nonce: number } | null;
  acceptedMatchRequest?: { matchId: string; nonce: number } | null;
}

function getOrCreateGuestId(fallbackUid: string): string {
  if (typeof localStorage === "undefined") return fallbackUid;
  const existing = localStorage.getItem("monix_chess_guest_id");
  if (existing) return existing;
  const created = fallbackUid === "user_monish"
    ? `guest_${Math.random().toString(36).slice(2, 8)}`
    : fallbackUid;
  try {
    localStorage.setItem("monix_chess_guest_id", created);
  } catch {}
  return created;
}

export default function MonixChess({
  embeddedInChessApp = false,
  onOpenDashboard,
  playerUid = "user_monish",
  playerDisplayName = "Monish",
  launchRequest = null,
  challengeTargetRequest = null,
  acceptedMatchRequest = null,
}: MonixChessProps = {}) {
  const { themeMode: theme, setThemeMode: setTheme } = useChessTheme();
  const { user, profile, authState, isConfigured: isFirebaseConfigured, initialize: initializeAuth } = useChessAuth();
  const [showProfileModal, setShowProfileModal] = useState(false);

  useEffect(() => {
    const unsub = initializeAuth();
    return unsub;
  }, [initializeAuth]);

  const guestUid = useMemo(() => getOrCreateGuestId(playerUid), [playerUid]);
  const activeIdentity: ChessUserIdentity = useMemo(() => {
    if (authState === "authenticated" && profile) {
      return {
        id: profile.uid,
        name: profile.displayName || profile.username,
        avatar: profile.customAvatarUrl || profile.photoURL || undefined,
        rating: profile.ratings?.rapid ?? 0,
      };
    }
    if (user) {
      return {
        id: user.uid,
        name: user.displayName || playerDisplayName,
        avatar: user.photoURL || undefined,
        rating: 0,
      };
    }
    return {
      id: guestUid,
      name: playerDisplayName,
      rating: 0,
    };
  }, [authState, profile, user, guestUid, playerDisplayName]);

  useEffect(() => {
    if (authState === "authenticated" && profile?.uid) {
      getChessPresenceService().setActiveUser?.(profile.uid);
    }
  }, [authState, profile?.uid]);

  const th = theme === "dark" ? DARK_THEME : LIGHT_THEME;

  const chessRef = useRef(new Chess());
  const chess = chessRef.current;
  const [boardKey, setBoardKey] = useState(0); // trigger re-renders efficiently
  const [selected, setSelected] = useState<Square | null>(null);
  const [legalMoves, setLegalMoves] = useState<Square[]>([]);
  const [hint, setHint] = useState<{ from: Square; to: Square } | null>(null);
  const [moveHistory, setMoveHistory] = useState<string[]>([]);
  const [captured, setCaptured] = useState<{ w: PieceSymbol[]; b: PieceSymbol[] }>({ w: [], b: [] });
  const [checkSquare, setCheckSquare] = useState<Square | null>(null);
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const [dragOver, setDragOver] = useState<Square | null>(null);
  const [premove, setPremove] = useState<{ from: Square; to: Square; promotion?: PieceSymbol } | null>(null);
  const premoveRef = useRef<{ from: Square; to: Square; promotion?: PieceSymbol } | null>(null);
  const [premoveSelected, setPremoveSelected] = useState<Square | null>(null);
  const [pointerDrag, setPointerDrag] = useState<{
    from: Square;
    piece: { type: PieceSymbol; color: "w" | "b" };
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    active: boolean;
    isPremove: boolean;
  } | null>(null);
  const [promotionPending, setPromotionPending] = useState<{ from: Square; to: Square } | null>(null);
  const [showCheckWarning, setShowCheckWarning] = useState(false);
  const [logExpanded, setLogExpanded] = useState(false);
  const mobileHistoryRef = useRef<HTMLDivElement>(null);
  const desktopHistoryRef = useRef<HTMLDivElement>(null);
  const reviewListRef = useRef<HTMLDivElement>(null);
  const aiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiWorker = useRef<Worker | null>(null);

  // ── Online Social, Challenge & Multiplayer State ─────────────────────────
  const challengeService = useMemo(() => getChessChallengeService(), [authState]);
  const multiplayerService = useMemo(() => getChessMultiplayerService(), [authState]);
  const matchmakingService = useMemo(() => getChessMatchmakingService(), [authState]);
  const notificationService = useMemo(() => getChessNotificationService(), [authState]);
  const autoConfirmSentRef = useRef<Set<string>>(new Set());

  const [showFriendsPanel, setShowFriendsPanel] = useState(false);
  const [challengeTarget, setChallengeTarget] = useState<FriendPresence | null>(null);
  const [isSendingChallenge, setIsSendingChallenge] = useState(false);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const [outgoingChallenge, setOutgoingChallenge] = useState<ChessChallenge | null>(null);
  const [isCancellingChallenge, setIsCancellingChallenge] = useState(false);
  const [incomingChallenge, setIncomingChallenge] = useState<ChessChallenge | null>(null);
  const [isRespondingChallenge, setIsRespondingChallenge] = useState(false);
  const [incomingError, setIncomingError] = useState<string | null>(null);

  const [onlineTimeControl, setOnlineTimeControl] = useState<TimeControl>("10m");
  const [isSearchingQueue, setIsSearchingQueue] = useState(false);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [activeMatch, setActiveMatch] = useState<ChessMatch | null>(null);
  const activeMatchRef = useRef<ChessMatch | null>(null);
  const activeMatchIdRef = useRef<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"resign" | "leave" | "draw" | null>(null);
  const [matchNotice, setMatchNotice] = useState<string | null>(null);
  const [myLatencyMs, setMyLatencyMs] = useState<number | null>(null);
  const [myLastHeartbeatAt, setMyLastHeartbeatAt] = useState<number | null>(null);
  const [isBrowserOffline, setIsBrowserOffline] = useState<boolean>(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const myDisconnectedAtRef = useRef<number | null>(null);
  const [notifications, setNotifications] = useState<ChessNotification[]>([]);
  const [rematchSentChallenge, setRematchSentChallenge] = useState<ChessChallenge | null>(null);
  const prevOppConnectedRef = useRef<boolean | null>(null);
  const prevDrawOfferRef = useRef<PlayerColor | null>(null);
  const prevNotifiedPlyRef = useRef<number>(-1);
  const [showReadyOverlay, setShowReadyOverlay] = useState(false);
  const [isSubmittingMove, setIsSubmittingMove] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [heartbeatTick, setHeartbeatTick] = useState(0);
  const timeoutClaimedRef = useRef<string | null>(null);

  // ── Last-move highlighting ────────────────────────────────────────────────
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);

  // ── Post-game review state ──────────────────────────────────────────────
  // Full snapshot captured the moment the game ends
  const [reviewSnaps, setReviewSnaps] = useState<ReviewSnap[]>([]);
  // -1 = before any move (initial position); 0..n-1 = after snap[i]
  const [reviewIdx, setReviewIdx] = useState(-1);
  const reviewInitialFen = useRef<string>("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");

  useEffect(() => {
    return () => {
      if (aiWorker.current) aiWorker.current.terminate();
    };
  }, []);

  // Timers (seconds)
  const [timers, setTimers] = useState({ w: 600, b: 600 }); // 10 min each
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const matchStartTimeRef = useRef<number>(Date.now());
  const isMatchRecordedRef = useRef<boolean>(false);

  const [gameState, setGameState] = useState<GameState>({
    phase: "setup",
    mode: "pve",
    playerColor: "w",
    diffIdx: 0,
    winner: null,
    endReason: null,
  });

  const buildReviewSnaps = useCallback(() => {
    const verboseHistory = chess.history({ verbose: true });
    const snaps: ReviewSnap[] = [];
    const replayGame = new Chess();
    for (const m of verboseHistory) {
      replayGame.move(m);
      snaps.push({
        fen: replayGame.fen(),
        san: m.san,
        moveFrom: m.from as Square,
        moveTo: m.to as Square,
        capturedBy: m.captured ? (m.color as "w" | "b") : null,
        captured: m.captured ? (m.captured as PieceSymbol) : null,
      });
    }
    setReviewSnaps(snaps);
    setReviewIdx(snaps.length - 1);
  }, [chess]);

  const recordMatch = useCallback(
    (termination: ChessTermination, winnerStr: string | null) => {
      if (isMatchRecordedRef.current) return;
      isMatchRecordedRef.current = true;

      const moves = chess.history();
      const finalFen = chess.fen();
      const now = Date.now();
      const matchId = `match_${matchStartTimeRef.current}_${Math.random().toString(36).slice(2, 8)}`;

      const isPlayerWhite = gameState.playerColor === "w";
      const diff = DIFFICULTIES[gameState.diffIdx];
      const aiRating = [1100, 1300, 1500, 1700, 1900, 2100, 2300, 2500, 2700][gameState.diffIdx] || 1500;

      const playerInfo: ChessPlayerInfo = {
        uid: activeIdentity.id,
        displayName: activeIdentity.name,
        avatarUrl: activeIdentity.avatar,
        rating: activeIdentity.rating || 1200,
      };

      const oppInfo: ChessPlayerInfo =
        gameState.mode === "pve"
          ? {
              uid: `ai_${diff.name.toLowerCase()}`,
              displayName: `${diff.name} AI`,
              rating: aiRating,
            }
          : {
              uid: "local_opponent",
              displayName: "Player 2",
              rating: 1200,
            };

      const white = isPlayerWhite ? playerInfo : oppInfo;
      const black = isPlayerWhite ? oppInfo : playerInfo;

      let result: ChessGameResult = "1/2-1/2";
      let winner: ChessWinner = "draw";
      if (winnerStr === "WHITE") {
        result = "1-0";
        winner = "white";
      } else if (winnerStr === "BLACK") {
        result = "0-1";
        winner = "black";
      }

      ChessMatchService.recordCompletedMatch({
        id: matchId,
        white,
        black,
        result,
        winner,
        termination,
        timeControl: {
          initialSeconds: 600,
          incrementSeconds: 0,
          name: "10 min | Rapid",
        },
        moves,
        finalFen,
        rated: true,
        mode: gameState.mode,
        difficulty: gameState.mode === "pve" ? diff.name : undefined,
        startedAt: matchStartTimeRef.current || (now - 600000),
        endedAt: now,
        participants: [white.uid, black.uid],
        idempotencyKey: `idemp_${matchId}`,
      }).catch((err) => console.error("[Chess] Failed to record match:", err));
    },
    [chess, gameState.playerColor, gameState.diffIdx, gameState.mode, activeIdentity]
  );

  const recordedOnlineMatchIdsRef = useRef<Set<string>>(new Set());

  const recordOnlineMatch = useCallback((match: ChessMatch) => {
    if (!match?.id || recordedOnlineMatchIdsRef.current.has(match.id)) return;
    recordedOnlineMatchIdsRef.current.add(match.id);

    let result: ChessGameResult = "1/2-1/2";
    let winner: ChessWinner = "draw";
    if (match.winner === "w") {
      result = "1-0";
      winner = "white";
    } else if (match.winner === "b") {
      result = "0-1";
      winner = "black";
    }

    const terminationMap: Record<string, ChessTermination> = {
      checkmate: "checkmate",
      stalemate: "stalemate",
      timeout: "timeout",
      resign: "resignation",
      resignation: "resignation",
      agreement: "draw",
    };
    const termination: ChessTermination =
      (match.endReason && terminationMap[match.endReason]) || "draw";

    const tcDesc = TIME_CONTROL_DESCRIPTIONS[match.timeControl];
    ChessMatchService.recordCompletedMatch({
      id: match.id,
      white: {
        uid: match.whitePlayer.id,
        displayName: match.whitePlayer.name,
        avatarUrl: match.whitePlayer.avatar,
        rating: match.whitePlayer.rating || 1500,
      },
      black: {
        uid: match.blackPlayer.id,
        displayName: match.blackPlayer.name,
        avatarUrl: match.blackPlayer.avatar,
        rating: match.blackPlayer.rating || 1500,
      },
      result,
      winner,
      termination,
      timeControl: {
        initialSeconds: match.timeControlSeconds || 600,
        incrementSeconds: 0,
        name: tcDesc ? `${tcDesc.label} | ${tcDesc.mode}` : "10 min | Rapid",
      },
      moves: match.moves || [],
      finalFen: match.fen,
      rated: true,
      mode: "online",
      startedAt: match.startedAt || match.createdAt || Date.now(),
      endedAt: match.completedAt || Date.now(),
      participants: match.participants || [match.whitePlayer.id, match.blackPlayer.id],
      idempotencyKey: `online_${match.id}`,
    }).catch((err) => {
      recordedOnlineMatchIdsRef.current.delete(match.id);
      console.error("[Chess] Failed to record online match:", err);
    });
  }, []);

  // ── Derived ────────────────────────────────────────────────────────────────
  const diff = DIFFICULTIES[gameState.diffIdx];
  const isFlipped = (gameState.mode === "pve" && gameState.playerColor === "b") || (gameState.mode === "online" && gameState.playerColor === "b");
  const files = isFlipped ? ["h","g","f","e","d","c","b","a"] : ["a","b","c","d","e","f","g","h"];
  const ranks = isFlipped ? [1,2,3,4,5,6,7,8] : [8,7,6,5,4,3,2,1];
  const currentTurn = chess.turn();

  // Board to display during review (derived, not stored as state)
  const reviewBoard = useMemo(() => {
    if (gameState.phase !== "review") return null;
    const fen = reviewIdx < 0 ? reviewInitialFen.current : reviewSnaps[reviewIdx]?.fen;
    if (!fen) return null;
    try { return new Chess(fen).board(); } catch { return null; }
  }, [gameState.phase, reviewIdx, reviewSnaps]);

  // ── Sync after every chess mutation ────────────────────────────────────────
  // lm = last move {from, to} to highlight; pass null to clear, undefined to keep existing
  const syncBoard = useCallback((lm?: { from: Square; to: Square } | null) => {
    const h = chess.history({ verbose: true });
    const cap: { w: PieceSymbol[]; b: PieceSymbol[] } = { w: [], b: [] };
    h.forEach((m) => { if (m.captured) { if (m.color === "w") cap.w.push(m.captured as PieceSymbol); else cap.b.push(m.captured as PieceSymbol); } });
    setCaptured(cap);
    setMoveHistory(chess.history());
    setBoardKey((k) => k + 1);
    if (lm !== undefined) setLastMove(lm);

    if (chess.inCheck()) {
      const turn = chess.turn();
      const b = chess.board();
      outer: for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = b[r][c];
          if (p?.type === "k" && p.color === turn) {
            setCheckSquare((String.fromCharCode(97 + c) + (8 - r)) as Square);
            setShowCheckWarning(true);
            setTimeout(() => setShowCheckWarning(false), 2000);
            break outer;
          }
        }
      }
    } else {
      setCheckSquare(null);
    }
  }, [chess]);

  useEffect(() => {
    void syncServerTimeOffset();
    if (typeof window === "undefined") return;
    const onOffline = () => {
      myDisconnectedAtRef.current = getServerNowMs();
      setIsBrowserOffline(true);
    };
    const onOnline = () => {
      myDisconnectedAtRef.current = null;
      setIsBrowserOffline(false);
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  useEffect(() => {
    activeMatchRef.current = activeMatch;
    activeMatchIdRef.current = activeMatchId;
  }, [activeMatch, activeMatchId]);

  useEffect(() => {
    if (authState !== "authenticated" || !activeIdentity.id) {
      setNotifications([]);
      return;
    }
    return notificationService.subscribeUserNotifications(activeIdentity.id, setNotifications);
  }, [authState, activeIdentity.id, notificationService]);

  // ── Timer tick (PvE/PvP local countdown & Online authoritative clock) ──────
  useEffect(() => {
    if (gameState.phase !== "playing") {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      return;
    }

    if (gameState.mode === "online") {
      timerIntervalRef.current = setInterval(() => {
        const cur = activeMatchRef.current;
        if (!cur || cur.status !== "IN_PROGRESS") return;
        const now = getServerNowMs();
        const { whiteMs: wMs, blackMs: bMs } = computeLiveClocks(cur, now);
        setTimers({ w: Math.ceil(wMs / 1000), b: Math.ceil(bMs / 1000) });

        const oppColor: PlayerColor = cur.whitePlayer.id === activeIdentity.id ? "b" : "w";
        const oppMs = oppColor === "w" ? wMs : bMs;
        const claimKey = `${cur.id}:${cur.moves.length}`;
        if (oppMs <= 0 && timeoutClaimedRef.current !== claimKey) {
          timeoutClaimedRef.current = claimKey;
          void multiplayerService.claimTimeout(cur.id, activeIdentity.id).catch(() => {});
        }
      }, 200);
      return () => { if (timerIntervalRef.current) clearInterval(timerIntervalRef.current); };
    }

    timerIntervalRef.current = setInterval(() => {
      setTimers((t) => {
        const side = currentTurn;
        return { ...t, [side]: Math.max(0, t[side] - 1) };
      });
    }, 1000);
    return () => { if (timerIntervalRef.current) clearInterval(timerIntervalRef.current); };
  }, [gameState.phase, gameState.mode, currentTurn, activeIdentity.id, multiplayerService]);

  // Separate effect handles local timeout game-over cleanly (never inside setState updater!)
  useEffect(() => {
    if (gameState.phase !== "playing" || gameState.mode === "online") return;
    if (timers.w <= 0 || timers.b <= 0) {
      const winnerStr = timers.w <= 0 ? "BLACK" : "WHITE";
      buildReviewSnaps();
      setGameState((gs) => ({ ...gs, phase: "over", winner: winnerStr, endReason: "timeout" }));
      recordMatch("timeout", winnerStr);
    }
  }, [timers.w, timers.b, gameState.phase, gameState.mode, buildReviewSnaps, recordMatch]);

  // ── Online Match Recovery on Auth / Mount ──────────────────────────────────
  useEffect(() => {
    if (authState !== "authenticated" || !activeIdentity.id) return;
    let cancelled = false;
    void multiplayerService.getActiveMatchForUser(activeIdentity.id).then((found) => {
      if (cancelled || !found) return;
      const myColor: PlayerColor = found.whitePlayer.id === activeIdentity.id ? "w" : "b";
      setActiveMatchId(found.id);
      setActiveMatch(found);
      setShowReadyOverlay(found.status === "WAITING_FOR_PLAYERS" || found.status === "READY");
      setGameState((gs) => ({
        ...gs,
        mode: "online",
        playerColor: myColor,
        phase: found.status === "IN_PROGRESS" ? "playing" : gs.phase,
      }));
    });
    return () => { cancelled = true; };
  }, [authState, activeIdentity.id, multiplayerService]);

  // Keep premoveRef in sync
  useEffect(() => {
    premoveRef.current = premove;
  }, [premove]);

  // ── Single Active Match `onSnapshot` Subscription ──────────────────────────
  useEffect(() => {
    if (!activeMatchId) return;
    prevNotifiedPlyRef.current = -1;
    const unsub = multiplayerService.subscribeMatch(activeMatchId, (match) => {
      if (!match) return;
      if (!shouldAcceptMatchSnapshot(activeMatchRef.current, match)) {
        return;
      }
      activeMatchRef.current = match;
      setActiveMatch(match);

      const isWhite = match.whitePlayer.id === activeIdentity.id;
      const myColor: PlayerColor = isWhite ? "w" : "b";
      const oppPlayer = isWhite ? match.blackPlayer : match.whitePlayer;

      // Notify on opponent's new move inside unified notification centre
      if (
        match.status === "IN_PROGRESS" &&
        match.moves.length > 0 &&
        match.currentTurn === myColor &&
        prevNotifiedPlyRef.current !== -1 &&
        match.moves.length > prevNotifiedPlyRef.current
      ) {
        const lastSan = match.moves[match.moves.length - 1];
        notificationService.pushLocalNotification({
          dedupKey: `opp_move_${match.id}_${match.moves.length}_${activeIdentity.id}`,
          recipientId: activeIdentity.id,
          senderId: oppPlayer.id,
          senderName: oppPlayer.name,
          type: "opponent_move",
          text: `${oppPlayer.name} played ${lastSan}`,
          matchId: match.id,
        });
      }
      prevNotifiedPlyRef.current = match.moves.length;

      // Fast incremental board rehydration (avoids O(N) full PGN replay on every move)
      let boardChanged = true;
      try {
        const currentLen = chessRef.current.history().length;
        const incomingMoves = match.moves || [];
        if (incomingMoves.length === currentLen && chessRef.current.fen() === match.fen) {
          boardChanged = false;
        } else if (incomingMoves.length === currentLen + 1) {
          const applied = chessRef.current.move(incomingMoves[incomingMoves.length - 1]);
          if (!applied || chessRef.current.fen() !== match.fen) {
            chessRef.current.load(match.fen);
          }
        } else {
          chessRef.current.load(match.fen);
        }
      } catch {
        try { chessRef.current.load(match.fen); } catch {}
      }

      const lm = match.lastMove
        ? { from: match.lastMove.from as Square, to: match.lastMove.to as Square }
        : null;
      if (boardChanged) {
        syncBoard(lm);
      }
      setTimers({
        w: Math.ceil(match.whiteTimeRemainingMs / 1000),
        b: Math.ceil(match.blackTimeRemainingMs / 1000),
      });

      if (match.status === "WAITING_FOR_PLAYERS" || match.status === "READY") {
        // Auto-confirm readiness like Chess.com so accepted challenges start immediately
        const myPlayerObj = isWhite ? match.whitePlayer : match.blackPlayer;
        if (!myPlayerObj.confirmed && !autoConfirmSentRef.current.has(`${match.id}:${activeIdentity.id}`)) {
          autoConfirmSentRef.current.add(`${match.id}:${activeIdentity.id}`);
          void challengeService.confirmMatchReady(match.id, activeIdentity.id).catch(() => {
            autoConfirmSentRef.current.delete(`${match.id}:${activeIdentity.id}`);
            setShowReadyOverlay(true);
          });
        } else {
          setShowReadyOverlay(true);
        }
      } else if (match.status === "IN_PROGRESS") {
        setShowReadyOverlay(false);
        setGameState((gs) => ({
          ...gs,
          mode: "online",
          playerColor: myColor,
          phase: "playing",
          winner: null,
          endReason: null,
        }));

        // Execute queued Pre-Move immediately if it is now our turn and legal
        if (match.currentTurn === myColor && premoveRef.current) {
          const pm = premoveRef.current;
          premoveRef.current = null;
          setPremove(null);
          setPremoveSelected(null);

          const pieceOnFrom = chessRef.current.get(pm.from);
          const autoPromo =
            pm.promotion ||
            (pieceOnFrom?.type === "p" &&
            ((pieceOnFrom.color === "w" && pm.to[1] === "8") ||
              (pieceOnFrom.color === "b" && pm.to[1] === "1"))
              ? ("q" as PieceSymbol)
              : undefined);

          try {
            const testGame = new Chess(match.fen);
            const moved = testGame.move({ from: pm.from, to: pm.to, promotion: autoPromo });
            if (moved) {
              chessRef.current.move({ from: pm.from, to: pm.to, promotion: autoPromo });
              syncBoard({ from: pm.from, to: pm.to });
              void multiplayerService
                .submitMove({
                  matchId: match.id,
                  from: pm.from,
                  to: pm.to,
                  promotion: autoPromo,
                  expectedPly: match.moves.length,
                  playerId: activeIdentity.id,
                })
                .catch(() => {
                  try {
                    chessRef.current.load(match.fen);
                    syncBoard(lm);
                  } catch {}
                });
            }
          } catch {
            // Pre-move became illegal in new position; ignore cleanly
          }
        }
      } else if (match.status === "COMPLETED" || match.status === "ABORTED") {
        setShowReadyOverlay(false);
        setPremove(null);
        premoveRef.current = null;
        multiplayerService.setActiveMatchId(null);
        if (match.status === "COMPLETED") {
          recordOnlineMatch(match);
        }
        buildReviewSnaps();
        const winnerStr =
          match.status === "ABORTED"
            ? null
            : match.winner === "w"
              ? "WHITE"
              : match.winner === "b"
                ? "BLACK"
                : null;
        const reason: GameState["endReason"] =
          match.status === "ABORTED" || match.endReason === "aborted"
            ? "aborted"
            : match.endReason === "checkmate"
              ? "checkmate"
              : match.endReason === "stalemate"
                ? "stalemate"
                : match.endReason === "timeout"
                  ? "timeout"
                  : match.endReason === "resignation" || match.endReason === "resign"
                    ? "resign"
                    : match.endReason === "forfeit"
                      ? "forfeit"
                      : match.endReason === "abandonment"
                        ? "abandonment"
                        : "draw";

        const termText =
          reason === "aborted"
            ? "Match aborted due to simultaneous disconnection (0 EPA)."
            : reason === "resign"
              ? `${match.resignedBy === activeIdentity.id ? "You resigned" : `${oppPlayer.name} resigned`}`
              : reason === "timeout"
                ? "Match ended on time"
                : reason === "abandonment" || reason === "forfeit"
                  ? "Match forfeited due to walkout/abandonment"
                  : reason === "checkmate"
                    ? "Checkmate!"
                    : "Match ended in a draw";

        void notificationService.sendNotification({
          dedupKey: `completed_${match.id}_${activeIdentity.id}`,
          recipientId: activeIdentity.id,
          senderId: oppPlayer.id,
          senderName: oppPlayer.name,
          type:
            reason === "resign"
              ? "opponent_resigned"
              : reason === "timeout"
                ? "match_timeout"
                : reason === "abandonment" || reason === "forfeit"
                  ? "match_abandonment"
                  : "match_completed",
          text: termText,
          matchId: match.id,
        });

        setConfirmAction(null);
        setGameState((gs) => ({
          ...gs,
          mode: "online",
          playerColor: myColor,
          phase: gs.phase === "review" ? "review" : "over",
          winner: winnerStr,
          endReason: reason,
          resignedBy: match.resignedBy,
          forfeitedBy: match.forfeitedBy,
        }));
      }
    });
    return unsub;
  }, [activeMatchId, activeIdentity.id, challengeService, multiplayerService, notificationService, syncBoard, buildReviewSnaps, recordOnlineMatch]);

  // ── Online Challenges Subscription (only when authenticated) ───────────────
  useEffect(() => {
    if (authState !== "authenticated" || !activeIdentity.id) {
      setIncomingChallenge(null);
      setOutgoingChallenge(null);
      return;
    }
    const unsub = challengeService.subscribeUserChallenges(activeIdentity.id, (challenges) => {
      const now = Date.now();
      const pendingIn = challenges.find(
        (c) => c.recipientId === activeIdentity.id && c.status === "PENDING" && c.expiresAt > now
      );
      setIncomingChallenge(pendingIn || null);
      if (pendingIn) {
        void notificationService.sendNotification({
          dedupKey: `chal_${pendingIn.id}_${activeIdentity.id}`,
          recipientId: activeIdentity.id,
          senderId: pendingIn.challengerId,
          senderName: pendingIn.challengerName,
          type: pendingIn.isRematch ? "rematch_requested" : "challenge_received",
          text: pendingIn.isRematch
            ? `${pendingIn.challengerName} requested a rematch (${pendingIn.timeControl})`
            : `${pendingIn.challengerName} challenged you (${pendingIn.timeControl})`,
          challengeId: pendingIn.id,
        });
      }

      const latestOut = challenges.find(
        (c) =>
          c.challengerId === activeIdentity.id &&
          (c.status === "PENDING" ||
            (c.status === "ACCEPTED" && c.resolvedAt && now - c.resolvedAt < 90_000))
      );
      if (latestOut) {
        if (latestOut.status === "PENDING") {
          if (!latestOut.isRematch) setOutgoingChallenge(latestOut);
        } else if (
          latestOut.status === "ACCEPTED" &&
          latestOut.matchId &&
          activeMatchIdRef.current !== latestOut.matchId
        ) {
          void multiplayerService.getActiveMatchForUser(activeIdentity.id).then((activeM) => {
            if (activeM && activeM.id === latestOut.matchId) {
              setRematchSentChallenge(null);
              setOutgoingChallenge(null);
              multiplayerService.setActiveMatchId(latestOut.matchId!);
              setActiveMatchId(latestOut.matchId!);
              setShowReadyOverlay(true);
            }
          });
        }
      }
    });
    return unsub;
  }, [authState, activeIdentity.id, challengeService, multiplayerService, notificationService]);

  // ── Matchmaking Ticket Subscription ─────────────────────────────────────────
  useEffect(() => {
    if (!isSearchingQueue) return;
    const unsub = matchmakingService.subscribeTicket(activeIdentity.id, (ticket) => {
      if (ticket && ticket.status === "MATCHED" && ticket.matchId) {
        setIsSearchingQueue(false);
        multiplayerService.setActiveMatchId(ticket.matchId);
        setActiveMatchId(ticket.matchId);
        setShowReadyOverlay(true);
      }
    });
    return () => {
      unsub();
    };
  }, [isSearchingQueue, activeIdentity.id, matchmakingService, multiplayerService]);

  // ── Throttled Heartbeat + Ping Telemetry + Pagehide Disconnect (every 15s) ─
  useEffect(() => {
    if (gameState.mode !== "online" || gameState.phase !== "playing" || !activeMatch) return;
    const role: PlayerColor = activeMatch.whitePlayer.id === activeIdentity.id ? "w" : "b";
    const matchId = activeMatch.id;

    const pushHeartbeat = async () => {
      const t0 = performance.now();
      await multiplayerService.sendHeartbeat(matchId, activeIdentity.id, role, {
        latencyMs: myLatencyMs ?? undefined,
      });
      const rtt = Math.max(1, Math.round(performance.now() - t0));
      setMyLatencyMs(rtt);
      setMyLastHeartbeatAt(getServerNowMs());
    };

    void pushHeartbeat();
    const interval = setInterval(() => {
      void pushHeartbeat();
      setHeartbeatTick((t) => t + 1);
    }, 15_000);

    const handlePageHide = () => {
      void multiplayerService.markDisconnected(matchId, activeIdentity.id, role);
    };
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      clearInterval(interval);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
    };
  }, [gameState.mode, gameState.phase, activeMatch?.id, activeIdentity.id, multiplayerService]);

  // ── Live Connection & Draw Event Notifications + 60s Disconnection Grace ─
  useEffect(() => {
    if (gameState.mode !== "online" || gameState.phase !== "playing" || !activeMatch) {
      prevOppConnectedRef.current = null;
      prevDrawOfferRef.current = null;
      return;
    }

    const now = getServerNowMs();
    const isWhite = activeMatch.whitePlayer.id === activeIdentity.id;
    const myColor: PlayerColor = isWhite ? "w" : "b";
    const oppPlayer = isWhite ? activeMatch.blackPlayer : activeMatch.whitePlayer;
    const oppName = oppPlayer.name;
    const myConnected = isWhite ? activeMatch.whiteConnected : activeMatch.blackConnected;
    const myLastHb = isWhite ? activeMatch.whiteLastHeartbeat : activeMatch.blackLastHeartbeat;
    const myDisconnAt = isWhite ? activeMatch.whiteDisconnectedAt : activeMatch.blackDisconnectedAt;
    const oppConnected = isWhite ? activeMatch.blackConnected : activeMatch.whiteConnected;
    const oppLastHb = isWhite ? activeMatch.blackLastHeartbeat : activeMatch.whiteLastHeartbeat;
    const oppDisconnAt = isWhite ? activeMatch.blackDisconnectedAt : activeMatch.whiteDisconnectedAt;
    const oppLatency = isWhite ? activeMatch.blackLatencyMs : activeMatch.whiteLatencyMs;

    const isOppDisconnected =
      oppConnected === false ||
      (typeof oppLastHb === "number" && now - oppLastHb > HEARTBEAT_STALE_THRESHOLD_MS);
    const isMeDisconnected =
      isBrowserOffline ||
      myConnected === false ||
      (typeof myLastHb === "number" && now - myLastHb > HEARTBEAT_STALE_THRESHOLD_MS);

    if (prevOppConnectedRef.current === null) {
      prevOppConnectedRef.current = !isOppDisconnected;
      if (!isOppDisconnected) {
        setMatchNotice(`${oppName} connected`);
        setTimeout(() => setMatchNotice(null), 3000);
      }
    } else if (prevOppConnectedRef.current && isOppDisconnected) {
      prevOppConnectedRef.current = false;
      setMatchNotice(`${oppName} disconnected — 15s recovery countdown active`);
      void notificationService.sendNotification({
        dedupKey: `opp_disc_${activeMatch.id}_${oppDisconnAt || Math.floor(now / 15000)}`,
        recipientId: activeIdentity.id,
        senderId: oppPlayer.id,
        senderName: oppName,
        type: "recovery_countdown",
        text: `${oppName} lost connection — 15s recovery countdown started.`,
        matchId: activeMatch.id,
      });
    } else if (!prevOppConnectedRef.current && !isOppDisconnected) {
      prevOppConnectedRef.current = true;
      setMatchNotice(`${oppName} reconnected`);
      setTimeout(() => setMatchNotice(null), 3500);
      void notificationService.sendNotification({
        dedupKey: `opp_reconn_${activeMatch.id}_${Math.floor(now / 15000)}`,
        recipientId: activeIdentity.id,
        senderId: oppPlayer.id,
        senderName: oppName,
        type: "opponent_reconnected",
        text: `${oppName} reconnected to the match.`,
        matchId: activeMatch.id,
      });
    }

    if (typeof oppLatency === "number" && oppLatency >= 350) {
      void notificationService.sendNotification({
        dedupKey: `opp_unstable_${activeMatch.id}_${Math.floor(now / 60000)}`,
        recipientId: activeIdentity.id,
        senderId: oppPlayer.id,
        senderName: oppName,
        type: "connection_unstable",
        text: `${oppName} has high latency (${oppLatency} ms).`,
        matchId: activeMatch.id,
      });
    }

    // Draw offer / decline notifications
    if (!prevDrawOfferRef.current && activeMatch.drawOffer && activeMatch.drawOffer !== myColor) {
      void notificationService.sendNotification({
        dedupKey: `draw_offer_${activeMatch.id}_${activeMatch.moves.length}`,
        recipientId: activeIdentity.id,
        senderId: oppPlayer.id,
        senderName: oppName,
        type: "draw_offered",
        text: `${oppName} offered a draw.`,
        matchId: activeMatch.id,
      });
    } else if (prevDrawOfferRef.current && !activeMatch.drawOffer && activeMatch.status === "IN_PROGRESS") {
      if (prevDrawOfferRef.current === myColor) {
        setMatchNotice(`${oppName} declined your draw offer`);
        setTimeout(() => setMatchNotice(null), 3500);
        void notificationService.sendNotification({
          dedupKey: `draw_declined_${activeMatch.id}_${activeMatch.moves.length}`,
          recipientId: activeIdentity.id,
          senderId: oppPlayer.id,
          senderName: oppName,
          type: "draw_declined",
          text: `${oppName} declined your draw offer.`,
          matchId: activeMatch.id,
        });
      }
    }
    prevDrawOfferRef.current = activeMatch.drawOffer ?? null;

    // Simultaneous disconnection check -> mutual abort (0 EPA / 0 Elo)
    const oppRefTime =
      oppDisconnAt ??
      (oppLastHb ? oppLastHb + HEARTBEAT_STALE_THRESHOLD_MS : undefined);
    const myRefTime =
      myDisconnAt ??
      myDisconnectedAtRef.current ??
      (myLastHb ? myLastHb + HEARTBEAT_STALE_THRESHOLD_MS : undefined);
    if (
      isOppDisconnected &&
      isMeDisconnected &&
      oppRefTime &&
      myRefTime &&
      now - oppRefTime >= DISCONNECT_RECOVERY_WINDOW_MS &&
      now - myRefTime >= DISCONNECT_RECOVERY_WINDOW_MS
    ) {
      void multiplayerService
        .abortMutualDisconnectMatch(activeMatch.id, activeIdentity.id, DISCONNECT_RECOVERY_WINDOW_MS)
        .catch(() => {});
      return;
    }

    // Single-player disconnection beyond 15s recovery countdown -> abandonment forfeit claim
    if (
      isOppDisconnected &&
      !isMeDisconnected &&
      oppRefTime &&
      now - oppRefTime >= DISCONNECT_RECOVERY_WINDOW_MS
    ) {
      void multiplayerService
        .claimDisconnectForfeit(activeMatch.id, activeIdentity.id, DISCONNECT_RECOVERY_WINDOW_MS)
        .catch(() => {});
    }
  }, [gameState.mode, gameState.phase, activeMatch, activeIdentity.id, isBrowserOffline, multiplayerService, notificationService, heartbeatTick]);

  // Fast 1s countdown tick ONLY when a player is actively in disconnect recovery
  useEffect(() => {
    if (gameState.mode !== "online" || gameState.phase !== "playing" || !activeMatch) return;
    const now = getServerNowMs();
    const isWhite = activeMatch.whitePlayer.id === activeIdentity.id;
    const oppConnected = isWhite ? activeMatch.blackConnected : activeMatch.whiteConnected;
    const oppLastHb = isWhite ? activeMatch.blackLastHeartbeat : activeMatch.whiteLastHeartbeat;
    const oppInterrupted =
      oppConnected === false ||
      (typeof oppLastHb === "number" && now - oppLastHb > HEARTBEAT_STALE_THRESHOLD_MS);
    if (!oppInterrupted && !isBrowserOffline) return;

    const timer = setInterval(() => {
      setHeartbeatTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [gameState.mode, gameState.phase, activeMatch, activeIdentity.id, isBrowserOffline]);

  const checkGameOver = useCallback(() => {
    if (gameState.mode === "online") return;
    const isOver = chess.isCheckmate() || chess.isStalemate() || chess.isDraw();
    if (!isOver) return;

    buildReviewSnaps();

    if (chess.isCheckmate()) {
      const w = chess.turn() === "w" ? "BLACK" : "WHITE";
      setGameState((gs) => ({ ...gs, phase: "over", winner: w, endReason: "checkmate" }));
      recordMatch("checkmate", w);
    } else if (chess.isStalemate()) {
      setGameState((gs) => ({ ...gs, phase: "over", winner: null, endReason: "stalemate" }));
      recordMatch("stalemate", null);
    } else if (chess.isDraw()) {
      setGameState((gs) => ({ ...gs, phase: "over", winner: null, endReason: "draw" }));
      recordMatch("draw", null);
    }
  }, [chess, gameState.mode, buildReviewSnaps, recordMatch]);

  // ── AI turn detection ──────────────────────────────────────────────────────
  const isPlayerTurn = useCallback(() => {
    if (gameState.mode === "pvp") return true;
    if (gameState.mode === "online") {
      return !isSubmittingMove && chess.turn() === gameState.playerColor;
    }
    return chess.turn() === gameState.playerColor;
  }, [chess, gameState.mode, gameState.playerColor, isSubmittingMove]);

  const doAiMove = useCallback(() => {
    if (chess.isGameOver() || isAiThinking) return;
    setIsAiThinking(true);
    setHint(null);
    const aiColor = (gameState.playerColor === "w" ? "b" : "w") as Color;

    // Reuse or lazily create the worker
    if (!aiWorker.current) aiWorker.current = new AIWorker();

    // Release thinking lock on worker error (prevents permanent freeze)
    aiWorker.current.onerror = (err) => {
      console.error("[AI Worker] Uncaught error:", err.message);
      setIsAiThinking(false);
    };

    aiWorker.current.onmessage = (e) => {
      if (e.data.messageId !== "doAiMove") return;
      if (e.data.error) {
        console.error("[AI Worker] Reported error:", e.data.error);
        setIsAiThinking(false);
        return;
      }
      const move = e.data.move;
      if (move) {
        try {
          chess.move(move);
          syncBoard({ from: move.from as Square, to: move.to as Square });
          checkGameOver();
        } catch (err) {
          console.error("[AI] Invalid move received from worker:", move, err);
        }
      }
      setIsAiThinking(false);
    };

    aiWorker.current.postMessage({
      fen: chess.fen(),
      depth: diff.depth,
      aiColor,
      messageId: "doAiMove",
      timeMs: diff.timeMs,
      randomRate: diff.randomRate,
      moveNoise: diff.moveNoise,
      usePST: diff.usePST,
      useQuiescence: diff.useQuiescence,
      aggressive: diff.aggressive,
    });
  }, [chess, diff.depth, diff.timeMs, diff.randomRate, diff.moveNoise, diff.usePST, diff.useQuiescence, diff.aggressive, gameState.playerColor, isAiThinking, syncBoard, checkGameOver]);

  useEffect(() => {
    if (gameState.phase === "playing" && gameState.mode === "pve" && !isPlayerTurn() && !chess.isGameOver() && !isAiThinking) {
      const t = setTimeout(() => doAiMove(), 80);
      return () => clearTimeout(t);
    }
    return () => { if (aiTimerRef.current) clearTimeout(aiTimerRef.current); };
  }, [boardKey, gameState.phase, gameState.mode, doAiMove, isAiThinking, isPlayerTurn, chess]);

  // Scroll BOTH mobile and desktop move log independently
  useEffect(() => {
    if (mobileHistoryRef.current) mobileHistoryRef.current.scrollTop = mobileHistoryRef.current.scrollHeight;
    if (desktopHistoryRef.current) desktopHistoryRef.current.scrollTop = desktopHistoryRef.current.scrollHeight;
  }, [moveHistory, logExpanded]);

  // ── Shared Move Executor (handles local PvE/PvP AND transactional Online) ─
  const executePlayerMove = useCallback(async (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (gameState.mode === "online") {
      if (!activeMatch || activeMatch.status !== "IN_PROGRESS" || isSubmittingMove) return;
      const expectedPly = activeMatch.moves.length;
      const rollbackFen = activeMatch.fen;

      // Optimistic local render
      try {
        chess.move({ from, to, promotion });
        syncBoard({ from, to });
      } catch {
        return;
      }

      setIsSubmittingMove(true);
      setOnlineError(null);
      const tMove0 = performance.now();
      try {
        await multiplayerService.submitMove({
          matchId: activeMatch.id,
          from,
          to,
          promotion,
          expectedPly,
          playerId: activeIdentity.id,
          idempotencyId: `${activeMatch.id}_${expectedPly}_${activeIdentity.id}_${Date.now()}`,
        });
        const moveRtt = Math.max(1, Math.round(performance.now() - tMove0));
        setMyLatencyMs(moveRtt);
      } catch (err: unknown) {
        // Authoritative rollback on conflict/rejection
        try {
          chess.load(rollbackFen);
          syncBoard();
        } catch {}
        const msg = err instanceof Error ? err.message : "Move rejected by server.";
        setOnlineError(msg);
        setTimeout(() => setOnlineError(null), 4000);
      } finally {
        setIsSubmittingMove(false);
      }
      return;
    }

    chess.move({ from, to, promotion });
    syncBoard({ from, to });
    checkGameOver();
  }, [gameState.mode, activeMatch, isSubmittingMove, chess, syncBoard, multiplayerService, activeIdentity.id, checkGameOver]);

  // ── Move & Pre-Move handling (Pointer Drag + Tap) ──────────────────────────
  const handleSquareClick = useCallback((sq: Square) => {
    if (gameState.phase !== "playing" || isAiThinking) return;

    // Pre-move mode when it's opponent's turn in Online mode
    if (gameState.mode === "online" && chess.turn() !== gameState.playerColor) {
      const piece = chess.get(sq);
      if (premoveSelected) {
        const selPiece = chess.get(premoveSelected);
        if (selPiece && selPiece.color === gameState.playerColor) {
          const targets = getPremoveTargets(premoveSelected, selPiece.type, selPiece.color);
          if (targets.includes(sq) && sq !== premoveSelected) {
            const isPromo =
              selPiece.type === "p" &&
              ((selPiece.color === "w" && sq[1] === "8") || (selPiece.color === "b" && sq[1] === "1"));
            setPremove({
              from: premoveSelected,
              to: sq,
              promotion: isPromo ? "q" : undefined,
            });
            setPremoveSelected(null);
            setLegalMoves([]);
            return;
          }
        }
        if (piece && piece.color === gameState.playerColor) {
          setPremoveSelected(sq);
          setLegalMoves(getPremoveTargets(sq, piece.type, piece.color));
          return;
        }
        setPremoveSelected(null);
        setLegalMoves([]);
        setPremove(null);
        return;
      }

      if (piece && piece.color === gameState.playerColor) {
        setPremoveSelected(sq);
        setLegalMoves(getPremoveTargets(sq, piece.type, piece.color));
      } else if (premove) {
        setPremove(null);
      }
      return;
    }

    if (!isPlayerTurn()) return;
    if (selected) {
      if (legalMoves.includes(sq)) {
        const piece = chess.get(selected);
        const isPromo = piece?.type === "p" && ((piece.color === "w" && sq[1] === "8") || (piece.color === "b" && sq[1] === "1"));
        if (isPromo) { setPromotionPending({ from: selected, to: sq }); setSelected(null); setLegalMoves([]); return; }
        void executePlayerMove(selected, sq);
        setSelected(null); setLegalMoves([]); setHint(null);
        return;
      }
      const piece = chess.get(sq);
      if (piece && piece.color === chess.turn() && (gameState.mode !== "online" || piece.color === gameState.playerColor)) {
        setSelected(sq);
        setLegalMoves(chess.moves({ square: sq, verbose: true }).map((m) => m.to as Square));
        return;
      }
      setSelected(null); setLegalMoves([]);
      return;
    }
    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn() && (gameState.mode !== "online" || piece.color === gameState.playerColor)) {
      setSelected(sq);
      setLegalMoves(chess.moves({ square: sq, verbose: true }).map((m) => m.to as Square));
    }
  }, [chess, selected, premoveSelected, premove, legalMoves, isPlayerTurn, isAiThinking, gameState.phase, gameState.mode, gameState.playerColor, executePlayerMove]);

  const handleSquarePointerDown = useCallback((sq: Square, e: React.PointerEvent) => {
    if (gameState.phase !== "playing" || isAiThinking) return;
    if (e.button === 2) {
      setPremove(null);
      setPremoveSelected(null);
      setSelected(null);
      setLegalMoves([]);
      return;
    }

    const piece = chess.get(sq);
    const isMyOnlinePremoveTurn =
      gameState.mode === "online" &&
      chess.turn() !== gameState.playerColor &&
      Boolean(piece && piece.color === gameState.playerColor);

    const isMyNormalTurn =
      isPlayerTurn() &&
      Boolean(piece && piece.color === chess.turn() && (gameState.mode !== "online" || piece.color === gameState.playerColor));

    if (!piece || (!isMyNormalTurn && !isMyOnlinePremoveTurn)) {
      handleSquareClick(sq);
      return;
    }

    e.preventDefault();
    const targets = isMyOnlinePremoveTurn
      ? getPremoveTargets(sq, piece.type, piece.color)
      : chess.moves({ square: sq, verbose: true }).map((m) => m.to as Square);

    if (isMyOnlinePremoveTurn) {
      setPremoveSelected(sq);
    } else {
      setSelected(sq);
    }
    setLegalMoves(targets);
    setDragFrom(sq);
    setPointerDrag({
      from: sq,
      piece: { type: piece.type, color: piece.color },
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      active: false,
      isPremove: isMyOnlinePremoveTurn,
    });
  }, [chess, gameState.phase, gameState.mode, gameState.playerColor, isAiThinking, isPlayerTurn, handleSquareClick]);

  useEffect(() => {
    if (!pointerDrag) return;

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - pointerDrag.startX;
      const dy = e.clientY - pointerDrag.startY;
      const movedEnough = pointerDrag.active || Math.hypot(dx, dy) >= 6;
      setPointerDrag((prev) =>
        prev ? { ...prev, curX: e.clientX, curY: e.clientY, active: movedEnough } : null
      );
      if (movedEnough) {
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-square]") as HTMLElement | null;
        const targetSq = el?.getAttribute("data-square") as Square | null;
        setDragOver(targetSq);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (pointerDrag.active) {
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-square]") as HTMLElement | null;
        const targetSq = el?.getAttribute("data-square") as Square | null;

        if (targetSq && targetSq !== pointerDrag.from) {
          if (pointerDrag.isPremove) {
            const targets = getPremoveTargets(pointerDrag.from, pointerDrag.piece.type, pointerDrag.piece.color);
            if (targets.includes(targetSq)) {
              const isPromo =
                pointerDrag.piece.type === "p" &&
                ((pointerDrag.piece.color === "w" && targetSq[1] === "8") ||
                  (pointerDrag.piece.color === "b" && targetSq[1] === "1"));
              setPremove({
                from: pointerDrag.from,
                to: targetSq,
                promotion: isPromo ? "q" : undefined,
              });
            }
            setPremoveSelected(null);
          } else {
            const legal = chess.moves({ square: pointerDrag.from, verbose: true }).map((m) => m.to as Square);
            if (legal.includes(targetSq)) {
              const isPromo =
                pointerDrag.piece.type === "p" &&
                ((pointerDrag.piece.color === "w" && targetSq[1] === "8") ||
                  (pointerDrag.piece.color === "b" && targetSq[1] === "1"));
              if (isPromo) {
                setPromotionPending({ from: pointerDrag.from, to: targetSq });
              } else {
                void executePlayerMove(pointerDrag.from, targetSq);
                setHint(null);
              }
            }
          }
        }
        setSelected(null);
        setLegalMoves([]);
      }
      setDragFrom(null);
      setDragOver(null);
      setPointerDrag(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [pointerDrag, chess, executePlayerMove]);

  const handlePromotion = (piece: PieceSymbol) => {
    if (!promotionPending) return;
    void executePlayerMove(promotionPending.from, promotionPending.to, piece);
    setPromotionPending(null);
  };

  const handleUndo = useCallback(() => {
    if (isAiThinking || gameState.mode === "online") return;
    chess.undo();
    if (gameState.mode === "pve") chess.undo();
    const h = chess.history({ verbose: true });
    const prevLm = h.length > 0
      ? { from: h[h.length - 1].from as Square, to: h[h.length - 1].to as Square }
      : null;
    syncBoard(prevLm); setSelected(null); setLegalMoves([]); setHint(null);
  }, [chess, isAiThinking, gameState.mode, syncBoard]);

  const handleHint = useCallback(() => {
    if (!isPlayerTurn() || isAiThinking || gameState.mode === "online") return;

    if (!aiWorker.current) aiWorker.current = new AIWorker();

    aiWorker.current.onerror = (err) => {
      console.error("[AI Worker] Hint error:", err.message);
    };

    aiWorker.current.onmessage = (e) => {
      if (e.data.messageId !== "handleHint") return;
      if (e.data.error) {
        console.error("[AI Worker] Hint reported error:", e.data.error);
        return;
      }
      const m = e.data.move;
      if (m) setHint({ from: m.from as Square, to: m.to as Square });
    };

    aiWorker.current.postMessage({
      fen: chess.fen(),
      depth: Math.max(diff.depth, 3),
      aiColor: chess.turn(),
      messageId: "handleHint",
      timeMs: 1000,
      randomRate: 0,
      moveNoise: 0,
      usePST: true,
      useQuiescence: true,
      aggressive: false,
    });
  }, [chess, diff.depth, isPlayerTurn, isAiThinking, gameState.mode]);

  const executeConfirmedResign = useCallback(() => {
    setConfirmAction(null);
    if (gameState.mode === "online" && activeMatch) {
      void multiplayerService.resignMatch(activeMatch.id, activeIdentity.id).catch((err) => {
        setOnlineError(err instanceof Error ? err.message : "Failed to resign.");
      });
      return;
    }
    const w = chess.turn() === "w" ? "BLACK" : "WHITE";
    buildReviewSnaps();
    setGameState((gs) => ({ ...gs, phase: "over", winner: w, endReason: "resign" }));
    recordMatch("resignation", w);
  }, [gameState.mode, activeMatch, multiplayerService, activeIdentity.id, chess, buildReviewSnaps, recordMatch]);

  const handleResign = useCallback(() => {
    setConfirmAction("resign");
  }, []);

  const executeConfirmedDrawOffer = useCallback(() => {
    setConfirmAction(null);
    if (gameState.mode !== "online" || !activeMatch) return;
    void multiplayerService.offerDraw(activeMatch.id, activeIdentity.id).catch((err) => {
      setOnlineError(err instanceof Error ? err.message : "Failed to offer draw.");
    });
  }, [gameState.mode, activeMatch, multiplayerService, activeIdentity.id]);

  const handleOfferDraw = useCallback(() => {
    if (gameState.mode !== "online" || !activeMatch) return;
    setConfirmAction("draw");
  }, [gameState.mode, activeMatch]);

  const handleRespondDraw = useCallback((accept: boolean) => {
    if (gameState.mode !== "online" || !activeMatch) return;
    void multiplayerService.respondDraw(activeMatch.id, activeIdentity.id, accept).catch((err) => {
      setOnlineError(err instanceof Error ? err.message : "Failed to respond to draw.");
    });
  }, [gameState.mode, activeMatch, multiplayerService, activeIdentity.id]);

  const handleReset = useCallback(() => {
    if (gameState.mode === "online") return;
    isMatchRecordedRef.current = false; matchStartTimeRef.current = Date.now();
    chess.reset(); syncBoard(null);
    setSelected(null); setLegalMoves([]); setHint(null); setLastMove(null);
    setReviewSnaps([]); setReviewIdx(-1);
    setTimers({ w: 600, b: 600 });
    setGameState((gs) => ({ ...gs, phase: "playing", winner: null, endReason: null }));
  }, [gameState.mode, chess, syncBoard]);

  const handleNextMatch = useCallback(() => {
    const tc = activeMatch?.timeControl || onlineTimeControl;
    const wasOnline = gameState.mode === "online";
    isMatchRecordedRef.current = false;
    matchStartTimeRef.current = Date.now();
    multiplayerService.setActiveMatchId(null);
    setActiveMatchId(null);
    setActiveMatch(null);
    setShowReadyOverlay(false);
    setPremove(null);
    premoveRef.current = null;
    chess.reset();
    syncBoard(null);
    setSelected(null);
    setLegalMoves([]);
    setHint(null);
    setLastMove(null);
    setReviewSnaps([]);
    setReviewIdx(-1);

    if (wasOnline) {
      setOnlineTimeControl(tc);
      setGameState({ phase: "setup", mode: "online", playerColor: "w", diffIdx: 0, winner: null, endReason: null });
      setOnlineError(null);
      setIsSearchingQueue(true);
      void matchmakingService
        .joinQueue(activeIdentity, tc)
        .then((res) => {
          if (res.matched && res.match) {
            setIsSearchingQueue(false);
            multiplayerService.setActiveMatchId(res.match.id);
            setActiveMatchId(res.match.id);
            setActiveMatch(res.match);
            setShowReadyOverlay(true);
          }
        })
        .catch((err: unknown) => {
          setIsSearchingQueue(false);
          setOnlineError(err instanceof Error ? err.message : "Matchmaking failed.");
        });
    } else {
      setGameState({ phase: "setup", mode: gameState.mode, playerColor: gameState.playerColor, diffIdx: gameState.diffIdx, winner: null, endReason: null });
    }
  }, [activeMatch?.timeControl, onlineTimeControl, gameState.mode, gameState.playerColor, gameState.diffIdx, multiplayerService, chess, syncBoard, matchmakingService, activeIdentity]);

  const handleOnlineRematch = useCallback(async () => {
    if (!activeMatch) {
      handleReset();
      return;
    }
    if (rematchSentChallenge) return;
    const isWhite = activeMatch.whitePlayer.id === activeIdentity.id;
    const opponent = isWhite ? activeMatch.blackPlayer : activeMatch.whitePlayer;
    const tc = activeMatch.timeControl || onlineTimeControl;
    try {
      const chal = await challengeService.createChallenge({
        challenger: activeIdentity,
        recipient: {
          id: opponent.id,
          name: opponent.name,
          avatar: opponent.avatar,
          rating: opponent.rating,
        },
        timeControl: tc,
        isRematch: true,
        previousMatchId: activeMatch.id,
      });
      setRematchSentChallenge(chal);
      setMatchNotice(`Rematch request sent to ${opponent.name}`);
      void notificationService.sendNotification({
        dedupKey: `rematch_sent_${chal.id}_${opponent.id}`,
        recipientId: opponent.id,
        senderId: activeIdentity.id,
        senderName: activeIdentity.name,
        type: "rematch_requested",
        text: `${activeIdentity.name} requested a rematch (${tc})`,
        challengeId: chal.id,
      });
    } catch (err: unknown) {
      setOnlineError(err instanceof Error ? err.message : "Could not send rematch challenge.");
    }
  }, [activeMatch, rematchSentChallenge, activeIdentity, onlineTimeControl, challengeService, notificationService, handleReset]);

  const handleChatCommand = useCallback(
    (cmd: string): string | void => {
      const clean = cmd.trim().toLowerCase();
      if (clean === "/help" || clean === "/h") {
        return "Commands: /draw, /resign, /rematch, /ping";
      }
      if (clean === "/ping") {
        return `Ping: ${myLatencyMs !== null ? `${myLatencyMs} ms` : "measuring..."}`;
      }
      if (clean === "/draw" || clean === "/d") {
        handleOfferDraw();
        return;
      }
      if (clean === "/resign") {
        handleResign();
        return;
      }
      if (clean === "/rematch" || clean === "/r") {
        void handleOnlineRematch();
        return;
      }
      return "Unknown command. Try /help";
    },
    [myLatencyMs, handleOfferDraw, handleResign, handleOnlineRematch]
  );

  const handleNewOpponentChatMessage = useCallback(
    (m: { id: string; senderId: string; senderName: string; text: string }) => {
      if (!activeMatch?.id) return;
      void notificationService.sendNotification({
        dedupKey: `chat_${activeMatch.id}_${m.id}`,
        recipientId: activeIdentity.id,
        senderId: m.senderId,
        senderName: m.senderName,
        type: "chat_message",
        text: `${m.senderName}: ${m.text}`,
        matchId: activeMatch.id,
      });
    },
    [activeMatch?.id, activeIdentity.id, notificationService]
  );

  const handleNewSettings = useCallback(() => {
    isMatchRecordedRef.current = false;
    timeoutClaimedRef.current = null;
    matchStartTimeRef.current = Date.now();
    multiplayerService.setActiveMatchId(null);
    setActiveMatchId(null);
    setActiveMatch(null);
    setShowReadyOverlay(false);
    setPremove(null);
    premoveRef.current = null;
    chess.reset();
    syncBoard(null);
    setSelected(null);
    setLegalMoves([]);
    setHint(null);
    setLastMove(null);
    setReviewSnaps([]);
    setReviewIdx(-1);
    setTimers({ w: 600, b: 600 });
    setGameState((gs) => ({
      phase: "setup",
      mode: gs.mode,
      playerColor: "w",
      diffIdx: gs.diffIdx,
      winner: null,
      endReason: null,
    }));
  }, [chess, syncBoard, multiplayerService]);

  const executeConfirmedLeaveMatch = useCallback(async () => {
    setConfirmAction(null);
    if (gameState.mode === "online" && activeMatch && activeMatch.status !== "COMPLETED") {
      try {
        await multiplayerService.forfeitMatch(activeMatch.id, activeIdentity.id, "forfeit");
      } catch {
        // Proceed with cleanup even if already terminated
      }
    }
    isMatchRecordedRef.current = false; matchStartTimeRef.current = Date.now();
    multiplayerService.setActiveMatchId(null);
    setActiveMatchId(null);
    setActiveMatch(null);
    setShowReadyOverlay(false);
    chess.reset(); syncBoard(null);
    setSelected(null); setLegalMoves([]); setHint(null); setLastMove(null);
    setReviewSnaps([]); setReviewIdx(-1); setTimers({ w: 600, b: 600 });
    setGameState({ phase: "setup", mode: "pve", playerColor: "w", diffIdx: 0, winner: null, endReason: null });
  }, [gameState.mode, activeMatch, activeIdentity.id, chess, syncBoard, multiplayerService]);

  const handleQuit = useCallback(() => {
    if (gameState.mode === "online" && gameState.phase === "playing" && activeMatch && activeMatch.status !== "COMPLETED") {
      setConfirmAction("leave");
      return;
    }
    void executeConfirmedLeaveMatch();
  }, [gameState.mode, gameState.phase, activeMatch, executeConfirmedLeaveMatch]);

  // ── Challenge & Matchmaking Handlers ───────────────────────────────────────
  const handleSendChallenge = useCallback(async (friend: FriendPresence, tc: TimeControl) => {
    setIsSendingChallenge(true);
    setChallengeError(null);
    try {
      const chal = await challengeService.createChallenge({
        challenger: activeIdentity,
        recipient: {
          id: friend.id,
          name: friend.name,
          avatar: friend.avatar,
          rating: friend.rating,
        },
        timeControl: tc,
      });
      setOutgoingChallenge(chal);
      setChallengeTarget(null);
    } catch (err: unknown) {
      setChallengeError(err instanceof Error ? err.message : "Failed to send challenge.");
    } finally {
      setIsSendingChallenge(false);
    }
  }, [challengeService, activeIdentity]);

  const handleAcceptIncomingChallenge = useCallback(async (challengeId: string) => {
    setIsRespondingChallenge(true);
    setIncomingError(null);
    try {
      const res = await challengeService.acceptChallenge(challengeId, activeIdentity);
      setIncomingChallenge(null);
      multiplayerService.setActiveMatchId(res.match.id);
      setActiveMatchId(res.match.id);
      setActiveMatch(res.match);
      setShowReadyOverlay(true);
    } catch (err: unknown) {
      setIncomingError(err instanceof Error ? err.message : "Failed to accept invitation.");
    } finally {
      setIsRespondingChallenge(false);
    }
  }, [challengeService, activeIdentity, multiplayerService]);

  const handleDeclineIncomingChallenge = useCallback(async (challengeId: string) => {
    setIsRespondingChallenge(true);
    try {
      await challengeService.declineChallenge(challengeId, activeIdentity);
      setIncomingChallenge(null);
    } catch {} finally {
      setIsRespondingChallenge(false);
    }
  }, [challengeService, activeIdentity]);

  const handleCancelOutgoingChallenge = useCallback(async (challengeId: string) => {
    setIsCancellingChallenge(true);
    try {
      await challengeService.cancelChallenge(challengeId, activeIdentity);
      setOutgoingChallenge(null);
    } catch {} finally {
      setIsCancellingChallenge(false);
    }
  }, [challengeService, activeIdentity]);

  const handleConfirmMatchReady = useCallback(async () => {
    if (!activeMatch) return;
    await challengeService.confirmMatchReady(activeMatch.id, activeIdentity.id);
  }, [activeMatch, challengeService, activeIdentity.id]);

  const handleStartOnlineBoard = useCallback(() => {
    if (!activeMatch) return;
    const myColor: PlayerColor = activeMatch.whitePlayer.id === activeIdentity.id ? "w" : "b";
    setShowReadyOverlay(false);
    setGameState({
      phase: "playing",
      mode: "online",
      playerColor: myColor,
      diffIdx: 0,
      winner: null,
      endReason: null,
    });
  }, [activeMatch, activeIdentity.id]);

  const handleStartMatchmaking = useCallback(async () => {
    setOnlineError(null);
    setIsSearchingQueue(true);
    try {
      const res = await matchmakingService.joinQueue(activeIdentity, onlineTimeControl);
      if (res.matched && res.match) {
        setIsSearchingQueue(false);
        multiplayerService.setActiveMatchId(res.match.id);
        setActiveMatchId(res.match.id);
        setActiveMatch(res.match);
        setShowReadyOverlay(true);
      }
    } catch (err: unknown) {
      setIsSearchingQueue(false);
      setOnlineError(err instanceof Error ? err.message : "Matchmaking failed.");
    }
  }, [matchmakingService, activeIdentity, onlineTimeControl, multiplayerService]);

  const handleCancelMatchmaking = useCallback(async () => {
    setIsSearchingQueue(false);
    await matchmakingService.cancelQueue(activeIdentity.id);
  }, [matchmakingService, activeIdentity.id]);

  // ── Review navigation ─────────────────────────────────────────────────────
  const enterReview = useCallback(() => {
    setGameState((gs) => ({ ...gs, phase: "review" }));
    setReviewIdx(reviewSnaps.length - 1);
  }, [reviewSnaps]);

  const exitReview = useCallback(() => {
    setGameState((gs) => ({ ...gs, phase: "over" }));
  }, []);

  const reviewPrev = useCallback(() => setReviewIdx((i) => Math.max(-1, i - 1)), []);
  const reviewNext = useCallback(() => setReviewIdx((i) => Math.min(reviewSnaps.length - 1, i + 1)), [reviewSnaps.length]);

  // Scroll review move list to current index
  useEffect(() => {
    if (reviewListRef.current && gameState.phase === "review") {
      const el = reviewListRef.current.querySelector(`[data-review-idx="${reviewIdx}"]`) as HTMLElement | null;
      if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [reviewIdx, gameState.phase]);

  const startGame = useCallback(() => {
    isMatchRecordedRef.current = false; matchStartTimeRef.current = Date.now();
    chess.reset(); syncBoard(null);
    setSelected(null); setLegalMoves([]); setHint(null); setTimers({ w: 600, b: 600 });
    setGameState((gs) => ({ ...gs, phase: "playing", winner: null, endReason: null }));
  }, [chess, syncBoard]);

  // Handle external launch requests from ChessHomeDashboard
  useEffect(() => {
    if (!launchRequest) return;
    if (launchRequest.mode === "online") {
      const tc = launchRequest.timeControl || "10m";
      setOnlineTimeControl(tc);
      setGameState((gs) => ({ ...gs, mode: "online", phase: "setup" }));
      setOnlineError(null);
      setIsSearchingQueue(true);
      void matchmakingService.joinQueue(activeIdentity, tc).then((res) => {
        if (res.matched && res.match) {
          setIsSearchingQueue(false);
          multiplayerService.setActiveMatchId(res.match.id);
          setActiveMatchId(res.match.id);
          setActiveMatch(res.match);
          setShowReadyOverlay(true);
        }
      }).catch((err: unknown) => {
        setIsSearchingQueue(false);
        setOnlineError(err instanceof Error ? err.message : "Matchmaking failed.");
      });
    } else if (launchRequest.mode === "pve" || launchRequest.mode === "pvp") {
      setGameState((gs) => ({ ...gs, mode: launchRequest.mode, phase: "setup" }));
    }
  }, [launchRequest?.nonce]);

  useEffect(() => {
    if (!challengeTargetRequest) return;
    setChallengeError(null);
    setChallengeTarget(challengeTargetRequest.friend);
  }, [challengeTargetRequest?.nonce]);

  useEffect(() => {
    if (!acceptedMatchRequest?.matchId) return;
    isMatchRecordedRef.current = false;
    timeoutClaimedRef.current = null;
    matchStartTimeRef.current = Date.now();
    setOutgoingChallenge(null);
    setIncomingChallenge(null);
    setChallengeTarget(null);
    setIsSearchingQueue(false);
    setOnlineError(null);
    setRematchSentChallenge(null);
    setPremove(null);
    premoveRef.current = null;
    setSelected(null);
    setLegalMoves([]);
    setHint(null);
    setLastMove(null);
    setReviewSnaps([]);
    setReviewIdx(-1);
    chess.reset();
    syncBoard(null);
    multiplayerService.setActiveMatchId(acceptedMatchRequest.matchId);
    setActiveMatchId(acceptedMatchRequest.matchId);
  }, [acceptedMatchRequest?.nonce, acceptedMatchRequest?.matchId, multiplayerService, chess, syncBoard]);

  // ── Board memoization ──────────────────────────────────────────────────────
  const boardData = useMemo(() => chess.board(), [boardKey]);

  // Shared Social & Multiplayer Overlays
  const renderSocialOverlays = () => (
    <>
      <PlayerProfileModal isOpen={showProfileModal} onClose={() => setShowProfileModal(false)} />
      <ChessFriendsPanel
        isOpen={showFriendsPanel}
        onClose={() => setShowFriendsPanel(false)}
        myUserId={activeIdentity.id}
        onSelectFriendToChallenge={(friend) => {
          setChallengeError(null);
          setChallengeTarget(friend);
          setShowFriendsPanel(false);
        }}
      />
      <ChallengeModal
        friend={challengeTarget}
        isOpen={Boolean(challengeTarget)}
        onClose={() => {
          setChallengeTarget(null);
          setChallengeError(null);
        }}
        onSendChallenge={handleSendChallenge}
        isSending={isSendingChallenge}
        error={challengeError}
      />
      {outgoingChallenge && (
        <OutgoingChallengeCard
          challenge={outgoingChallenge}
          onCancel={handleCancelOutgoingChallenge}
          onDismiss={() => setOutgoingChallenge(null)}
          isCancelling={isCancellingChallenge}
        />
      )}
      {incomingChallenge && (
        <IncomingInvitationCard
          challenge={incomingChallenge}
          onAccept={handleAcceptIncomingChallenge}
          onDecline={handleDeclineIncomingChallenge}
          isProcessing={isRespondingChallenge}
          error={incomingError}
        />
      )}
      {showReadyOverlay && activeMatch && (
        <MatchReadyOverlay
          match={activeMatch}
          myUserId={activeIdentity.id}
          onConfirmReady={handleConfirmMatchReady}
          onStartBoard={handleStartOnlineBoard}
        />
      )}
    </>
  );

  // ─── SETUP SCREEN ──────────────────────────────────────────────────────────
  if (gameState.phase === "setup") {
    return (
      <div
        className="min-h-full flex flex-col items-center justify-center p-3 sm:p-4 relative overflow-hidden"
        style={{ background: th.bg }}
      >
        {/* Background grid lines */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          {theme === "dark" && Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="absolute w-px top-0 bottom-0" style={{ left: `${(i + 1) * 5}%`, background: th.gridLine }} />
          ))}
        </div>

        {/* Top bar: Friends (plus standalone auth/notif/theme only when not inside ChessApp) */}
        <div className="absolute top-4 right-4 flex items-center gap-2 z-20 flex-wrap justify-end">
          <button
            onClick={() => setShowFriendsPanel(true)}
            style={{ color: th.accentText, border: `1px solid ${th.accentBorder}`, background: th.accentBg }}
            className="h-9 px-3 flex items-center gap-1.5 rounded-sm text-[11px] font-mono hover:opacity-90 transition-opacity"
            title="Friends & Social"
          >
            <Users className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">FRIENDS</span>
          </button>
          {!embeddedInChessApp && (
            <>
              <NotificationCenterBell
                notifications={notifications}
                onMarkRead={(id) => void notificationService.markAsRead(activeIdentity.id, id)}
                onMarkAllRead={() => void notificationService.markAllAsRead(activeIdentity.id, notifications)}
                onClear={(id) => void notificationService.clearNotification(activeIdentity.id, id)}
              />
              <ChessAuthPill onOpenProfile={() => setShowProfileModal(true)} />
              <button
                onClick={() => setTheme(t => t === "dark" ? "light" : "dark")}
                style={{ color: th.textSecondary, border: `1px solid ${th.surfaceBorder}`, background: th.surface }}
                className="w-9 h-9 flex items-center justify-center rounded-sm hover:opacity-80 transition-opacity"
                title="Toggle theme"
              >
                {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </>
          )}
        </div>

        <div className="relative z-10 w-full max-w-md pt-10 sm:pt-0">
          {/* Branding */}
          <div className="text-center mb-7">
            <div className="flex items-center justify-center gap-3 mb-1">
              <div className="h-px w-8 bg-gradient-to-r from-transparent" style={{ backgroundImage: `linear-gradient(to right, transparent, ${th.accent})` }} />
              <h1 className="text-4xl sm:text-5xl font-black tracking-[0.2em]" style={{ color: th.accent }}>MONIX</h1>
              <div className="h-px w-8" style={{ backgroundImage: `linear-gradient(to left, transparent, ${th.accent})` }} />
            </div>
            <p className="text-[10px] font-mono tracking-[0.5em] uppercase" style={{ color: th.textMuted }}>Chess · Cyber Edition</p>
          </div>

          <div className="rounded-sm p-5 sm:p-6 space-y-5" style={{ background: th.surface, border: `1px solid ${th.surfaceBorder}` }}>
            {/* Mode */}
            <div>
              <div className="text-[10px] font-mono tracking-widest uppercase mb-2.5" style={{ color: th.textAccent }}>// Mode</div>
              <div className="grid grid-cols-3 gap-2">
                {(["pve", "pvp", "online"] as GameMode[]).map((m) => (
                  <button key={m} onClick={() => setGameState((gs) => ({ ...gs, mode: m }))}
                    className="py-2.5 px-1 text-[11px] font-mono tracking-wider transition-all duration-150 flex items-center justify-center gap-1"
                    style={gameState.mode === m
                      ? { border: `1px solid ${th.accentBorder}`, background: th.accentBg, color: th.accentText }
                      : { border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText, background: "transparent" }}
                  >
                    {m === "pve" ? "vs AI" : m === "pvp" ? "LOCAL 2P" : <><Globe className="w-3 h-3" /> ONLINE</>}
                  </button>
                ))}
              </div>
            </div>

            {/* Color (PvE) */}
            {gameState.mode === "pve" && (
              <div>
                <div className="text-[10px] font-mono tracking-widest uppercase mb-2.5" style={{ color: th.textAccent }}>// Play As</div>
                <div className="grid grid-cols-2 gap-2">
                  {(["w","b"] as PlayerColor[]).map((c) => (
                    <button key={c} onClick={() => setGameState((gs) => ({ ...gs, playerColor: c }))}
                      className="py-2.5 text-xs font-mono tracking-wider transition-all duration-150"
                      style={gameState.playerColor === c
                        ? { border: `1px solid ${th.accentBorder}`, background: th.accentBg, color: th.accentText }
                        : { border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText, background: "transparent" }}
                    >
                      {c === "w" ? "◻ WHITE" : "◼ BLACK"}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Difficulty (PvE) */}
            {gameState.mode === "pve" && (
              <div>
                <div className="text-[10px] font-mono tracking-widest uppercase mb-2.5" style={{ color: th.textAccent }}>
                  // Difficulty — <span style={{ color: diff.hex }}>{diff.name.toUpperCase()}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {DIFFICULTIES.map((d, i) => (
                    <button key={d.name} onClick={() => setGameState((gs) => ({ ...gs, diffIdx: i }))}
                      className="py-2 text-[10px] font-mono tracking-wider transition-all duration-150"
                      style={gameState.diffIdx === i
                        ? { border: `1px solid ${d.hex}`, color: d.hex, background: d.hex + "18", boxShadow: `0 0 12px ${d.hex}25` }
                        : { border: `1px solid ${th.ctrlBorder}`, color: th.textMuted, background: "transparent" }}
                    >
                      {d.name}
                    </button>
                  ))}
                </div>
                {diff.tip && (
                  <div className="mt-2 text-[10px] font-mono text-center" style={{ color: diff.hex + "cc" }}>
                    ⚡ {diff.tip}
                  </div>
                )}
              </div>
            )}

            {/* Online Lobby Controls */}
            {gameState.mode === "online" ? (
              <div className="space-y-4">
                <div>
                  <div className="text-[10px] font-mono tracking-widest uppercase mb-2" style={{ color: th.textAccent }}>
                    // Time Control (All 7 Formats)
                  </div>
                  <TimeControlSelector
                    selected={onlineTimeControl}
                    onSelect={setOnlineTimeControl}
                    disabled={isSearchingQueue}
                    compact
                  />
                </div>

                {!isFirebaseConfigured && (
                  <div className="p-2.5 rounded-sm border text-[10px] font-mono" style={{ borderColor: "rgba(251,191,36,0.4)", background: "rgba(251,191,36,0.08)", color: "#fbbf24" }}>
                    Local Cross-Tab Mode active (no Firebase client env keys detected). Open a second tab or challenge a friend to test real-time sync.
                  </div>
                )}

                {onlineError && (
                  <div className="p-2 rounded-sm border text-[10px] font-mono text-red-400 border-red-500/40 bg-red-950/30">
                    {onlineError}
                  </div>
                )}

                {isSearchingQueue ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-center gap-2 py-3 border text-xs font-mono" style={{ borderColor: th.accentBorder, background: th.accentBg, color: th.accentText }}>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>SEARCHING FOR {TIME_CONTROL_DESCRIPTIONS[onlineTimeControl].label.toUpperCase()} OPPONENT...</span>
                    </div>
                    <button
                      onClick={handleCancelMatchmaking}
                      className="w-full py-2 text-[11px] font-mono uppercase border border-red-500/40 text-red-400 hover:bg-red-950/30 transition-colors"
                    >
                      CANCEL SEARCH
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      onClick={handleStartMatchmaking}
                      className="w-full py-3.5 text-xs font-mono tracking-[0.25em] uppercase transition-all duration-200 hover:opacity-90 flex items-center justify-center gap-2"
                      style={{ border: `1px solid ${th.accentBorder}`, background: th.accentBg, color: th.accentText }}
                    >
                      <Swords className="w-4 h-4" /> FIND OPPONENT
                    </button>
                    <button
                      onClick={() => setShowFriendsPanel(true)}
                      className="w-full py-2.5 text-xs font-mono tracking-[0.2em] uppercase transition-all duration-200 hover:opacity-80 flex items-center justify-center gap-2"
                      style={{ border: `1px solid ${th.ctrlBorder}`, color: th.textSecondary, background: "transparent" }}
                    >
                      <Users className="w-3.5 h-3.5" /> CHALLENGE A FRIEND
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Start PvE / Local 2P */
              <button onClick={startGame}
                className="w-full py-3.5 text-xs font-mono tracking-[0.3em] uppercase transition-all duration-200 hover:opacity-90 active:scale-[0.99]"
                style={{ border: `1px solid ${th.accentBorder}`, background: th.accentBg, color: th.accentText }}
              >
                INITIALIZE MATCH <ChevronRight className="inline w-3.5 h-3.5 -mt-0.5" />
              </button>
            )}

            {onOpenDashboard && (
              <button onClick={onOpenDashboard}
                className="w-full py-2.5 text-xs font-mono tracking-[0.2em] uppercase transition-all duration-200 hover:opacity-80 flex items-center justify-center gap-1.5 mt-2"
                style={{ border: `1px solid ${th.ctrlBorder}`, color: th.textSecondary, background: "transparent" }}
              >
                <Trophy className="w-3.5 h-3.5 text-amber-400" /> DASHBOARD & ARCHIVE
              </button>
            )}
          </div>
        </div>
        {/* ── Confirmation Dialog (Resign / Leave / Draw Offer) ── */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div
            className="w-full max-w-xs rounded-2xl p-5 border shadow-2xl space-y-4 text-center"
            style={{ background: th.surface, borderColor: th.surfaceBorder, color: th.textPrimary }}
          >
            <div className="text-base font-bold">
              {confirmAction === "resign"
                ? "Resign Match?"
                : confirmAction === "leave"
                  ? "Leave Active Match?"
                  : "Offer Draw?"}
            </div>
            <p className="text-xs leading-relaxed" style={{ color: th.textMuted }}>
              {confirmAction === "resign"
                ? "Resigning will immediately end the match and award the win to your opponent."
                : confirmAction === "leave"
                  ? "Leaving an active match counts as a forfeit and awards the win to your opponent."
                  : "Send a draw offer to your opponent? Both players receive +0.5 EPA if accepted."}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setConfirmAction(null)}
                className="flex-1 py-2 rounded-xl border text-xs font-semibold"
                style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (confirmAction === "resign") executeConfirmedResign();
                  else if (confirmAction === "leave") void executeConfirmedLeaveMatch();
                  else executeConfirmedDrawOffer();
                }}
                className="flex-1 py-2 rounded-xl text-xs font-bold text-white"
                style={{ background: confirmAction === "draw" ? th.accent : "#dc2626" }}
              >
                {confirmAction === "resign"
                  ? "Confirm Resign"
                  : confirmAction === "leave"
                    ? "Leave & Forfeit"
                    : "Send Offer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {renderSocialOverlays()}
      </div>
    );
  }

  // ─── GAME SCREEN ──────────────────────────────────────────────────────────
  const playerTimerColor = (side: "w" | "b") =>
    currentTurn === side && gameState.phase === "playing" ? th.timerActive : th.timerInactive;

  const isOnline = gameState.mode === "online" && Boolean(activeMatch);
  const myOnlineColor = activeMatch
    ? (activeMatch.whitePlayer.id === activeIdentity.id ? "w" : "b")
    : gameState.playerColor;
  const oppOnlineHeartbeat = activeMatch
    ? (myOnlineColor === "w" ? activeMatch.blackLastHeartbeat : activeMatch.whiteLastHeartbeat)
    : undefined;
  const isOpponentStale = Boolean(
    isOnline &&
    gameState.phase === "playing" &&
    oppOnlineHeartbeat &&
    getServerNowMs() - oppOnlineHeartbeat > HEARTBEAT_STALE_THRESHOLD_MS &&
    heartbeatTick >= 0
  );
  const incomingDrawOffer = Boolean(
    isOnline && activeMatch?.drawOffer && activeMatch.drawOffer !== myOnlineColor
  );
  const outgoingDrawOffer = Boolean(
    isOnline && activeMatch?.drawOffer && activeMatch.drawOffer === myOnlineColor
  );

  // Determine which last-move squares to highlight in the current view
  const reviewLastMove = reviewIdx >= 0 ? reviewSnaps[reviewIdx] : null;
  const activeLmFrom = gameState.phase === "review" ? reviewLastMove?.moveFrom ?? null : lastMove?.from ?? null;
  const activeLmTo   = gameState.phase === "review" ? reviewLastMove?.moveTo   ?? null : lastMove?.to   ?? null;

  const renderBoard = (overrideBoard?: ReturnType<Chess["board"]> | null) => {
    const source = overrideBoard ?? boardData;
    return (
      <div
        className="grid border"
        style={{
          gridTemplateColumns: "repeat(8, 1fr)",
          borderColor: th.surfaceBorder,
          boxShadow: theme === "dark" ? `0 0 40px ${th.accentBg}` : "0 4px 24px rgba(0,0,0,0.12)",
          width: "100%",
        }}
      >
        {ranks.map((rank) =>
          files.map((file) => {
            const sq = (file + rank) as Square;
            const col = file.charCodeAt(0) - 97;
            const row = 8 - rank;
            const isLight = (row + col) % 2 === 0;
            const piece = source[row]?.[col] ?? null;
            const isReview = gameState.phase === "review";

            return (
              <BoardSquare
                key={sq}
                sq={sq}
                piece={piece}
                isSelected={!isReview && (selected === sq || premoveSelected === sq)}
                isLegal={!isReview && legalMoves.includes(sq)}
                isHintFrom={!isReview && (hint?.from === sq)}
                isHintTo={!isReview && (hint?.to === sq)}
                isLastMoveFrom={activeLmFrom === sq}
                isLastMoveTo={activeLmTo === sq}
                isPremoveFrom={!isReview && (premove?.from === sq)}
                isPremoveTo={!isReview && (premove?.to === sq)}
                isCheck={!isReview && (checkSquare === sq)}
                isDragTarget={!isReview && (dragOver === sq && legalMoves.includes(sq))}
                isDragFrom={!isReview && Boolean(pointerDrag?.active && dragFrom === sq)}
                onPointerDown={(e) => !isReview && handleSquarePointerDown(sq, e)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (!isReview) {
                    setPremove(null);
                    setPremoveSelected(null);
                    setSelected(null);
                    setLegalMoves([]);
                  }
                }}
                squareBg={isLight ? th.squareLight : th.squareDark}
                th={th}
              />
            );
          })
        )}
      </div>
    );
  };

  return (
    <div className="min-h-full flex flex-col" style={{ background: th.bg }}>
      {/* Background grid */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        {theme === "dark" && Array.from({ length: 30 }).map((_, i) => (
          <div key={i} className="absolute w-px top-0 bottom-0" style={{ left: `${(i + 1) * 3.33}%`, background: th.gridLine }} />
        ))}
      </div>

      {/* ── Match Status Bar (compact when embedded in ChessApp to avoid duplicate headers) ── */}
      <header
        className="relative z-10 flex items-center justify-between px-3 sm:px-4 py-2 gap-2 flex-wrap"
        style={{ borderBottom: `1px solid ${th.surfaceBorder}`, background: th.surface }}
      >
        <div className="flex items-center gap-2 sm:gap-3">
          {!embeddedInChessApp && (
            <>
              <span className="text-lg sm:text-xl font-black tracking-[0.2em]" style={{ color: th.accent }}>MONIX</span>
              <span className="text-[9px] font-mono hidden sm:inline" style={{ color: th.textMuted }}>CHESS</span>
            </>
          )}
          {gameState.mode === "pve" ? (
            <span className="text-[9px] font-mono px-1.5 py-0.5 border" style={{ borderColor: diff.hex + "80", color: diff.hex }}>
              {diff.name.toUpperCase()}
            </span>
          ) : gameState.mode === "online" ? (
            <span className="text-[9px] font-mono px-1.5 py-0.5 border flex items-center gap-1" style={{ borderColor: th.accentBorder, color: th.accentText }}>
              {isOpponentStale ? <WifiOff className="w-2.5 h-2.5 text-amber-400" /> : <Wifi className="w-2.5 h-2.5 text-emerald-400" />}
              LIVE 1v1
            </span>
          ) : (
            <span className="text-[9px] font-mono px-1.5 py-0.5 border" style={{ borderColor: th.accentBorder, color: th.accentText }}>2P</span>
          )}
        </div>

        {/* Turn indicator + check warning */}
        <div className="flex items-center gap-2">
          {showCheckWarning && (
            <div className="text-[10px] font-mono px-2 py-1 border animate-pulse"
              style={{ borderColor: th.checkBorder, color: th.checkBorder, background: th.checkBg }}>
              ⚡ CHECK!
            </div>
          )}
          <div className="text-[10px] font-mono px-2 py-1 border"
            style={currentTurn === "w"
              ? { borderColor: th.accentBorder, color: th.accentText, background: th.accentBg }
              : { borderColor: th.enemy + "80", color: th.enemy, background: th.enemyBg }}>
            {currentTurn === "w" ? "◻ WHITE" : "◼ BLACK"}
            {isAiThinking ? " [AI]" : isOnline ? (currentTurn === myOnlineColor ? " [YOU]" : " [OPP]") : ""}
          </div>

          <button
            onClick={() => setShowFriendsPanel(true)}
            className="w-7 h-7 flex items-center justify-center rounded-sm transition-opacity hover:opacity-80"
            style={{ color: th.accentText, border: `1px solid ${th.ctrlBorder}` }}
            title="Friends & Social"
          >
            <Users className="w-3.5 h-3.5" />
          </button>

          {!embeddedInChessApp && (
            <>
              <NotificationCenterBell
                notifications={notifications}
                onMarkRead={(id) => void notificationService.markAsRead(activeIdentity.id, id)}
                onMarkAllRead={() => void notificationService.markAllAsRead(activeIdentity.id, notifications)}
                onClear={(id) => void notificationService.clearNotification(activeIdentity.id, id)}
              />

              {/* Operative Identity / Auth Pill */}
              <ChessAuthPill onOpenProfile={() => setShowProfileModal(true)} />

              {/* Theme toggle */}
              <Tip label={theme === "dark" ? "Switch to Light" : "Switch to Dark"}>
                <button
                  onClick={() => setTheme(t => t === "dark" ? "light" : "dark")}
                  className="w-7 h-7 flex items-center justify-center rounded-sm transition-opacity hover:opacity-70"
                  style={{ color: th.textSecondary, border: `1px solid ${th.ctrlBorder}` }}
                >
                  {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
              </Tip>
            </>
          )}

          <Tip label="Quit to Main Menu">
            <button
              onClick={handleQuit}
              className="flex items-center gap-1 text-[10px] font-mono px-2 py-1.5 border transition-colors"
              style={{ border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = "#ff444488"; (e.currentTarget as HTMLElement).style.color = "#ff4444"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = th.ctrlBorder; (e.currentTarget as HTMLElement).style.color = th.ctrlText; }}
            >
              <LogOut className="w-3 h-3" />
              <span className="hidden sm:inline">QUIT</span>
            </button>
          </Tip>
        </div>
      </header>

      {/* Real-time Connection & Ping Monitor (Active Online Matches) */}
      {isOnline && activeMatch && (() => {
        const nowMs = getServerNowMs();
        const isWhite = activeMatch.whitePlayer.id === activeIdentity.id;
        const myName = isWhite ? activeMatch.whitePlayer.name : activeMatch.blackPlayer.name;
        const oppName = isWhite ? activeMatch.blackPlayer.name : activeMatch.whitePlayer.name;
        const oppLat = isWhite ? activeMatch.blackLatencyMs ?? null : activeMatch.whiteLatencyMs ?? null;
        const oppConnected = isWhite ? activeMatch.blackConnected : activeMatch.whiteConnected;
        const oppDisconnAt = isWhite ? activeMatch.blackDisconnectedAt : activeMatch.whiteDisconnectedAt;
        const oppLastHb = isWhite ? activeMatch.blackLastHeartbeat : activeMatch.whiteLastHeartbeat;

        const oppRecoveryStart =
          oppDisconnAt ??
          (oppLastHb ? oppLastHb + HEARTBEAT_STALE_THRESHOLD_MS : null);
        const oppGraceRem = oppRecoveryStart
          ? Math.max(0, Math.ceil((oppRecoveryStart + DISCONNECT_RECOVERY_WINDOW_MS - nowMs) / 1000))
          : null;

        const myGraceRem = myDisconnectedAtRef.current
          ? Math.max(0, Math.ceil((myDisconnectedAtRef.current + DISCONNECT_RECOVERY_WINDOW_MS - nowMs) / 1000))
          : null;

        const myState: ConnectionState =
          isBrowserOffline
            ? "Reconnecting"
            : myLastHeartbeatAt === null
              ? "Connecting"
              : myLatencyMs !== null && myLatencyMs >= 350
                ? "Unstable Connection"
                : "Online";

        const oppState: ConnectionState =
          oppConnected === false
            ? "Disconnected"
            : isOpponentStale
              ? "Opponent Reconnecting"
              : typeof oppLat === "number" && oppLat >= 350
                ? "Unstable Connection"
                : oppLastHb
                  ? "Online"
                  : "Connecting";

        return (
          <ConnectionStatusBar
            me={{
              name: myName,
              connection: myState,
              latencyMs: myLatencyMs,
              lastHeartbeatAt: myLastHeartbeatAt,
              graceRemainingSec: myState === "Reconnecting" ? myGraceRem : null,
            }}
            opponent={{
              name: oppName,
              connection: oppState,
              latencyMs: oppLat,
              lastHeartbeatAt: oppLastHb ?? null,
              graceRemainingSec: oppState === "Disconnected" || oppState === "Opponent Reconnecting" ? oppGraceRem : null,
            }}
            surfaceBg={th.surface}
            borderColor={th.surfaceBorder}
            textPrimary={th.textPrimary}
            textMuted={th.textMuted}
          />
        );
      })()}

      {/* Online error / Event Notice / Draw offer / Reconnecting banners */}
      {(onlineError || matchNotice || isOpponentStale || incomingDrawOffer) && (
        <div className="relative z-10 px-4 pt-2 flex flex-wrap items-center justify-center gap-2">
          {matchNotice && !onlineError && (
            <div className="px-3 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5" style={{ background: th.accentBg, borderColor: th.accentBorder, color: th.accentText }}>
              <span>{matchNotice}</span>
            </div>
          )}
          {onlineError && (
            <div className="px-3 py-1.5 rounded-sm border border-red-500/50 bg-red-950/60 text-red-300 text-[11px] font-mono flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" /> {onlineError}
            </div>
          )}
          {isOpponentStale && (
            <div className="px-3 py-1.5 rounded-sm border border-amber-500/40 bg-amber-950/50 text-amber-300 text-[11px] font-mono flex items-center gap-1.5">
              <WifiOff className="w-3.5 h-3.5" /> Opponent connection unstable — clock continues...
            </div>
          )}
          {incomingDrawOffer && (
            <div className="px-3 py-1.5 rounded-sm border border-[#00e5ff]/50 bg-[#00e5ff]/10 text-[#00e5ff] text-[11px] font-mono flex items-center gap-2">
              <Handshake className="w-3.5 h-3.5" />
              <span>Opponent offers a draw</span>
              <button
                onClick={() => handleRespondDraw(true)}
                className="px-2 py-0.5 bg-emerald-500 text-black font-bold rounded-sm hover:bg-emerald-400"
              >
                ACCEPT
              </button>
              <button
                onClick={() => handleRespondDraw(false)}
                className="px-2 py-0.5 bg-red-500/20 text-red-300 border border-red-500/40 rounded-sm hover:bg-red-500/30"
              >
                DECLINE
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Main layout ── */}
      <div className="relative z-10 flex-1 flex flex-col lg:flex-row gap-2.5 sm:gap-3 p-2 sm:p-3 lg:p-4 items-center lg:items-start justify-center overflow-x-hidden">

        {/* Left / top panel */}
        <div className="w-full lg:w-48 xl:w-52 order-2 lg:order-1 flex flex-row lg:flex-col gap-2">
          {/* Black timer */}
          <div className="flex-1 lg:flex-none rounded-lg px-3 py-2.5 flex items-center justify-between transition-colors"
            style={{
              background: currentTurn === "b" && gameState.phase === "playing" && timers.b <= 20
                ? "rgba(220, 38, 38, 0.12)"
                : th.surface,
              border: `1px solid ${currentTurn === "b" && gameState.phase === "playing" && timers.b <= 20 ? "#dc2626" : currentTurn === "b" && gameState.phase === "playing" ? th.accentBorder : th.surfaceBorder}`,
            }}>
            <div className="min-w-0 pr-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider truncate" style={{ color: th.textMuted }}>
                ◼ {isOnline && activeMatch ? activeMatch.blackPlayer.name : "BLACK"}
              </div>
              {gameState.mode === "pvp" && (
                <div className="text-[10px]" style={{ color: th.textMuted }}>Player 2</div>
              )}
              {isOnline && activeMatch?.blackPlayer.rating !== undefined && (
                <div className="text-[10px]" style={{ color: th.textMuted }}>{activeMatch.blackPlayer.rating} Elo</div>
              )}
            </div>
            <div
              className={`text-base font-mono font-bold tabular-nums ${currentTurn === "b" && gameState.phase === "playing" && timers.b <= 20 ? "animate-pulse" : ""}`}
              style={{ color: currentTurn === "b" && gameState.phase === "playing" && timers.b <= 20 ? "#dc2626" : playerTimerColor("b") }}
            >
              {formatTime(timers.b)}
            </div>
          </div>

          {/* Captured by white (black pieces taken) */}
          <div className="hidden lg:block">
            <CapturedPanel pieces={captured.w} label="WHITE TOOK" th={th} />
          </div>
        </div>

        {/* Board column */}
        <div className="order-1 lg:order-2 w-full flex flex-col items-center px-0.5 sm:px-0" style={{ maxWidth: "min(100%, 540px)" }}>
          {/* File labels top */}
          <div className="flex w-full mb-0.5 pl-[14px] sm:pl-[20px] pr-[14px] sm:pr-[20px]">
            {files.map((f) => (
              <div key={f} className="flex-1 text-center text-[9px] font-mono" style={{ color: th.textMuted }}>{f}</div>
            ))}
          </div>

          <div className="flex w-full">
            {/* Rank labels left */}
            <div className="flex flex-col justify-around mr-0.5 w-[14px] sm:w-[20px] shrink-0">
              {ranks.map((r) => (
                <div key={r} className="text-[9px] font-mono text-right pr-0.5 sm:pr-1 leading-none" style={{ color: th.textMuted }}>{r}</div>
              ))}
            </div>

            {/* Board */}
            <div className="flex-1 min-w-0">{renderBoard(gameState.phase === "review" ? reviewBoard : undefined)}</div>

            {/* Rank labels right */}
            <div className="flex flex-col justify-around ml-0.5 w-[14px] sm:w-[20px] shrink-0">
              {ranks.map((r) => (
                <div key={r} className="text-[9px] font-mono pl-0.5 sm:pl-1 leading-none" style={{ color: th.textMuted }}>{r}</div>
              ))}
            </div>
          </div>

          {/* File labels bottom */}
          <div className="flex w-full mt-0.5 pl-[14px] sm:pl-[20px] pr-[14px] sm:pr-[20px]">
            {files.map((f) => (
              <div key={f} className="flex-1 text-center text-[9px] font-mono" style={{ color: th.textMuted }}>{f}</div>
            ))}
          </div>

          {/* Controls */}
          <div className="flex gap-1.5 mt-3 flex-wrap justify-center">
            {gameState.phase === "review" ? (
              <>
                <Tip label="Previous move">
                  <button
                    onClick={reviewPrev}
                    disabled={reviewIdx < 0}
                    className="flex items-center gap-1 px-3 py-2 text-[10px] font-mono border transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                    style={{ border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText }}
                    onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlHoverBorder; el.style.color = th.ctrlHoverText; }}
                    onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlBorder; el.style.color = th.ctrlText; }}
                  >
                    <ChevronLeft className="w-3 h-3" /> PREV
                  </button>
                </Tip>
                <div className="flex items-center justify-center px-4 py-2 text-[10px] font-mono border"
                  style={{ border: `1px solid ${th.surfaceBorder}`, color: th.textMuted }}>
                  MOVE {reviewIdx + 1} / {reviewSnaps.length}
                </div>
                <Tip label="Next move">
                  <button
                    onClick={reviewNext}
                    disabled={reviewIdx >= reviewSnaps.length - 1}
                    className="flex items-center gap-1 px-3 py-2 text-[10px] font-mono border transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                    style={{ border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText }}
                    onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlHoverBorder; el.style.color = th.ctrlHoverText; }}
                    onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlBorder; el.style.color = th.ctrlText; }}
                  >
                    NEXT <ChevronRight className="w-3 h-3" />
                  </button>
                </Tip>
                <Tip label="Exit review mode">
                  <button
                    onClick={exitReview}
                    className="flex items-center gap-1 px-3 py-2 text-[10px] font-mono border transition-all hover:opacity-80 ml-2"
                    style={{ border: `1px solid ${th.accentBorder}`, color: th.accentText, background: th.accentBg }}
                  >
                    <X className="w-3 h-3" /> EXIT
                  </button>
                </Tip>
              </>
            ) : (
              <>
                {gameState.mode !== "online" && (
                  <Tip label="Undo last move">
                    <button
                      onClick={handleUndo}
                      disabled={chess.history().length === 0 || isAiThinking}
                      className="flex items-center gap-1 px-3 py-2 text-[10px] font-mono border transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                      style={{ border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText }}
                      onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlHoverBorder; el.style.color = th.ctrlHoverText; }}
                      onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlBorder; el.style.color = th.ctrlText; }}
                    >
                      <RotateCcw className="w-3 h-3" /> UNDO
                    </button>
                  </Tip>
                )}
                {gameState.mode === "pve" && (
                  <Tip label="Show best move hint">
                    <button
                      onClick={handleHint}
                      disabled={!isPlayerTurn() || isAiThinking}
                      className="flex items-center gap-1 px-3 py-2 text-[10px] font-mono border transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                      style={{ border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText }}
                      onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = "#d97706"; el.style.color = "#d97706"; }}
                      onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlBorder; el.style.color = th.ctrlText; }}
                    >
                      <Lightbulb className="w-3 h-3" /> HINT
                    </button>
                  </Tip>
                )}
                {gameState.mode === "online" && (
                  <Tip label={outgoingDrawOffer ? "Draw offer pending" : "Offer a draw to opponent"}>
                    <button
                      onClick={handleOfferDraw}
                      disabled={outgoingDrawOffer || incomingDrawOffer}
                      className="flex items-center gap-1 px-3 py-2 text-[10px] font-mono border transition-all disabled:opacity-40"
                      style={{ border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText }}
                      onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlHoverBorder; el.style.color = th.ctrlHoverText; }}
                      onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlBorder; el.style.color = th.ctrlText; }}
                    >
                      <Handshake className="w-3 h-3" /> {outgoingDrawOffer ? "DRAW SENT" : "DRAW"}
                    </button>
                  </Tip>
                )}
                <Tip label="Resign current game">
                  <button
                    onClick={handleResign}
                    disabled={isAiThinking}
                    className="flex items-center gap-1 px-3 py-2 text-[10px] font-mono border transition-all disabled:opacity-30"
                    style={{ border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText }}
                    onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = "#ef444488"; el.style.color = "#ef4444"; }}
                    onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlBorder; el.style.color = th.ctrlText; }}
                  >
                    <Flag className="w-3 h-3" /> RESIGN
                  </button>
                </Tip>
                {gameState.mode !== "online" && (
                  <Tip label="Restart with same settings">
                    <button
                      onClick={handleReset}
                      className="flex items-center gap-1 px-3 py-2 text-[10px] font-mono border transition-all"
                      style={{ border: `1px solid ${th.ctrlBorder}`, color: th.ctrlText }}
                      onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = "#a855f788"; el.style.color = "#a855f7"; }}
                      onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = th.ctrlBorder; el.style.color = th.ctrlText; }}
                    >
                      <RefreshCw className="w-3 h-3" /> RESET
                    </button>
                  </Tip>
                )}
              </>
            )}
          </div>

          {/* Mobile: captured + log (collapsible) */}
          <div className="lg:hidden w-full mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <CapturedPanel pieces={captured.w} label="WHITE TOOK" th={th} />
              <CapturedPanel pieces={captured.b} label="BLACK TOOK" th={th} />
            </div>

            <div className="rounded-sm" style={{ background: th.surface, border: `1px solid ${th.surfaceBorder}` }}>
              <button
                onClick={() => setLogExpanded(!logExpanded)}
                className="w-full flex items-center justify-between px-3 py-2"
              >
                <span className="text-[10px] font-mono tracking-widest uppercase" style={{ color: th.textAccent }}>
                  // Move Log ({moveHistory.length} moves)
                </span>
                {logExpanded ? <ChevronUp className="w-3 h-3" style={{ color: th.textMuted }} /> : <ChevronDown className="w-3 h-3" style={{ color: th.textMuted }} />}
              </button>
              {logExpanded && (
                <div ref={mobileHistoryRef} className="px-3 pb-3 overflow-y-auto max-h-36">
                  {moveHistory.length === 0 ? (
                    <span className="text-[10px] font-mono" style={{ color: th.textMuted }}>No moves yet</span>
                  ) : (
                    Array.from({ length: Math.ceil(moveHistory.length / 2) }).map((_, i) => (
                      <div key={i} className="flex gap-2 text-[10px] font-mono py-0.5">
                        <span className="w-5" style={{ color: th.textMuted }}>{i + 1}.</span>
                        <span style={{ color: th.accentText }} className="w-10">{moveHistory[i * 2]}</span>
                        <span style={{ color: th.enemy }}>{moveHistory[i * 2 + 1] ?? ""}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {isOnline && activeMatch && (
              <MatchChatPanel
                matchId={activeMatch.id}
                myUserId={activeIdentity.id}
                myDisplayName={activeIdentity.name}
                compact
                isMatchEnded={activeMatch.status === "COMPLETED" || activeMatch.status === "ABORTED"}
                onChatCommand={handleChatCommand}
                onNewOpponentMessage={handleNewOpponentChatMessage}
              />
            )}
          </div>
        </div>

        {/* Right panel */}
        <div className={`w-full ${isOnline ? "lg:w-64 xl:w-72" : "lg:w-48 xl:w-52"} order-3 flex flex-col gap-2`}>
          {/* White timer */}
          <div className="flex-1 lg:flex-none rounded-lg px-3 py-2.5 flex items-center justify-between transition-colors"
            style={{
              background: currentTurn === "w" && gameState.phase === "playing" && timers.w <= 20
                ? "rgba(220, 38, 38, 0.12)"
                : th.surface,
              border: `1px solid ${currentTurn === "w" && gameState.phase === "playing" && timers.w <= 20 ? "#dc2626" : currentTurn === "w" && gameState.phase === "playing" ? th.accentBorder : th.surfaceBorder}`,
            }}>
            <div className="min-w-0 pr-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider truncate" style={{ color: th.textMuted }}>
                ◻ {isOnline && activeMatch ? activeMatch.whitePlayer.name : "WHITE"}
              </div>
              {gameState.mode === "pvp" && (
                <div className="text-[10px]" style={{ color: th.textMuted }}>Player 1</div>
              )}
              {isOnline && activeMatch?.whitePlayer.rating !== undefined && (
                <div className="text-[10px]" style={{ color: th.textMuted }}>{activeMatch.whitePlayer.rating} Elo</div>
              )}
            </div>
            <div
              className={`text-base font-mono font-bold tabular-nums ${currentTurn === "w" && gameState.phase === "playing" && timers.w <= 20 ? "animate-pulse" : ""}`}
              style={{ color: currentTurn === "w" && gameState.phase === "playing" && timers.w <= 20 ? "#dc2626" : playerTimerColor("w") }}
            >
              {formatTime(timers.w)}
            </div>
          </div>

          {/* Captured by black */}
          <div className="hidden lg:block">
            <CapturedPanel pieces={captured.b} label="BLACK TOOK" th={th} />
          </div>

          {/* Move log — desktop */}
          <div className="hidden lg:flex flex-col rounded-sm flex-1" style={{ background: th.surface, border: `1px solid ${th.surfaceBorder}`, minHeight: "180px" }}>
            <div className="px-3 pt-2.5 pb-1.5 border-b text-[10px] font-mono tracking-widest uppercase flex items-center gap-1.5"
              style={{ borderColor: th.surfaceBorder, color: th.textAccent }}>
              <Clock className="w-3 h-3" />
              Move Log
            </div>
            <div ref={desktopHistoryRef} className="flex-1 p-2 overflow-y-auto" style={{ maxHeight: "240px" }}>
              {moveHistory.length === 0 ? (
                <span className="text-[10px] font-mono" style={{ color: th.textMuted }}>No moves yet.</span>
              ) : (
                Array.from({ length: Math.ceil(moveHistory.length / 2) }).map((_, i) => (
                  <div key={i} className="flex gap-2 text-[10px] font-mono py-[3px] hover:bg-white/5 rounded-sm px-1">
                    <span className="w-5 shrink-0" style={{ color: th.textMuted }}>{i + 1}.</span>
                    <span className="w-10 shrink-0" style={{ color: th.accentText }}>{moveHistory[i * 2]}</span>
                    <span style={{ color: th.enemy }}>{moveHistory[i * 2 + 1] ?? ""}</span>
                  </div>
                ))
              )}
            </div>
            <div className="px-3 py-2 border-t text-[10px] font-mono" style={{ borderColor: th.surfaceBorder, color: th.textMuted }}>
              {moveHistory.length} moves{gameState.mode === "pve" ? ` · Depth ${diff.depth}` : gameState.mode === "online" ? " · Authoritative Sync" : ""}
            </div>
          </div>

          {isOnline && activeMatch && (
            <div className="hidden lg:block">
              <MatchChatPanel
                matchId={activeMatch.id}
                myUserId={activeIdentity.id}
                myDisplayName={activeIdentity.name}
                isMatchEnded={activeMatch.status === "COMPLETED" || activeMatch.status === "ABORTED"}
                onChatCommand={handleChatCommand}
                onNewOpponentMessage={handleNewOpponentChatMessage}
              />
            </div>
          )}
        </div>
      </div>

      {/* Floating pointer drag piece ghost (works smoothly on both Mobile Touch & PC Mouse) */}
      {pointerDrag?.active && (
        <div
          className="fixed pointer-events-none z-50 w-14 h-14 -translate-x-1/2 -translate-y-1/2 drop-shadow-2xl"
          style={{ left: pointerDrag.curX, top: pointerDrag.curY }}
        >
          <PieceSVG type={pointerDrag.piece.type} color={pointerDrag.piece.color} th={th} />
        </div>
      )}

      {/* ── Promotion Modal ── */}
      {promotionPending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="rounded-sm p-5 text-center" style={{ background: th.surface, border: `1px solid ${th.accentBorder}`, boxShadow: `0 0 40px ${th.accentBg}` }}>
            <div className="text-[10px] font-mono tracking-widest uppercase mb-3" style={{ color: th.textAccent }}>// Promote Pawn</div>
            <div className="flex gap-2">
              {(["q","r","b","n"] as PieceSymbol[]).map((p) => (
                <button key={p} onClick={() => handlePromotion(p)}
                  className="w-14 h-14 border transition-all"
                  style={{ border: `1px solid ${th.ctrlBorder}` }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = th.accentBorder; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = th.ctrlBorder; }}
                >
                  <PieceSVG type={p} color={chess.turn()} th={th} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Animated Game Over Overlay ── */}
      {gameState.phase === "over" && (() => {
        const isOnlineOrAi = gameState.mode === "online" || gameState.mode === "pve";
        const myWinColor = gameState.playerColor === "w" ? "WHITE" : "BLACK";
        const didWin = gameState.winner === myWinColor;
        const isDraw = !gameState.winner;

        const isAborted = gameState.endReason === "aborted";
        const headline = isAborted
          ? "Match Aborted"
          : isDraw
            ? "Draw"
            : isOnlineOrAi
              ? didWin
                ? "You Win!"
                : "You Lost"
              : gameState.winner === "WHITE"
                ? "White Wins"
                : "Black Wins";

        const reasonLabel =
          isAborted
            ? "Mutual Disconnection — Unrated"
            : gameState.endReason === "checkmate"
              ? "By Checkmate"
              : gameState.endReason === "stalemate"
                ? "By Stalemate"
                : gameState.endReason === "resign"
                  ? gameState.mode === "online" && gameState.resignedBy
                    ? gameState.resignedBy === activeIdentity.id
                      ? "You resigned"
                      : `${activeMatch ? (activeMatch.whitePlayer.id === gameState.resignedBy ? activeMatch.whitePlayer.name : activeMatch.blackPlayer.name) : "Opponent"} resigned`
                    : "By Resignation"
                  : gameState.endReason === "forfeit" || gameState.endReason === "abandonment"
                    ? gameState.forfeitedBy === activeIdentity.id
                      ? "Match left (Forfeit)"
                      : "Opponent left the match (Forfeit)"
                    : gameState.endReason === "timeout"
                      ? "On Time"
                      : "Draw by Agreement";

        const epaDeltaBadge =
          gameState.mode === "online" || gameState.mode === "pve"
            ? isAborted
              ? "0 EPA"
              : isDraw
                ? "+0.5 EPA"
                : didWin
                  ? "+1 EPA"
                  : "-1 EPA (min 0)"
            : null;

        const accentBadgeColor = isDraw
          ? "#64748b"
          : isOnlineOrAi
            ? didWin
              ? "#10b981"
              : "#ef4444"
            : th.accent;

        return (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.86, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              className="w-full max-w-sm rounded-2xl p-6 sm:p-7 text-center relative overflow-hidden"
              style={{
                background: th.surface,
                border: `1px solid ${th.surfaceBorder}`,
                boxShadow: `0 20px 60px rgba(0,0,0,0.45), 0 0 40px ${accentBadgeColor}33`,
              }}
            >
              <motion.div
                initial={{ scale: 0, rotate: -20 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 360, damping: 18, delay: 0.08 }}
                className="w-14 h-14 rounded-2xl mx-auto mb-4 flex items-center justify-center"
                style={{ background: `${accentBadgeColor}20`, border: `1px solid ${accentBadgeColor}55` }}
              >
                <Trophy className="w-7 h-7" style={{ color: accentBadgeColor }} />
              </motion.div>

              <motion.h2
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.14, duration: 0.25 }}
                className="text-2xl sm:text-3xl font-black tracking-tight mb-1"
                style={{ color: th.textPrimary }}
              >
                {headline}
              </motion.h2>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.2 }}
                className="text-xs font-semibold uppercase tracking-widest mb-1"
                style={{ color: accentBadgeColor }}
              >
                {reasonLabel}
              </motion.div>

              <div className="text-[11px] font-mono mb-6 flex items-center justify-center gap-2" style={{ color: th.textMuted }}>
                <span>{moveHistory.length} moves played</span>
                {epaDeltaBadge && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    style={{ background: `${accentBadgeColor}20`, color: accentBadgeColor }}
                  >
                    {epaDeltaBadge}
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={() => {
                      if (gameState.mode === "online") {
                        void handleOnlineRematch();
                      } else {
                        handleReset();
                      }
                    }}
                    disabled={Boolean(rematchSentChallenge)}
                    className="py-2.5 px-3 rounded-xl text-xs font-bold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-1.5 shadow-sm"
                    style={{ background: th.accent }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{rematchSentChallenge ? "Rematch Sent" : "Rematch"}</span>
                  </button>
                  <button
                    onClick={handleNextMatch}
                    className="py-2.5 px-3 rounded-xl text-xs font-bold border transition-all hover:opacity-85 active:scale-[0.98] flex items-center justify-center gap-1.5"
                    style={{
                      borderColor: th.accentBorder,
                      color: th.accentText,
                      background: th.accentBg,
                    }}
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>Next Match</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={handleNewSettings}
                    className="py-2 px-3 rounded-xl text-xs font-semibold border transition-all hover:opacity-80"
                    style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
                  >
                    New Settings
                  </button>
                  {reviewSnaps.length > 0 && (
                    <button
                      onClick={enterReview}
                      className="py-2 px-3 rounded-xl text-xs font-semibold border transition-all hover:opacity-80"
                      style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
                    >
                      Analyze
                    </button>
                  )}
                  {onOpenDashboard ? (
                    <button
                      onClick={onOpenDashboard}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all hover:opacity-80 ${reviewSnaps.length === 0 ? "" : "col-span-2"}`}
                      style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
                    >
                      Home Hub
                    </button>
                  ) : (
                    <button
                      onClick={handleQuit}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all hover:opacity-80 ${reviewSnaps.length === 0 ? "" : "col-span-2"}`}
                      style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
                    >
                      Menu
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        );
      })()}
      {/* ── Confirmation Dialog (Resign / Leave / Draw Offer) ── */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div
            className="w-full max-w-xs rounded-2xl p-5 border shadow-2xl space-y-4 text-center"
            style={{ background: th.surface, borderColor: th.surfaceBorder, color: th.textPrimary }}
          >
            <div className="text-base font-bold">
              {confirmAction === "resign"
                ? "Resign Match?"
                : confirmAction === "leave"
                  ? "Leave Active Match?"
                  : "Offer Draw?"}
            </div>
            <p className="text-xs leading-relaxed" style={{ color: th.textMuted }}>
              {confirmAction === "resign"
                ? "Resigning will immediately end the match and award the win to your opponent."
                : confirmAction === "leave"
                  ? "Leaving an active match counts as a forfeit and awards the win to your opponent."
                  : "Send a draw offer to your opponent? Both players receive +0.5 EPA if accepted."}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setConfirmAction(null)}
                className="flex-1 py-2 rounded-xl border text-xs font-semibold"
                style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (confirmAction === "resign") executeConfirmedResign();
                  else if (confirmAction === "leave") void executeConfirmedLeaveMatch();
                  else executeConfirmedDrawOffer();
                }}
                className="flex-1 py-2 rounded-xl text-xs font-bold text-white"
                style={{ background: confirmAction === "draw" ? th.accent : "#dc2626" }}
              >
                {confirmAction === "resign"
                  ? "Confirm Resign"
                  : confirmAction === "leave"
                    ? "Leave & Forfeit"
                    : "Send Offer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {renderSocialOverlays()}
      </div>
  );
}
