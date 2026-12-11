/**
 * MONIX GRANDMASTER CHESS — TRUSTED RULES ENGINE
 * Encapsulates chess.js for authoritative validation, game-ending adjudication,
 * and accurate threefold repetition replay.
 */

import { Chess, Square, Move } from "chess.js";
import { MatchError, MatchMove, ActiveColor, TerminationReason, MatchResult } from "./types";

export const START_POSITION_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export interface MoveExecutionResult {
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenAfter: string;
  nextActiveColor: ActiveColor;
  isCheck: boolean;
  isGameOver: boolean;
  result: MatchResult | null;
  terminationReason: TerminationReason | null;
  canClaimThreefold: boolean;
  canClaimFiftyMoveRule: boolean;
}

/**
 * Replays a trusted move history from initial position.
 * This guarantees that internal repetition history is accurately preserved,
 * since instantiating `new Chess(fen)` loses past position repetition counts.
 */
export function replayMoveHistory(moves: MatchMove[], initialFen: string = START_POSITION_FEN): Chess {
  const chess = new Chess(initialFen);
  for (const m of moves) {
    const res = chess.move({
      from: m.from,
      to: m.to,
      promotion: m.promotion,
    });
    if (!res) {
      // Fallback to SAN if UCI parsing had formatting variances
      const sanRes = chess.move(m.san);
      if (!sanRes) {
        throw new Error(`Corrupted move history at ply ${m.ply}: move ${m.san} could not be replayed.`);
      }
    }
  }
  return chess;
}

/**
 * Validates and executes a move against trusted move history.
 */
export function validateAndApplyMove(
  existingMoves: MatchMove[],
  expectedCurrentFen: string,
  moveInput: { from: string; to: string; promotion?: string },
  initialFen: string = START_POSITION_FEN
): MoveExecutionResult {
  // Validate square syntax
  const squareRegex = /^[a-h][1-8]$/;
  if (!squareRegex.test(moveInput.from) || !squareRegex.test(moveInput.to)) {
    throw new MatchError("INVALID_MOVE_INPUT", `Invalid square notation: from="${moveInput.from}", to="${moveInput.to}".`);
  }

  if (moveInput.promotion && !["q", "r", "b", "n"].includes(moveInput.promotion.toLowerCase())) {
    throw new MatchError("INVALID_MOVE_INPUT", `Invalid promotion piece: "${moveInput.promotion}".`);
  }

  // Reconstruct game from trusted move history to ensure accurate repetition counts
  const chess = replayMoveHistory(existingMoves, initialFen);

  // Sanity check: reconstructed FEN must match expected current FEN
  if (chess.fen() !== expectedCurrentFen) {
    throw new MatchError(
      "STALE_PLY",
      `Position mismatch. Replayed state: "${chess.fen()}", Match doc state: "${expectedCurrentFen}".`
    );
  }

  const activeColorBefore = chess.turn() as ActiveColor;

  // Attempt the move on the trusted engine
  let moveResult: Move | null = null;
  try {
    moveResult = chess.move({
      from: moveInput.from as Square,
      to: moveInput.to as Square,
      promotion: moveInput.promotion?.toLowerCase(),
    });
  } catch (err: any) {
    throw new MatchError("ILLEGAL_MOVE", `Move execution failed: ${err.message || "Illegal move"}`);
  }

  if (!moveResult) {
    throw new MatchError("ILLEGAL_MOVE", `Move from ${moveInput.from} to ${moveInput.to} is illegal.`);
  }

  const fenAfter = chess.fen();
  const nextActiveColor = chess.turn() as ActiveColor;
  const san = moveResult.san;
  const uci = `${moveResult.from}${moveResult.to}${moveResult.promotion || ""}`;
  const isCheck = chess.inCheck();

  // ─── Game Over Evaluation ────────────────────────────────────────────────
  let isGameOver = false;
  let result: MatchResult | null = null;
  let terminationReason: TerminationReason | null = null;

  if (chess.isCheckmate()) {
    isGameOver = true;
    result = activeColorBefore === "w" ? "1-0" : "0-1";
    terminationReason = "checkmate";
  } else if (chess.isStalemate()) {
    isGameOver = true;
    result = "1/2-1/2";
    terminationReason = "stalemate";
  } else if (chess.isInsufficientMaterial()) {
    isGameOver = true;
    result = "1/2-1/2";
    terminationReason = "insufficient_material";
  }

  // Check repetition and 50-move rule
  const canClaimThreefold = chess.isThreefoldRepetition();
  // halfMoves: half-moves since last pawn advance or capture (100 = 50 full moves)
  const halfMoves = getHalfMoveClock(chess);
  const canClaimFiftyMoveRule = halfMoves >= 100;

  return {
    san,
    uci,
    from: moveResult.from,
    to: moveResult.to,
    promotion: moveResult.promotion,
    fenAfter,
    nextActiveColor,
    isCheck,
    isGameOver,
    result,
    terminationReason,
    canClaimThreefold,
    canClaimFiftyMoveRule,
  };
}

/**
 * Extracts half-move clock from current chess position FEN (5th field).
 */
export function getHalfMoveClock(chess: Chess): number {
  const parts = chess.fen().split(" ");
  if (parts.length >= 5) {
    const parsed = parseInt(parts[4], 10);
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Checks if a player has insufficient material to deliver checkmate,
 * used for FIDE Article 6.9: If a player times out, but the opponent cannot
 * possibly deliver checkmate, the game is declared a draw.
 */
export function hasInsufficientMatingMaterial(chess: Chess, color: ActiveColor): boolean {
  const board = chess.board();
  const pieces: string[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color) {
        pieces.push(p.type);
      }
    }
  }

  // Lone king
  if (pieces.length === 1 && pieces[0] === "k") {
    return true;
  }

  // King + single knight
  if (pieces.length === 2 && pieces.includes("k") && pieces.includes("n")) {
    return true;
  }

  // King + single bishop
  if (pieces.length === 2 && pieces.includes("k") && pieces.includes("b")) {
    return true;
  }

  return false;
}

/**
 * Generates standard PGN string from move history.
 */
export function generatePGN(
  whiteName: string,
  blackName: string,
  result: MatchResult | "*",
  moves: MatchMove[],
  dateStr = new Date().toISOString().split("T")[0]
): string {
  const headers = [
    `[Event "MONIX Grandmaster Online Match"]`,
    `[Site "MONIX Web OS"]`,
    `[Date "${dateStr}"]`,
    `[White "${whiteName}"]`,
    `[Black "${blackName}"]`,
    `[Result "${result}"]`,
  ];

  const movePairs: string[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    const moveNum = Math.floor(i / 2) + 1;
    const whiteMove = moves[i].san;
    const blackMove = moves[i + 1] ? ` ${moves[i + 1].san}` : "";
    movePairs.push(`${moveNum}. ${whiteMove}${blackMove}`);
  }

  return `${headers.join("\n")}\n\n${movePairs.join(" ")} ${result}`;
}
