import React, { useState, useEffect, useMemo, useRef } from "react";
import { Chess, Square, PieceSymbol } from "chess.js";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Play,
  Pause,
  RotateCw,
  Copy,
  Download,
  Check,
  Award,
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";
import { ChessMatchRecord } from "./types";
import { PieceSVG, ThemeConfig, DARK_THEME } from "./PieceSVG";
import { copyPgnToClipboard, downloadPgnFile } from "./pgn";

interface ReplayStep {
  fen: string;
  san: string;
  from?: Square;
  to?: Square;
  captured?: PieceSymbol;
  capturedBy?: "w" | "b";
  inCheck: boolean;
  checkSquare?: Square;
}

interface ChessReplayViewProps {
  match: ChessMatchRecord;
  onClose?: () => void;
  th?: ThemeConfig;
  onOpenOpponent?: (opponentUid: string) => void;
}

export default function ChessReplayView({
  match,
  onClose,
  th = DARK_THEME,
  onOpenOpponent,
}: ChessReplayViewProps) {
  const [flipped, setFlipped] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [copiedFen, setCopiedFen] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const autoPlayRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const notationListRef = useRef<HTMLDivElement>(null);

  // Precompute all replay states from starting position
  const replaySteps = useMemo(() => {
    const steps: ReplayStep[] = [];
    const chess = new Chess();

    // Initial position (step -1)
    steps.push({
      fen: chess.fen(),
      san: "Start",
      inCheck: false,
    });

    for (const moveSan of match.moves || []) {
      try {
        const moveRes = chess.move(moveSan);
        let checkSq: Square | undefined = undefined;

        if (chess.inCheck()) {
          const turn = chess.turn();
          const board = chess.board();
          outer: for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
              const p = board[r][c];
              if (p?.type === "k" && p.color === turn) {
                checkSq = (String.fromCharCode(97 + c) + (8 - r)) as Square;
                break outer;
              }
            }
          }
        }

        steps.push({
          fen: chess.fen(),
          san: moveSan,
          from: moveRes.from as Square,
          to: moveRes.to as Square,
          captured: moveRes.captured ? (moveRes.captured as PieceSymbol) : undefined,
          capturedBy: moveRes.captured ? (moveRes.color as "w" | "b") : undefined,
          inCheck: chess.inCheck(),
          checkSquare: checkSq,
        });
      } catch (err) {
        console.warn(`[Replay] Failed to play move ${moveSan}:`, err);
        break;
      }
    }

    return steps;
  }, [match.moves]);

  // Current step index: 0 = initial position, 1..n = after move[i-1]
  const [currentIndex, setCurrentIndex] = useState(replaySteps.length - 1);

  // Sync to final step on initial mount or match change
  useEffect(() => {
    setCurrentIndex(replaySteps.length - 1);
    setIsPlaying(false);
  }, [match.id, replaySteps.length]);

  // Autoplay timer
  useEffect(() => {
    if (!isPlaying) {
      if (autoPlayRef.current) clearInterval(autoPlayRef.current);
      return;
    }

    autoPlayRef.current = setInterval(() => {
      setCurrentIndex((curr) => {
        if (curr >= replaySteps.length - 1) {
          setIsPlaying(false);
          return curr;
        }
        return curr + 1;
      });
    }, 1200);

    return () => {
      if (autoPlayRef.current) clearInterval(autoPlayRef.current);
    };
  }, [isPlaying, replaySteps.length]);

  // Reconstructed board for display
  const currentStep = replaySteps[currentIndex] || replaySteps[0];
  const displayChess = useMemo(() => {
    const c = new Chess();
    c.load(currentStep.fen);
    return c;
  }, [currentStep.fen]);

  const boardGrid = displayChess.board();

  // Scroll active move into view in notation list
  useEffect(() => {
    if (notationListRef.current) {
      const activeEl = notationListRef.current.querySelector(".active-replay-move");
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }
  }, [currentIndex]);

  const handleCopyFen = async () => {
    try {
      if (navigator?.clipboard) {
        await navigator.clipboard.writeText(currentStep.fen);
        setCopiedFen(true);
        setTimeout(() => setCopiedFen(false), 2000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleCopyPgn = async () => {
    const success = await copyPgnToClipboard(match.pgn);
    if (success) {
      setCopiedPgn(true);
      setTimeout(() => setCopiedPgn(false), 2000);
    }
  };

  const handleDownloadPgn = () => {
    downloadPgnFile(`monix-match-${match.id}.pgn`, match.pgn);
  };

  // Turn calculation for current position
  const currentTurn = displayChess.turn();
  const isFinalStep = currentIndex === replaySteps.length - 1;

  // Captured pieces up to currentIndex
  const capturedPieces = useMemo(() => {
    const cap = { w: [] as PieceSymbol[], b: [] as PieceSymbol[] };
    for (let i = 1; i <= currentIndex; i++) {
      const step = replaySteps[i];
      if (step.captured && step.capturedBy) {
        cap[step.capturedBy].push(step.captured);
      }
    }
    return cap;
  }, [currentIndex, replaySteps]);

  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div
      className="flex flex-col h-full w-full select-none overflow-hidden"
      style={{ background: th.bg, color: th.textPrimary }}
    >
      {/* Top Header Bar */}
      <div
        className="flex items-center justify-between px-4 py-2.5 border-b"
        style={{ background: th.surface, borderColor: th.surfaceBorder }}
      >
        <div className="flex items-center gap-3">
          {onClose && (
            <button
              onClick={onClose}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono border rounded transition-all hover:opacity-80"
              style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Archive</span>
            </button>
          )}
          <div className="flex items-center gap-2">
            <span
              className="text-xs font-bold font-mono uppercase tracking-wider px-2 py-0.5 rounded"
              style={{
                background:
                  match.result === "1-0"
                    ? "rgba(0,229,255,0.15)"
                    : match.result === "0-1"
                    ? "rgba(255,0,128,0.15)"
                    : "rgba(255,255,255,0.1)",
                color:
                  match.result === "1-0"
                    ? th.accent
                    : match.result === "0-1"
                    ? th.enemy
                    : th.textPrimary,
                border: `1px solid ${
                  match.result === "1-0"
                    ? th.accentBorder
                    : match.result === "0-1"
                    ? "rgba(255,0,128,0.4)"
                    : th.surfaceBorder
                }`,
              }}
            >
              {match.result}
            </span>
            <span className="text-xs font-mono" style={{ color: th.textSecondary }}>
              Termination: <b className="uppercase">{match.termination}</b>
            </span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded border" style={{ borderColor: th.surfaceBorder, color: th.textMuted }}>
              {match.timeControl?.name || "10 min | Rapid"}
            </span>
            {match.rated && (
              <span className="flex items-center gap-1 text-[11px] font-mono text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                Rated Match
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setFlipped((f) => !f)}
            title="Flip Board Perspective"
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-mono border rounded transition-all hover:opacity-80"
            style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Flip Board</span>
          </button>
          <button
            onClick={handleCopyFen}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-mono border rounded transition-all hover:opacity-80"
            style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
          >
            {copiedFen ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedFen ? "Copied FEN" : "Copy FEN"}</span>
          </button>
          <button
            onClick={handleCopyPgn}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-mono border rounded transition-all hover:opacity-80"
            style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
          >
            {copiedPgn ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedPgn ? "Copied PGN" : "Copy PGN"}</span>
          </button>
          <button
            onClick={handleDownloadPgn}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-mono border rounded transition-all hover:opacity-80"
            style={{ borderColor: th.accentBorder, color: th.accentText, background: th.accentBg }}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Download .pgn</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden p-3 gap-3">
        {/* Left: Replay Board & Players Panel */}
        <div className="flex-1 flex flex-col items-center justify-center min-w-0">
          {/* Black Player Banner */}
          <div
            className="w-full max-w-[480px] mb-1.5 px-3 py-1.5 rounded flex items-center justify-between border"
            style={{ background: th.surface, borderColor: th.surfaceBorder }}
          >
            <div className="flex items-center gap-2">
              <div
                className="w-3 h-3 rounded-full border"
                style={{ background: th.bFill, borderColor: th.bStroke }}
              />
              <button
                onClick={() => onOpenOpponent?.(match.black.uid)}
                className="text-xs font-mono font-bold hover:underline truncate max-w-[180px]"
                style={{ color: th.textPrimary }}
              >
                {match.black.displayName}
              </button>
              <span className="text-[11px] font-mono" style={{ color: th.textMuted }}>
                ({match.black.rating})
              </span>
              {match.black.ratingDelta !== undefined && (
                <span
                  className="text-[10px] font-mono font-bold"
                  style={{
                    color: match.black.ratingDelta >= 0 ? "#4ade80" : "#f87171",
                  }}
                >
                  {match.black.ratingDelta > 0 ? `+${match.black.ratingDelta}` : match.black.ratingDelta}
                </span>
              )}
            </div>
            {/* Captured by White */}
            <div className="flex items-center gap-0.5">
              {capturedPieces.w.slice(-6).map((p, idx) => (
                <div key={idx} className="w-4 h-4">
                  <PieceSVG type={p} color="b" th={th} />
                </div>
              ))}
            </div>
          </div>

          {/* 8x8 Chessboard */}
          <div
            className="relative w-full max-w-[480px] aspect-square rounded shadow-2xl overflow-hidden border"
            style={{ borderColor: th.surfaceBorder }}
          >
            <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
              {ranks.map((rank) =>
                files.map((fileIdx) => {
                  const fileLetter = String.fromCharCode(97 + fileIdx);
                  const sq = `${fileLetter}${rank}` as Square;
                  const isLight = (fileIdx + rank) % 2 !== 0;
                  const piece = boardGrid[8 - rank]?.[fileIdx];

                  const isLastMoveSquare =
                    currentStep.from === sq || currentStep.to === sq;
                  const isCheckSquare =
                    currentStep.inCheck && currentStep.checkSquare === sq;

                  return (
                    <div
                      key={sq}
                      className="relative flex items-center justify-center"
                      style={{
                        background: isCheckSquare
                          ? th.checkBg
                          : isLastMoveSquare
                          ? th.lastMoveBg
                          : isLight
                          ? th.squareLight
                          : th.squareDark,
                        border: isCheckSquare
                          ? `2px solid ${th.checkBorder}`
                          : isLastMoveSquare
                          ? `1px solid ${th.lastMoveBorder}`
                          : "none",
                      }}
                    >
                      {/* Rank & File Coordinate Labels */}
                      {fileIdx === (flipped ? 7 : 0) && (
                        <span
                          className="absolute top-0.5 left-1 text-[9px] font-mono pointer-events-none opacity-40"
                          style={{ color: isLight ? th.squareDark : th.squareLight }}
                        >
                          {rank}
                        </span>
                      )}
                      {rank === (flipped ? 8 : 1) && (
                        <span
                          className="absolute bottom-0.5 right-1 text-[9px] font-mono pointer-events-none opacity-40"
                          style={{ color: isLight ? th.squareDark : th.squareLight }}
                        >
                          {fileLetter}
                        </span>
                      )}

                      {/* Chess Piece */}
                      {piece && (
                        <div className="w-[82%] h-[82%] pointer-events-none transition-transform duration-150">
                          <PieceSVG type={piece.type} color={piece.color} th={th} />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* White Player Banner */}
          <div
            className="w-full max-w-[480px] mt-1.5 px-3 py-1.5 rounded flex items-center justify-between border"
            style={{ background: th.surface, borderColor: th.surfaceBorder }}
          >
            <div className="flex items-center gap-2">
              <div
                className="w-3 h-3 rounded-full border"
                style={{ background: th.wFill, borderColor: th.wStroke }}
              />
              <button
                onClick={() => onOpenOpponent?.(match.white.uid)}
                className="text-xs font-mono font-bold hover:underline truncate max-w-[180px]"
                style={{ color: th.textPrimary }}
              >
                {match.white.displayName}
              </button>
              <span className="text-[11px] font-mono" style={{ color: th.textMuted }}>
                ({match.white.rating})
              </span>
              {match.white.ratingDelta !== undefined && (
                <span
                  className="text-[10px] font-mono font-bold"
                  style={{
                    color: match.white.ratingDelta >= 0 ? "#4ade80" : "#f87171",
                  }}
                >
                  {match.white.ratingDelta > 0 ? `+${match.white.ratingDelta}` : match.white.ratingDelta}
                </span>
              )}
            </div>
            {/* Captured by Black */}
            <div className="flex items-center gap-0.5">
              {capturedPieces.b.slice(-6).map((p, idx) => (
                <div key={idx} className="w-4 h-4">
                  <PieceSVG type={p} color="w" th={th} />
                </div>
              ))}
            </div>
          </div>

          {/* Playback Controls Bar */}
          <div
            className="w-full max-w-[480px] mt-2 px-3 py-2 rounded flex items-center justify-between border"
            style={{ background: th.surface, borderColor: th.surfaceBorder }}
          >
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setIsPlaying(false);
                  setCurrentIndex(0);
                }}
                disabled={currentIndex === 0}
                title="First Move"
                className="p-1.5 rounded border transition-all disabled:opacity-30"
                style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setIsPlaying(false);
                  setCurrentIndex((c) => Math.max(0, c - 1));
                }}
                disabled={currentIndex === 0}
                title="Previous Move"
                className="p-1.5 rounded border transition-all disabled:opacity-30"
                style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setIsPlaying((p) => !p)}
                title={isPlaying ? "Pause Autoplay" : "Start Autoplay"}
                className="px-3 py-1.5 rounded border transition-all flex items-center gap-1 text-xs font-mono"
                style={{
                  borderColor: isPlaying ? th.accentBorder : th.ctrlBorder,
                  color: isPlaying ? th.accentText : th.ctrlText,
                  background: isPlaying ? th.accentBg : "transparent",
                }}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? "Pause" : "Play"}</span>
              </button>
              <button
                onClick={() => {
                  setIsPlaying(false);
                  setCurrentIndex((c) => Math.min(replaySteps.length - 1, c + 1));
                }}
                disabled={currentIndex >= replaySteps.length - 1}
                title="Next Move"
                className="p-1.5 rounded border transition-all disabled:opacity-30"
                style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setIsPlaying(false);
                  setCurrentIndex(replaySteps.length - 1);
                }}
                disabled={currentIndex >= replaySteps.length - 1}
                title="Last Move"
                className="p-1.5 rounded border transition-all disabled:opacity-30"
                style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>

            {/* Move Counter */}
            <div className="text-right">
              <span className="text-xs font-mono font-bold" style={{ color: th.accent }}>
                {currentIndex === 0 ? "Initial Position" : `Move ${currentIndex} / ${replaySteps.length - 1}`}
              </span>
              <div className="text-[10px] font-mono" style={{ color: th.textMuted }}>
                {isFinalStep
                  ? `Game Over: ${match.result}`
                  : `${currentTurn === "w" ? "White" : "Black"} to move`}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Move Notation Sheet, Game Stats & Replay Navigation */}
        <div
          className="w-full lg:w-80 flex flex-col rounded border overflow-hidden"
          style={{ background: th.surface, borderColor: th.surfaceBorder }}
        >
          {/* Header */}
          <div
            className="px-3 py-2 border-b flex items-center justify-between"
            style={{ borderColor: th.surfaceBorder }}
          >
            <span className="text-xs font-mono font-bold tracking-wider uppercase" style={{ color: th.accent }}>
              Move Notation (SAN)
            </span>
            <span className="text-[11px] font-mono" style={{ color: th.textSecondary }}>
              {Math.ceil(match.moves.length / 2)} turns
            </span>
          </div>

          {/* Move List */}
          <div
            ref={notationListRef}
            className="flex-1 overflow-y-auto p-2 space-y-0.5 text-xs font-mono"
            style={{ maxHeight: "calc(100vh - 320px)" }}
          >
            {match.moves.length === 0 ? (
              <div className="text-center py-8 text-xs font-mono" style={{ color: th.textMuted }}>
                No moves recorded.
              </div>
            ) : (
              Array.from({ length: Math.ceil(match.moves.length / 2) }).map((_, turnIdx) => {
                const whiteMoveIdx = turnIdx * 2;
                const blackMoveIdx = turnIdx * 2 + 1;
                const whiteMove = match.moves[whiteMoveIdx];
                const blackMove = match.moves[blackMoveIdx];

                const isWhiteActive = currentIndex === whiteMoveIdx + 1;
                const isBlackActive = currentIndex === blackMoveIdx + 1;

                return (
                  <div
                    key={turnIdx}
                    className="flex items-center px-2 py-1 rounded transition-colors"
                    style={{
                      background: turnIdx % 2 === 0 ? "rgba(255,255,255,0.02)" : "transparent",
                    }}
                  >
                    <span className="w-9 text-right mr-3 opacity-40 font-mono">
                      {turnIdx + 1}.
                    </span>
                    <button
                      onClick={() => {
                        setIsPlaying(false);
                        setCurrentIndex(whiteMoveIdx + 1);
                      }}
                      className={`flex-1 text-left px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                        isWhiteActive ? "active-replay-move font-bold" : ""
                      }`}
                      style={{
                        background: isWhiteActive ? th.accentBg : "transparent",
                        color: isWhiteActive ? th.accentText : th.textPrimary,
                        border: isWhiteActive ? `1px solid ${th.accentBorder}` : "1px solid transparent",
                      }}
                    >
                      {whiteMove}
                    </button>
                    {blackMove ? (
                      <button
                        onClick={() => {
                          setIsPlaying(false);
                          setCurrentIndex(blackMoveIdx + 1);
                        }}
                        className={`flex-1 text-left px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                          isBlackActive ? "active-replay-move font-bold" : ""
                        }`}
                        style={{
                          background: isBlackActive ? th.accentBg : "transparent",
                          color: isBlackActive ? th.accentText : th.textPrimary,
                          border: isBlackActive ? `1px solid ${th.accentBorder}` : "1px solid transparent",
                        }}
                      >
                        {blackMove}
                      </button>
                    ) : (
                      <span className="flex-1" />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Current Position FEN display */}
          <div
            className="p-3 border-t text-[11px] font-mono space-y-1.5"
            style={{ borderColor: th.surfaceBorder, background: th.panel }}
          >
            <div className="flex items-center justify-between text-muted">
              <span className="text-[10px] uppercase tracking-wider" style={{ color: th.textMuted }}>
                Position FEN
              </span>
              <button
                onClick={handleCopyFen}
                className="text-[10px] flex items-center gap-1 hover:underline"
                style={{ color: th.accent }}
              >
                {copiedFen ? "Copied" : "Copy"}
              </button>
            </div>
            <div
              className="p-1.5 rounded text-[10px] break-all border leading-tight select-all font-mono"
              style={{
                background: th.bg,
                borderColor: th.surfaceBorder,
                color: th.textSecondary,
              }}
            >
              {currentStep.fen}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
