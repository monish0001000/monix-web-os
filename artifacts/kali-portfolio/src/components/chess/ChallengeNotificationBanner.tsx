import React, { useState, useEffect } from "react";
import { Swords, Check, X, Clock } from "lucide-react";
import {
  ChallengeNotification,
  ChallengeNotificationEvent,
} from "../../lib/chess/friendTypes";
import { challengeNotificationBus } from "../../lib/chess/challengeEvents";

interface ChallengeNotificationBannerProps {
  onAccept: (challenge: ChallengeNotification) => void;
  onDecline: (challenge: ChallengeNotification) => void;
}

export default function ChallengeNotificationBanner({
  onAccept,
  onDecline,
}: ChallengeNotificationBannerProps) {
  const [activeChallenges, setActiveChallenges] = useState<ChallengeNotification[]>([]);

  useEffect(() => {
    // Initial active list
    setActiveChallenges(challengeNotificationBus.getActiveChallenges());

    const unsubscribe = challengeNotificationBus.onChallengeNotification(
      (event: ChallengeNotificationEvent) => {
        if (event.type === "challenge_received") {
          setActiveChallenges((prev) => {
            const exists = prev.some((c) => c.id === event.challenge.id);
            return exists ? prev : [...prev, event.challenge];
          });
        } else {
          // Resolved / cancelled / expired
          setActiveChallenges((prev) =>
            prev.filter((c) => c.id !== event.challenge.id)
          );
        }
      }
    );

    return unsubscribe;
  }, []);

  // Timer to remove expired challenges every second
  useEffect(() => {
    if (activeChallenges.length === 0) return;

    const interval = setInterval(() => {
      const now = Date.now();
      setActiveChallenges((prev) => prev.filter((c) => c.expiresAt > now));
    }, 1000);

    return () => clearInterval(interval);
  }, [activeChallenges.length]);

  if (activeChallenges.length === 0) return null;

  return (
    <div className="fixed top-12 right-6 z-50 flex flex-col gap-2 pointer-events-auto max-w-sm font-mono">
      {activeChallenges.map((challenge) => {
        const remainingSeconds = Math.max(
          0,
          Math.floor((challenge.expiresAt - Date.now()) / 1000)
        );

        return (
          <div
            key={challenge.id}
            className="p-3.5 rounded-sm shadow-2xl border text-xs animate-in slide-in-from-top-4 duration-200"
            style={{
              background: "#080c16",
              borderColor: "#00e5ff88",
              boxShadow: "0 0 20px rgba(0, 229, 255, 0.25)",
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[#00e5ff] font-bold tracking-wider">
                <Swords className="w-4 h-4 animate-bounce" />
                <span>CHESS CHALLENGE RECEIVED</span>
              </div>
              <div className="flex items-center gap-1 text-[10px] text-amber-400 bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-800">
                <Clock className="w-2.5 h-2.5" />
                <span>{remainingSeconds}s</span>
              </div>
            </div>

            <div className="mt-2 text-slate-200">
              <span className="font-semibold text-white">
                {challenge.challengerName}
              </span>{" "}
              ({challenge.challengerRating} ELO) has challenged you to a{" "}
              <span className="text-[#00e5ff] font-bold">
                {challenge.timeControl}
              </span>{" "}
              match.
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => {
                  challengeNotificationBus.resolveChallengeNotification(challenge.id, "accepted");
                  onAccept(challenge);
                }}
                className="flex-1 py-1.5 px-3 rounded bg-[#00e5ff] text-black font-bold text-xs uppercase flex items-center justify-center gap-1 hover:bg-[#33ebff] transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Accept</span>
              </button>
              <button
                onClick={() => {
                  challengeNotificationBus.resolveChallengeNotification(challenge.id, "declined");
                  onDecline(challenge);
                }}
                className="py-1.5 px-3 rounded bg-slate-800 text-slate-300 font-bold text-xs uppercase flex items-center justify-center gap-1 hover:bg-slate-700 transition-colors border border-slate-700"
              >
                <X className="w-3.5 h-3.5" />
                <span>Decline</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
