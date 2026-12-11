import { Chess } from "chess.js";
import { ChessMatchRecord } from "./types";

/**
 * Formats an epoch timestamp into standard PGN Date format: "YYYY.MM.DD"
 */
export function formatPgnDate(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
}

/**
 * Formats standard Seven Tag Roster + supplementary metadata into legal PGN text.
 */
export function generatePgn(match: ChessMatchRecord): string {
  const tags: [string, string][] = [
    ["Event", match.rated ? "MONIX Grandmaster Chess Rated Match" : "MONIX Chess Casual Match"],
    ["Site", "MONIX Web OS"],
    ["Date", formatPgnDate(match.startedAt || match.endedAt || Date.now())],
    ["Round", "1"],
    ["White", match.white.displayName || "Anonymous White"],
    ["Black", match.black.displayName || "Anonymous Black"],
    ["Result", match.result],
  ];

  if (match.white.rating) {
    tags.push(["WhiteElo", String(match.white.rating)]);
  }
  if (match.black.rating) {
    tags.push(["BlackElo", String(match.black.rating)]);
  }
  if (match.timeControl) {
    tags.push(["TimeControl", match.timeControl.name || `${match.timeControl.initialSeconds}+${match.timeControl.incrementSeconds}`]);
  }
  if (match.termination) {
    tags.push(["Termination", match.termination]);
  }
  if (match.mode) {
    tags.push(["Mode", match.mode.toUpperCase()]);
  }
  if (match.finalFen) {
    tags.push(["CurrentPosition", match.finalFen]);
  }

  const tagLines = tags.map(([key, val]) => `[${key} "${val}"]`).join("\n");

  // Format move list in standard SAN pairs: "1. e4 e5 2. Nf3 Nc6 ..."
  const moveTokens: string[] = [];
  const moves = match.moves || [];
  for (let i = 0; i < moves.length; i += 2) {
    const moveNumber = Math.floor(i / 2) + 1;
    const whiteMove = moves[i];
    const blackMove = moves[i + 1];
    if (blackMove) {
      moveTokens.push(`${moveNumber}. ${whiteMove} ${blackMove}`);
    } else {
      moveTokens.push(`${moveNumber}. ${whiteMove}`);
    }
  }

  // Append final match result at the end
  const moveText = moveTokens.length > 0 ? `${moveTokens.join(" ")} ${match.result}` : match.result;

  return `${tagLines}\n\n${moveText}\n`;
}

export interface PgnValidationResult {
  isValid: boolean;
  error?: string;
  reconstructedFen?: string;
  totalMoves?: number;
  tags?: Record<string, string | null | undefined>;
}

/**
 * Validates a PGN string by reconstructing the game in chess.js.
 * Optionally compares the reconstructed board against an expected final FEN.
 */
export function validateAndReimportPgn(pgnString: string, expectedFen?: string): PgnValidationResult {
  try {
    const chess = new Chess();
    chess.loadPgn(pgnString);

    const reconstructedFen = chess.fen();
    const totalMoves = chess.history().length;
    const header = chess.header();

    // Check FEN match if expectedFen was provided
    if (expectedFen) {
      // Compare piece placement and active color (ignoring halfmove counter discrepancies if any)
      const normExpected = expectedFen.trim().split(" ").slice(0, 4).join(" ");
      const normReconstructed = reconstructedFen.trim().split(" ").slice(0, 4).join(" ");

      if (normExpected !== normReconstructed) {
        return {
          isValid: false,
          error: `FEN mismatch: expected "${expectedFen}" but got "${reconstructedFen}"`,
          reconstructedFen,
          totalMoves,
          tags: header,
        };
      }
    }

    return {
      isValid: true,
      reconstructedFen,
      totalMoves,
      tags: header,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      isValid: false,
      error: `Failed to parse PGN: ${message}`,
    };
  }
}

/**
 * Copies PGN to user clipboard.
 */
export async function copyPgnToClipboard(pgn: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(pgn);
      return true;
    }
    const textArea = document.createElement("textarea");
    textArea.value = pgn;
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand("copy");
    document.body.removeChild(textArea);
    return true;
  } catch (e) {
    console.error("Clipboard write error:", e);
    return false;
  }
}

/**
 * Triggers a browser file download of the PGN content.
 */
export function downloadPgnFile(filename: string, pgn: string): void {
  const blob = new Blob([pgn], { type: "application/x-chess-pgn;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".pgn") ? filename : `${filename}.pgn`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
