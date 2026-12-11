/**
 * MONIX GRANDMASTER CHESS — TRANSACTION STORE ABSTRACTION
 * Provides snapshot isolation, optimistic concurrency control, and atomic commits
 * for match and rating documents.
 */

import { ChessMatchDocument, PlayerRating } from "../types";

export interface TransactionContext {
  getMatch(matchId: string): Promise<ChessMatchDocument | null>;
  setMatch(match: ChessMatchDocument): void;
  getRating(uid: string): Promise<PlayerRating | null>;
  setRating(rating: PlayerRating): void;
}

export interface ITransactionStore {
  runTransaction<T>(updateFunction: (txn: TransactionContext) => Promise<T>): Promise<T>;
  getMatch(matchId: string): Promise<ChessMatchDocument | null>;
  getRating(uid: string): Promise<PlayerRating | null>;
}

/**
 * High-fidelity in-memory transactional store with optimistic concurrency control,
 * document versioning, snapshot isolation, and rollbacks on collision.
 */
export class InMemoryTransactionStore implements ITransactionStore {
  private matches = new Map<string, { doc: ChessMatchDocument; version: number }>();
  private ratings = new Map<string, { doc: PlayerRating; version: number }>();

  async getMatch(matchId: string): Promise<ChessMatchDocument | null> {
    const entry = this.matches.get(matchId);
    return entry ? JSON.parse(JSON.stringify(entry.doc)) : null;
  }

  async getRating(uid: string): Promise<PlayerRating | null> {
    const entry = this.ratings.get(uid);
    return entry ? JSON.parse(JSON.stringify(entry.doc)) : null;
  }

  /**
   * Directly sets a document without transaction (for testing/seeding).
   */
  seedMatch(match: ChessMatchDocument): void {
    const current = this.matches.get(match.matchId);
    this.matches.set(match.matchId, {
      doc: JSON.parse(JSON.stringify(match)),
      version: (current?.version ?? 0) + 1,
    });
  }

  seedRating(rating: PlayerRating): void {
    const current = this.ratings.get(rating.uid);
    this.ratings.set(rating.uid, {
      doc: JSON.parse(JSON.stringify(rating)),
      version: (current?.version ?? 0) + 1,
    });
  }

  async runTransaction<T>(
    updateFunction: (txn: TransactionContext) => Promise<T>,
    maxRetries = 5
  ): Promise<T> {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      // Snapshot reads and tracks versions for OCC
      const readVersions = new Map<string, number>();
      const stagedMatches = new Map<string, ChessMatchDocument>();
      const stagedRatings = new Map<string, PlayerRating>();

      const txn: TransactionContext = {
        getMatch: async (matchId: string) => {
          if (stagedMatches.has(matchId)) {
            return JSON.parse(JSON.stringify(stagedMatches.get(matchId)!));
          }
          const entry = this.matches.get(matchId);
          if (entry) {
            readVersions.set(`match:${matchId}`, entry.version);
            return JSON.parse(JSON.stringify(entry.doc));
          } else {
            readVersions.set(`match:${matchId}`, 0); // Not found
            return null;
          }
        },
        setMatch: (match: ChessMatchDocument) => {
          stagedMatches.set(match.matchId, JSON.parse(JSON.stringify(match)));
        },
        getRating: async (uid: string) => {
          if (stagedRatings.has(uid)) {
            return JSON.parse(JSON.stringify(stagedRatings.get(uid)!));
          }
          const entry = this.ratings.get(uid);
          if (entry) {
            readVersions.set(`rating:${uid}`, entry.version);
            return JSON.parse(JSON.stringify(entry.doc));
          } else {
            readVersions.set(`rating:${uid}`, 0);
            return null;
          }
        },
        setRating: (rating: PlayerRating) => {
          stagedRatings.set(rating.uid, JSON.parse(JSON.stringify(rating)));
        },
      };

      try {
        const result = await updateFunction(txn);

        // Commit validation (optimistic concurrency control)
        let conflict = false;
        for (const [key, expectedVersion] of readVersions.entries()) {
          const [type, id] = key.split(":");
          if (type === "match") {
            const current = this.matches.get(id);
            const currentVersion = current ? current.version : 0;
            if (currentVersion !== expectedVersion) {
              conflict = true;
              break;
            }
          } else if (type === "rating") {
            const current = this.ratings.get(id);
            const currentVersion = current ? current.version : 0;
            if (currentVersion !== expectedVersion) {
              conflict = true;
              break;
            }
          }
        }

        if (conflict) {
          // Retry with exponential backoff + jitter
          const delay = Math.random() * 20 + 5;
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }

        // Apply atomic commit
        for (const [id, doc] of stagedMatches.entries()) {
          const prev = this.matches.get(id);
          this.matches.set(id, { doc, version: (prev?.version ?? 0) + 1 });
        }
        for (const [id, doc] of stagedRatings.entries()) {
          const prev = this.ratings.get(id);
          this.ratings.set(id, { doc, version: (prev?.version ?? 0) + 1 });
        }

        return result;
      } catch (err) {
        // If it's a domain error (MatchError), do not retry — reject immediately
        throw err;
      }
    }

    throw new Error("Transaction failed after maximum concurrency retries due to contention.");
  }
}
