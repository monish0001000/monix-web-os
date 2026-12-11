/**
 * MONIX GRANDMASTER CHESS — FIREBASE CLOUD FUNCTIONS ENTRYPOINT
 * Exposes trusted Cloud Functions (onCall callable functions and HTTP endpoints)
 * using Firebase Functions v2 / v1 patterns.
 */

import { MatchService } from "./matchService";
import { MatchError, AuthContext, LiveMatchDelta, LivePresenceRecord } from "./types";
import { ITransactionStore, TransactionContext } from "./store/transactionStore";
import { IRealtimeChannel } from "./realtimeChannel";

export interface CallableContext {
  auth?: {
    uid: string;
    token?: Record<string, any>;
  } | null;
  app?: {
    appId: string;
  } | null;
}

export interface CallableFunctionResponse<T> {
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

/**
 * Creates the production or mock Cloud Function handler bundle.
 */
export function createChessCloudFunctions(matchService: MatchService) {
  function verifyAuth(context: CallableContext): AuthContext {
    if (!context || !context.auth || !context.auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "User must be authenticated to invoke game functions.");
    }
    return {
      uid: context.auth.uid,
    };
  }

  function handleErrors<T>(fn: () => Promise<T>): Promise<CallableFunctionResponse<T>> {
    return fn()
      .then((data) => ({ data }))
      .catch((err: any) => {
        if (err instanceof MatchError) {
          return {
            error: {
              code: err.code,
              message: err.message,
            },
          };
        }
        console.error("[ChessCloudFunctions] Unexpected error:", err);
        return {
          error: {
            code: "INTERNAL_ERROR",
            message: "An internal server error occurred while processing the match operation.",
          },
        };
      });
  }

  return {
    createMatch: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.createMatch(data, auth);
      }),

    joinMatch: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.joinMatch(data, auth);
      }),

    submitMove: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.submitMove(data, auth);
      }),

    claimTimeout: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.claimTimeout(data, auth);
      }),

    resignMatch: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.resignMatch(data, auth);
      }),

    offerDraw: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.offerDraw(data, auth);
      }),

    respondDrawOffer: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.respondDrawOffer(data, auth);
      }),

    claimDraw: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.claimDraw(data, auth);
      }),

    claimAbandonment: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.claimAbandonment(data, auth);
      }),

    requestRematch: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.requestRematch(data, auth);
      }),

    acceptRematch: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.acceptRematch(data, auth);
      }),

    getMatchState: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.getMatchState(data, auth);
      }),

    updatePresence: (data: any, context: CallableContext) =>
      handleErrors(async () => {
        const auth = verifyAuth(context);
        return matchService.updatePresence(data, auth);
      }),
  };
}
