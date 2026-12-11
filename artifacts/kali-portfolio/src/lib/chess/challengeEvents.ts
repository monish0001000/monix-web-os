/**
 * MONIX GRANDMASTER CHESS — WORKSTREAM B/C HANDOFF: CHALLENGE NOTIFICATION INTERFACE
 * Event-driven communication bus allowing Workstream C to dispatch challenge events
 * and allowing Workstream B UI to display real-time interactive challenge banners/toasts.
 */

import {
  ChallengeNotification,
  ChallengeNotificationEvent,
  ChallengeNotificationEventType,
} from "./friendTypes";

export type ChallengeEventListener = (event: ChallengeNotificationEvent) => void;

export class ChessChallengeNotificationBus {
  private listeners = new Set<ChallengeEventListener>();
  private activeNotifications = new Map<string, ChallengeNotification>();

  /**
   * Dispatches an incoming challenge notification.
   * Workstream C calls this whenever a challenge targeting the current player is created.
   */
  sendChallengeNotification(notification: ChallengeNotification): void {
    this.activeNotifications.set(notification.id, notification);
    this.emit({
      type: "challenge_received",
      challenge: notification,
    });
  }

  /**
   * Resolves, cancels, or expires an existing challenge notification.
   */
  resolveChallengeNotification(
    challengeId: string,
    action: "accepted" | "declined" | "cancelled" | "expired"
  ): void {
    const existing = this.activeNotifications.get(challengeId);
    if (!existing) return;

    this.activeNotifications.delete(challengeId);

    const typeMap: Record<string, ChallengeNotificationEventType> = {
      accepted: "challenge_accepted",
      declined: "challenge_declined",
      cancelled: "challenge_cancelled",
      expired: "challenge_expired",
    };

    this.emit({
      type: typeMap[action] || "challenge_expired",
      challenge: existing,
    });
  }

  /**
   * Subscribes to challenge events (used by Monix Chess desktop UI).
   */
  onChallengeNotification(listener: ChallengeEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Returns currently pending incoming challenges.
   */
  getActiveChallenges(): ChallengeNotification[] {
    const now = Date.now();
    const valid: ChallengeNotification[] = [];
    for (const [id, chal] of this.activeNotifications.entries()) {
      if (chal.expiresAt <= now) {
        this.activeNotifications.delete(id);
      } else {
        valid.push(chal);
      }
    }
    return valid;
  }

  clear(): void {
    this.listeners.clear();
    this.activeNotifications.clear();
  }

  private emit(event: ChallengeNotificationEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.warn("[ChallengeNotificationBus] Listener error:", err);
      }
    }
  }
}

// Global singleton instance
export const challengeNotificationBus = new ChessChallengeNotificationBus();
