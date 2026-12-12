import { useState, useMemo, useEffect } from "react";
import WindowChrome from "./WindowChrome";
import MonixChess from "./MonixChess";
import ChessHomeDashboard from "./chess/ChessHomeDashboard";
import ChessAuthPill from "./chess/ChessAuthPill";
import PlayerProfileModal from "./chess/PlayerProfileModal";
import IncomingInvitationCard from "./chess/IncomingInvitationCard";
import OutgoingChallengeCard from "./chess/OutgoingChallengeCard";
import NotificationCenterBell from "./chess/NotificationCenterBell";
import {
  ChessThemeContext,
  CHESS_LIGHT_PALETTE,
  CHESS_DARK_PALETTE,
  type ChessThemeMode,
} from "./chess/chessTheme";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import { getChessFirebase } from "@/lib/chess/firebase";
import {
  getChessChallengeService,
  getChessMultiplayerService,
  getChessNotificationService,
  type ChessChallenge,
  type ChessNotification,
  type ChessUserIdentity,
} from "@/lib/chess";
import { doc, updateDoc } from "firebase/firestore";
import type { FriendPresence, TimeControl } from "@/lib/chess/types";
import { Trophy, Swords, Sun, Moon, Crown } from "lucide-react";

interface ChessAppProps {
  onClose: () => void;
  onMinimize: () => void;
  isActive: boolean;
  onFocus: () => void;
  initialX?: number;
  initialY?: number;
  zIndex?: number;
}

export default function ChessApp({
  onClose,
  onMinimize,
  isActive,
  onFocus,
  initialX,
  initialY,
  zIndex,
}: ChessAppProps) {
  const [activeTab, setActiveTab] = useState<"dashboard" | "play">("dashboard");
  const [themeMode, setThemeMode] = useState<ChessThemeMode>("light");
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [launchRequest, setLaunchRequest] = useState<{
    mode: "online" | "pve" | "pvp";
    timeControl?: TimeControl;
    nonce: number;
  } | null>(null);

  const [challengeTargetRequest, setChallengeTargetRequest] = useState<{
    friend: FriendPresence;
    nonce: number;
  } | null>(null);

  const [acceptedMatchRequest, setAcceptedMatchRequest] = useState<{
    matchId: string;
    nonce: number;
  } | null>(null);

  const [pendingIncoming, setPendingIncoming] = useState<ChessChallenge[]>([]);
  const [globalOutgoing, setGlobalOutgoing] = useState<ChessChallenge | null>(null);
  const [notifications, setNotifications] = useState<ChessNotification[]>([]);
  const [isRespondingGlobal, setIsRespondingGlobal] = useState(false);
  const [isCancellingGlobal, setIsCancellingGlobal] = useState(false);
  const [globalChallengeError, setGlobalChallengeError] = useState<string | null>(null);

  const { user, profile, authState, initialize: initializeAuth } = useChessAuth();

  const challengeService = useMemo(() => getChessChallengeService(), [authState]);
  const multiplayerService = useMemo(() => getChessMultiplayerService(), [authState]);
  const notificationService = useMemo(() => getChessNotificationService(), [authState]);

  useEffect(() => {
    const unsub = initializeAuth();
    return unsub;
  }, [initializeAuth]);

  // Lightweight Firestore presence heartbeat so online status syncs across users without RTDB
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;
    const { db, isConfigured } = getChessFirebase();
    if (!db || !isConfigured) return;

    const profileRef = doc(db, "chess_profiles", uid);
    const publishStatus = (status: "online" | "offline") => {
      updateDoc(profileRef, { status, updatedAt: Date.now() }).catch(() => {});
    };

    publishStatus("online");
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        publishStatus("online");
      }
    }, 45_000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        publishStatus("online");
      }
    };
    const handlePageHide = () => publishStatus("offline");

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      publishStatus("offline");
    };
  }, [user?.uid]);

  const activeIdentity: ChessUserIdentity | null = useMemo(() => {
    if (authState !== "authenticated") return null;
    if (profile) {
      return {
        id: profile.uid,
        name: profile.displayName || profile.username,
        avatar: profile.customAvatarUrl || profile.photoURL || undefined,
        rating: profile.ratings?.rapid ?? profile.rating ?? 0,
      };
    }
    if (user) {
      return {
        id: user.uid,
        name: user.displayName || "Chess Player",
        avatar: user.photoURL || undefined,
        rating: 0,
      };
    }
    return null;
  }, [authState, profile, user]);

  // Global challenge listener across Home Hub + Play Board so notifications never get missed
  useEffect(() => {
    if (authState !== "authenticated" || !activeIdentity?.id) {
      setPendingIncoming([]);
      setGlobalOutgoing(null);
      return;
    }

    const handledAcceptedIds = new Set<string>();
    const unsub = challengeService.subscribeUserChallenges(activeIdentity.id, (challenges) => {
      const now = Date.now();
      const incoming = challenges.filter(
        (c) => c.recipientId === activeIdentity.id && c.status === "PENDING" && c.expiresAt > now
      );
      setPendingIncoming(incoming);

      const latestOut = challenges.find(
        (c) =>
          c.challengerId === activeIdentity.id &&
          (c.status === "PENDING" || c.status === "ACCEPTED")
      );
      if (latestOut) {
        if (latestOut.status === "ACCEPTED" && latestOut.matchId) {
          setGlobalOutgoing(null);
          if (!handledAcceptedIds.has(latestOut.matchId)) {
            handledAcceptedIds.add(latestOut.matchId);
            multiplayerService.setActiveMatchId(latestOut.matchId);
            setAcceptedMatchRequest({ matchId: latestOut.matchId, nonce: Date.now() });
            setActiveTab("play");
          }
        } else if (latestOut.expiresAt > now) {
          setGlobalOutgoing(latestOut);
        } else {
          setGlobalOutgoing(null);
        }
      } else {
        setGlobalOutgoing(null);
      }
    });

    return unsub;
  }, [authState, activeIdentity?.id, challengeService, multiplayerService]);

  useEffect(() => {
    const uid = activeIdentity?.id || user?.uid;
    if (authState !== "authenticated" || !uid) {
      setNotifications([]);
      return;
    }
    return notificationService.subscribeUserNotifications(uid, setNotifications);
  }, [authState, activeIdentity?.id, user?.uid, notificationService]);

  const handleGlobalAcceptChallenge = async (challengeId: string) => {
    if (!activeIdentity) return;
    setIsRespondingGlobal(true);
    setGlobalChallengeError(null);
    try {
      const res = await challengeService.acceptChallenge(challengeId, activeIdentity);
      multiplayerService.setActiveMatchId(res.match.id);
      setAcceptedMatchRequest({ matchId: res.match.id, nonce: Date.now() });
      setActiveTab("play");
    } catch (err: unknown) {
      setGlobalChallengeError(err instanceof Error ? err.message : "Could not accept challenge.");
    } finally {
      setIsRespondingGlobal(false);
    }
  };

  const handleGlobalDeclineChallenge = async (challengeId: string) => {
    if (!activeIdentity) return;
    setIsRespondingGlobal(true);
    setGlobalChallengeError(null);
    try {
      await challengeService.declineChallenge(challengeId, activeIdentity);
    } catch (err: unknown) {
      setGlobalChallengeError(err instanceof Error ? err.message : "Could not decline challenge.");
    } finally {
      setIsRespondingGlobal(false);
    }
  };

  const handleGlobalCancelChallenge = async (challengeId: string) => {
    if (!activeIdentity) return;
    setIsCancellingGlobal(true);
    try {
      await challengeService.cancelChallenge(challengeId, activeIdentity);
      setGlobalOutgoing(null);
    } catch {
      // ignore
    } finally {
      setIsCancellingGlobal(false);
    }
  };

  const myUserId = useMemo(() => {
    if (profile?.uid) return profile.uid;
    if (user?.uid) return user.uid;
    if (typeof localStorage !== "undefined") {
      const existing = localStorage.getItem("monix_chess_guest_id");
      if (existing) return existing;
    }
    return "user_monish";
  }, [profile?.uid, user?.uid]);

  const palette = themeMode === "light" ? CHESS_LIGHT_PALETTE : CHESS_DARK_PALETTE;

  const themeContextValue = useMemo(
    () => ({
      themeMode,
      setThemeMode,
      toggleTheme: () => setThemeMode((prev) => (prev === "light" ? "dark" : "light")),
      palette,
    }),
    [themeMode, palette]
  );

  return (
    <WindowChrome
      title="Monix Chess"
      onClose={onClose}
      onMinimize={onMinimize}
      isActive={isActive}
      onFocus={onFocus}
      initialX={initialX}
      initialY={initialY}
      width={1160}
      height={740}
      zIndex={zIndex}
      defaultMaximized={true}
    >
      <ChessThemeContext.Provider value={themeContextValue}>
        <div
          className="w-full h-full flex flex-col overflow-hidden select-none font-sans transition-colors"
          style={{ background: palette.bg, color: palette.textPrimary }}
        >
          {/* Top Navigation Bar */}
          <div
            className="flex flex-wrap items-center justify-between px-2.5 sm:px-4 py-2 border-b shrink-0 z-10 gap-2"
            style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow-xs"
                  style={{ background: palette.accent }}
                >
                  <Crown className="w-4 h-4" />
                </div>
                <span className="text-sm font-extrabold tracking-tight hidden sm:inline">
                  Monix Chess
                </span>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5">
                <button
                  onClick={() => setActiveTab("dashboard")}
                  className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold rounded-xl border transition-all whitespace-nowrap"
                  style={{
                    background: activeTab === "dashboard" ? palette.accentBg : "transparent",
                    borderColor: activeTab === "dashboard" ? palette.accentBorder : "transparent",
                    color: activeTab === "dashboard" ? palette.accentText : palette.textSecondary,
                  }}
                >
                  <Trophy className="w-3.5 h-3.5 shrink-0" />
                  <span>Home Hub</span>
                </button>
                <button
                  onClick={() => setActiveTab("play")}
                  className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold rounded-xl border transition-all whitespace-nowrap"
                  style={{
                    background: activeTab === "play" ? palette.accentBg : "transparent",
                    borderColor: activeTab === "play" ? palette.accentBorder : "transparent",
                    color: activeTab === "play" ? palette.accentText : palette.textSecondary,
                  }}
                >
                  <Swords className="w-3.5 h-3.5 shrink-0" />
                  <span>Play Board</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
              {/* Single Unified Match & Challenge Notification Centre */}
              <NotificationCenterBell
                notifications={notifications}
                onMarkRead={(id) => void notificationService.markAsRead(myUserId, id)}
                onMarkAllRead={() => void notificationService.markAllAsRead(myUserId, notifications)}
                onClear={(id) => void notificationService.clearNotification(myUserId, id)}
                pendingChallenges={pendingIncoming}
                outgoingChallenge={globalOutgoing}
                onAcceptChallenge={handleGlobalAcceptChallenge}
                onDeclineChallenge={handleGlobalDeclineChallenge}
                onCancelChallenge={handleGlobalCancelChallenge}
                isProcessingChallenge={isRespondingGlobal || isCancellingGlobal}
                challengeError={globalChallengeError}
                onOpenMatch={(matchId) => {
                  multiplayerService.setActiveMatchId(matchId);
                  setAcceptedMatchRequest({ matchId, nonce: Date.now() });
                  setActiveTab("play");
                }}
              />

              <ChessAuthPill onOpenProfile={() => setShowProfileModal(true)} />

              <button
                onClick={themeContextValue.toggleTheme}
                className="w-8 h-8 flex items-center justify-center rounded-xl border transition-colors hover:opacity-80"
                style={{
                  background: palette.surfaceAlt,
                  borderColor: palette.surfaceBorder,
                  color: palette.textSecondary,
                }}
                title={themeMode === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
              >
                {themeMode === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1 overflow-auto">
            {activeTab === "dashboard" ? (
              <ChessHomeDashboard
                myUserId={myUserId}
                onPlayOnline={(tc) => {
                  setLaunchRequest({ mode: "online", timeControl: tc, nonce: Date.now() });
                  setActiveTab("play");
                }}
                onPlayVsAi={() => {
                  setLaunchRequest({ mode: "pve", nonce: Date.now() });
                  setActiveTab("play");
                }}
                onPlayLocal2p={() => {
                  setLaunchRequest({ mode: "pvp", nonce: Date.now() });
                  setActiveTab("play");
                }}
                onChallengeFriend={(friend) => {
                  setChallengeTargetRequest({ friend, nonce: Date.now() });
                  setActiveTab("play");
                }}
                onOpenProfileModal={() => setShowProfileModal(true)}
              />
            ) : (
              <MonixChess
                embeddedInChessApp={true}
                onOpenDashboard={() => setActiveTab("dashboard")}
                launchRequest={launchRequest}
                challengeTargetRequest={challengeTargetRequest}
                acceptedMatchRequest={acceptedMatchRequest}
              />
            )}
          </div>

          {/* Global Challenge Popups when on Home Hub */}
          {activeTab === "dashboard" && pendingIncoming[0] && (
            <IncomingInvitationCard
              challenge={pendingIncoming[0]}
              onAccept={handleGlobalAcceptChallenge}
              onDecline={handleGlobalDeclineChallenge}
              isProcessing={isRespondingGlobal}
              error={globalChallengeError}
            />
          )}
          {activeTab === "dashboard" && globalOutgoing && !pendingIncoming[0] && (
            <OutgoingChallengeCard
              challenge={globalOutgoing}
              onCancel={handleGlobalCancelChallenge}
              onDismiss={() => setGlobalOutgoing(null)}
              isCancelling={isCancellingGlobal}
            />
          )}

          <PlayerProfileModal
            isOpen={showProfileModal}
            onClose={() => setShowProfileModal(false)}
          />
        </div>
      </ChessThemeContext.Provider>
    </WindowChrome>
  );
}
