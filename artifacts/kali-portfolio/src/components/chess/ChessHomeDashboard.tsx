import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Globe,
  Users,
  Cpu,
  UserPlus,
  Trophy,
  History,
  BarChart3,
  User as UserIcon,
  Swords,
  Clock,
  Check,
  X,
  Download,
  Copy,
  Eye,
  Flame,
  TrendingUp,
  RefreshCw,
} from "lucide-react";
import {
  ChessMatchService,
  getChessFriendService,
  getChessPresenceService,
  copyPgnToClipboard,
  downloadPgnFile,
  ChessReplayView,
  type ChessMatchRecord,
  type ChessPlayerProfile as MatchPlayerProfile,
  type FriendPresence,
  type FriendRequestItem,
  type TimeControl,
  type ResultFilter,
} from "@/lib/chess";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import { computePlayerRank } from "@/lib/chess/auth/types";
import { DARK_THEME, LIGHT_THEME } from "@/lib/chess/PieceSVG";
import { useChessTheme, getTimeControlMeta } from "./chessTheme";
import TimeControlSelector from "./TimeControlSelector";
import PlayerDirectory from "./PlayerDirectory";

interface ChessHomeDashboardProps {
  myUserId: string;
  onPlayOnline: (timeControl: TimeControl) => void;
  onPlayVsAi: () => void;
  onPlayLocal2p: () => void;
  onChallengeFriend: (friend: FriendPresence) => void;
  onOpenProfileModal: () => void;
}

type HubSection =
  | "overview"
  | "directory"
  | "friends"
  | "leaderboard"
  | "history";

export default function ChessHomeDashboard({
  myUserId,
  onPlayOnline,
  onPlayVsAi,
  onPlayLocal2p,
  onChallengeFriend,
  onOpenProfileModal,
}: ChessHomeDashboardProps) {
  const { palette } = useChessTheme();
  const { profile, authState, error: authError, signIn } = useChessAuth();

  const [activeSection, setActiveSection] = useState<HubSection>("overview");
  const [selectedTimeControl, setSelectedTimeControl] = useState<TimeControl>("10m");
  const [showTimeModal, setShowTimeModal] = useState(false);

  // Social state
  const friendService = useMemo(() => getChessFriendService(), [authState]);
  const presenceService = useMemo(() => getChessPresenceService(), [authState]);
  const [friends, setFriends] = useState<FriendPresence[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);

  // Stats, Leaderboard & Matches
  const [matchProfile, setMatchProfile] = useState<MatchPlayerProfile | null>(null);
  const [recentMatches, setRecentMatches] = useState<ChessMatchRecord[]>([]);
  const [historyMatches, setHistoryMatches] = useState<ChessMatchRecord[]>([]);
  const [historyFilter, setHistoryFilter] = useState<ResultFilter>("all");
  const [leaderboard, setLeaderboard] = useState<MatchPlayerProfile[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [replayMatch, setReplayMatch] = useState<ChessMatchRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadDashboardData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const [prof, recent, hist, lb] = await Promise.all([
        ChessMatchService.getPlayerProfile(myUserId, profile?.displayName || "Player", profile?.photoURL || undefined),
        ChessMatchService.getMatchHistory(myUserId, { page: 1, pageSize: 5, filters: { result: "all" } }),
        ChessMatchService.getMatchHistory(myUserId, { page: 1, pageSize: 25, filters: { result: historyFilter } }),
        ChessMatchService.getLeaderboard(25),
      ]);
      setMatchProfile(prof);
      setRecentMatches(recent.matches);
      setHistoryMatches(hist.matches);
      setLeaderboard(lb);
    } catch (err) {
      console.error("[ChessHomeDashboard] Failed loading data:", err);
    } finally {
      setIsLoadingData(false);
    }
  }, [myUserId, profile?.displayName, profile?.photoURL, historyFilter]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  useEffect(() => {
    if (authState !== "authenticated") {
      setFriends([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      return;
    }
    presenceService.setActiveUser?.(myUserId);
    const unsubFriends = presenceService.subscribeFriends((list) => setFriends(list));
    const unsubReqs = friendService.subscribeRequests(myUserId, (reqs) => {
      setIncomingRequests(reqs.incoming);
      setOutgoingRequests(reqs.outgoing);
    });
    return () => {
      unsubFriends();
      unsubReqs();
    };
  }, [presenceService, friendService, myUserId, authState]);

  const handleAcceptReq = async (req: FriendRequestItem) => {
    await friendService.acceptFriendRequest(myUserId, req.relationshipId);
  };

  const handleRejectReq = async (req: FriendRequestItem) => {
    await friendService.rejectFriendRequest(myUserId, req.relationshipId);
  };

  const handleCopyPgn = async (m: ChessMatchRecord) => {
    await copyPgnToClipboard(m.pgn);
    setCopiedId(m.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const rating = profile?.ratings?.rapid ?? matchProfile?.rating ?? 1200;
  const epaPoints = profile?.epa ?? matchProfile?.epa ?? 0;
  const rankInfo = computePlayerRank(rating);
  const overallStats = profile?.stats?.overall;
  const gamesPlayed = overallStats?.totalGames ?? matchProfile?.gamesPlayed ?? 0;
  const wins = overallStats?.totalWins ?? matchProfile?.wins ?? 0;
  const losses = overallStats?.totalLosses ?? matchProfile?.losses ?? 0;
  const draws = overallStats?.totalDraws ?? matchProfile?.draws ?? 0;
  const winRate = overallStats?.winRate ?? (gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0);
  const currentStreak = overallStats?.currentWinStreak ?? 0;
  const bestStreak = overallStats?.bestWinStreak ?? 0;

  const tcMeta = getTimeControlMeta(selectedTimeControl);

  const navItems: Array<{ id: HubSection; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: "overview", label: "Home Hub", icon: <Swords className="w-4 h-4" /> },
    { id: "directory", label: "Find a Player", icon: <UserPlus className="w-4 h-4" /> },
    {
      id: "friends",
      label: "Friends & Requests",
      icon: <Users className="w-4 h-4" />,
      badge: incomingRequests.length > 0 ? incomingRequests.length : undefined,
    },
    { id: "leaderboard", label: "Leaderboard", icon: <Trophy className="w-4 h-4" /> },
    { id: "history", label: "Match History", icon: <History className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-full p-2.5 sm:p-6 max-w-6xl mx-auto space-y-4 sm:space-y-6" style={{ color: palette.textPrimary }}>
      {/* Section Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 max-w-full">
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveSection(item.id)}
                className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-semibold border transition-all whitespace-nowrap shrink-0"
                style={{
                  background: active ? palette.accent : palette.surface,
                  borderColor: active ? palette.accent : palette.surfaceBorder,
                  color: active ? "#ffffff" : palette.textSecondary,
                }}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className="px-1.5 py-0.2 rounded-full text-[10px] font-bold"
                    style={{
                      background: active ? "#ffffff" : palette.accent,
                      color: active ? palette.accent : "#ffffff",
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          onClick={loadDashboardData}
          disabled={isLoadingData}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold hover:opacity-80 disabled:opacity-50"
          style={{ background: palette.surface, borderColor: palette.surfaceBorder, color: palette.textSecondary }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* ── OVERVIEW HUB ──────────────────────────────────────────────────── */}
      {activeSection === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left 2 Columns: Play Actions + Recent Matches */}
          <div className="lg:col-span-2 space-y-5">
            {/* Hero Play Card */}
            <div
              className="rounded-2xl border p-5 shadow-xs space-y-4"
              style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold tracking-tight">Play Chess</h2>
                  <p className="text-xs" style={{ color: palette.textMuted }}>
                    Choose a time control and jump into a live rated match
                  </p>
                </div>
                <button
                  onClick={() => setShowTimeModal(true)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all"
                  style={{
                    background: palette.accentBg,
                    borderColor: palette.accentBorder,
                    color: palette.accentText,
                  }}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{tcMeta.label} ({tcMeta.category})</span>
                </button>
              </div>

              {/* 4 Quick Action Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={() => setShowTimeModal(true)}
                  className="p-4 rounded-xl text-left text-white transition-all hover:opacity-95 shadow-sm flex items-center gap-3.5"
                  style={{ background: palette.accent }}
                >
                  <div className="p-2.5 rounded-xl bg-white/20">
                    <Globe className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold">Play Online</div>
                    <div className="text-xs text-white/85">
                      Matchmaking • {tcMeta.label}
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => setActiveSection("friends")}
                  className="p-4 rounded-xl border text-left transition-all flex items-center gap-3.5"
                  style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                >
                  <div
                    className="p-2.5 rounded-xl"
                    style={{ background: palette.accentBg, color: palette.accentText }}
                  >
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">Play with Friends</div>
                    <div className="text-xs" style={{ color: palette.textMuted }}>
                      {friends.filter((f) => f.status === "online").length} online now
                    </div>
                  </div>
                </button>

                <button
                  onClick={onPlayVsAi}
                  className="p-4 rounded-xl border text-left transition-all flex items-center gap-3.5"
                  style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                >
                  <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600">
                    <Cpu className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">Play vs AI</div>
                    <div className="text-xs" style={{ color: palette.textMuted }}>
                      9 engine levels + hints
                    </div>
                  </div>
                </button>

                <button
                  onClick={onPlayLocal2p}
                  className="p-4 rounded-xl border text-left transition-all flex items-center gap-3.5"
                  style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                >
                  <div className="p-2.5 rounded-xl bg-blue-500/15 text-blue-600">
                    <Swords className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">Pass & Play (2P)</div>
                    <div className="text-xs" style={{ color: palette.textMuted }}>
                      Local two-player board
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Player Statistics */}
            <div
              className="rounded-2xl border p-5 shadow-xs space-y-3"
              style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4" style={{ color: palette.accent }} />
                  <h3 className="text-sm font-bold">Player Statistics</h3>
                </div>
                <span className="text-xs font-semibold" style={{ color: rankInfo.tierColor }}>
                  {profile?.rank || rankInfo.rank}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "EPA Points", value: epaPoints, sub: `${rating} Elo` },
                  { label: "Win Rate", value: `${winRate}%`, sub: `${wins}W / ${losses}L / ${draws}D` },
                  { label: "Games", value: gamesPlayed, sub: "Completed" },
                  { label: "Win Streak", value: currentStreak, sub: `Best: ${bestStreak}` },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-3 rounded-xl border"
                    style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                  >
                    <div className="text-[11px] font-medium" style={{ color: palette.textMuted }}>
                      {stat.label}
                    </div>
                    <div className="text-xl font-extrabold tabular-nums mt-0.5">{stat.value}</div>
                    <div className="text-[11px] mt-0.5" style={{ color: palette.textMuted }}>
                      {stat.sub}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Matches */}
            <div
              className="rounded-2xl border p-5 shadow-xs space-y-3"
              style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4" style={{ color: palette.accent }} />
                  <h3 className="text-sm font-bold">Recent Matches</h3>
                </div>
                <button
                  onClick={() => setActiveSection("history")}
                  className="text-xs font-semibold hover:underline"
                  style={{ color: palette.accentText }}
                >
                  View All
                </button>
              </div>

              {recentMatches.length === 0 ? (
                <div
                  className="py-8 text-center rounded-xl border text-xs"
                  style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
                >
                  No completed matches yet. Start a game to build your archive!
                </div>
              ) : (
                <div className="space-y-2">
                  {recentMatches.map((m) => {
                    const isWhite = m.white.uid === myUserId;
                    const opp = isWhite ? m.black : m.white;
                    const won =
                      (m.result === "1-0" && isWhite) || (m.result === "0-1" && !isWhite);
                    const drew = m.result === "1/2-1/2";
                    return (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl border flex items-center justify-between gap-2"
                        style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                              won
                                ? "bg-emerald-500/15 text-emerald-600"
                                : drew
                                ? "bg-slate-500/15 text-slate-600"
                                : "bg-red-500/15 text-red-600"
                            }`}
                          >
                            {won ? "WIN" : drew ? "DRAW" : "LOSS"}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              vs {opp.displayName} ({opp.rating})
                            </div>
                            <div className="text-[11px]" style={{ color: palette.textMuted }}>
                              {m.moves.length} moves • {m.termination}
                            </div>
                          </div>
                        </div>

                        <button
                          onClick={() => setReplayMatch(m)}
                          className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1"
                          style={{ borderColor: palette.surfaceBorder, color: palette.textSecondary }}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Replay</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: My Profile + Friend Requests + Top Leaderboard */}
          <div className="space-y-5">
            {/* My Profile Card */}
            <div
              className="rounded-2xl border p-5 shadow-xs space-y-3"
              style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <UserIcon className="w-4 h-4" style={{ color: palette.accent }} />
                  My Profile
                </h3>
                {authState === "authenticated" && (
                  <button
                    onClick={onOpenProfileModal}
                    className="text-xs font-semibold hover:underline"
                    style={{ color: palette.accentText }}
                  >
                    Edit
                  </button>
                )}
              </div>

              {authState === "authenticated" && profile ? (
                <div className="flex items-center gap-3">
                  <img
                    src={profile.customAvatarUrl || profile.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${profile.uid}`}
                    alt={profile.displayName}
                    className="w-12 h-12 rounded-full border object-cover"
                    style={{ borderColor: palette.accent }}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{profile.displayName}</div>
                    <div className="text-xs truncate" style={{ color: palette.textMuted }}>
                      @{profile.username}
                    </div>
                    <div className="text-xs font-bold mt-0.5" style={{ color: palette.accentText }}>
                      {epaPoints} EPA • {rating} Elo • {rankInfo.rank}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs" style={{ color: palette.textMuted }}>
                    Sign in with Google to save your EPA points, match history, and challenge friends across devices.
                  </p>
                  {authState === "error" && authError && (
                    <div
                      className="p-2.5 rounded-xl border text-[11px] leading-relaxed"
                      style={{
                        background: palette.dangerBg,
                        borderColor: `${palette.danger}40`,
                        color: palette.danger,
                      }}
                    >
                      <span className="font-bold">Auth Error ({authError.code || "auth-error"}): </span>
                      {authError.code === "auth/operation-not-allowed"
                        ? "Google Sign-In is not enabled in Firebase Console (Authentication → Sign-in method → Google)."
                        : authError.message}
                    </div>
                  )}
                  <button
                    onClick={signIn}
                    disabled={authState === "authenticating"}
                    className="w-full py-2 rounded-xl text-white text-xs font-bold disabled:opacity-60"
                    style={{ background: palette.accent }}
                  >
                    {authState === "authenticating"
                      ? "Signing in..."
                      : authState === "error"
                        ? "Retry Google Sign-In"
                        : "Sign in with Google"}
                  </button>
                </div>
              )}
            </div>

            {/* Friend Requests Preview */}
            <div
              className="rounded-2xl border p-5 shadow-xs space-y-3"
              style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <UserPlus className="w-4 h-4" style={{ color: palette.accent }} />
                  Friend Requests
                </h3>
                <button
                  onClick={() => setActiveSection("friends")}
                  className="text-xs font-semibold hover:underline"
                  style={{ color: palette.accentText }}
                >
                  Manage
                </button>
              </div>
              {incomingRequests.length === 0 ? (
                <div className="text-xs py-2" style={{ color: palette.textMuted }}>
                  No pending incoming requests.
                </div>
              ) : (
                <div className="space-y-2">
                  {incomingRequests.slice(0, 3).map((req) => (
                    <div
                      key={req.relationshipId}
                      className="p-2.5 rounded-xl border flex items-center justify-between gap-2"
                      style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{req.otherUser.displayName}</div>
                        <div className="text-[11px]" style={{ color: palette.textMuted }}>
                          @{req.otherUser.username}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleAcceptReq(req)}
                          className="p-1.5 rounded-lg text-white"
                          style={{ background: palette.accent }}
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => handleRejectReq(req)}
                          className="p-1.5 rounded-lg border"
                          style={{ borderColor: `${palette.danger}40`, color: palette.danger }}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Leaderboard Preview */}
            <div
              className="rounded-2xl border p-5 shadow-xs space-y-3"
              style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  Leaderboard
                </h3>
                <button
                  onClick={() => setActiveSection("leaderboard")}
                  className="text-xs font-semibold hover:underline"
                  style={{ color: palette.accentText }}
                >
                  Full Table
                </button>
              </div>
              {leaderboard.length === 0 ? (
                <div className="text-xs py-2" style={{ color: palette.textMuted }}>
                  No ranked players yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {leaderboard.slice(0, 5).map((p, idx) => (
                    <div
                      key={p.uid}
                      className="flex items-center justify-between text-xs py-1.5 border-b last:border-none"
                      style={{ borderColor: palette.surfaceBorder }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold w-4 text-center" style={{ color: palette.textMuted }}>
                          {idx + 1}
                        </span>
                        <span className="font-semibold truncate">{p.displayName}</span>
                      </div>
                      <span className="font-bold tabular-nums" style={{ color: palette.accentText }}>
                        {p.rating}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── FIND A PLAYER DIRECTORY ───────────────────────────────────────── */}
      {activeSection === "directory" && (
        <div
          className="rounded-2xl border p-5 shadow-xs space-y-4"
          style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
        >
          <div>
            <h2 className="text-base font-extrabold">Player Directory</h2>
            <p className="text-xs" style={{ color: palette.textMuted }}>
              Browse all registered players, check online status, and send friend requests or challenges
            </p>
          </div>
          <PlayerDirectory
            myUserId={myUserId}
            onChallengePlayer={(friend) => onChallengeFriend(friend)}
          />
        </div>
      )}

      {/* ── FRIENDS & REQUESTS ────────────────────────────────────────────── */}
      {activeSection === "friends" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div
            className="rounded-2xl border p-5 shadow-xs space-y-3"
            style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
          >
            <h3 className="text-sm font-bold">Friends List ({friends.length})</h3>
            {friends.length === 0 ? (
              <div
                className="p-6 text-center rounded-xl border text-xs space-y-2"
                style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
              >
                <div>You have not added any friends yet.</div>
                <button
                  onClick={() => setActiveSection("directory")}
                  className="font-semibold underline"
                  style={{ color: palette.accentText }}
                >
                  Find Players
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {friends.map((f) => {
                  const online = f.status === "online" || f.status === "in-game";
                  return (
                    <div
                      key={f.id}
                      className="p-3 rounded-xl border flex items-center justify-between gap-2"
                      style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={f.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${f.id}`}
                          alt={f.name}
                          className="w-9 h-9 rounded-full border object-cover"
                          style={{ borderColor: palette.surfaceBorder }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{f.name}</div>
                          <div className="text-[11px] flex items-center gap-1.5" style={{ color: palette.textMuted }}>
                            <span>{f.rating ?? 0} EPA</span>
                            <span>•</span>
                            <span className={online ? "text-emerald-600 font-semibold" : ""}>
                              {online ? "Online" : "Offline"}
                            </span>
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => onChallengeFriend(f)}
                        className="px-3 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-1"
                        style={{ background: palette.accent }}
                      >
                        <Swords className="w-3.5 h-3.5" />
                        <span>Challenge</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className="rounded-2xl border p-5 shadow-xs space-y-4"
            style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
          >
            <h3 className="text-sm font-bold">
              Friend Requests ({incomingRequests.length} incoming / {outgoingRequests.length} sent)
            </h3>
            {incomingRequests.length === 0 && outgoingRequests.length === 0 ? (
              <div
                className="p-6 text-center rounded-xl border text-xs"
                style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
              >
                No pending friend requests.
              </div>
            ) : (
              <div className="space-y-2">
                {incomingRequests.map((req) => (
                  <div
                    key={req.relationshipId}
                    className="p-3 rounded-xl border flex items-center justify-between gap-2"
                    style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                  >
                    <div>
                      <div className="text-xs font-bold">{req.otherUser.displayName}</div>
                      <div className="text-[11px]" style={{ color: palette.textMuted }}>
                        Incoming • @{req.otherUser.username}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => handleAcceptReq(req)}
                        className="px-2.5 py-1 rounded-lg text-white text-xs font-bold"
                        style={{ background: palette.accent }}
                      >
                        Accept
                      </button>
                      <button
                        onClick={() => handleRejectReq(req)}
                        className="px-2.5 py-1 rounded-lg border text-xs font-semibold"
                        style={{ borderColor: `${palette.danger}40`, color: palette.danger }}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
                {outgoingRequests.map((req) => (
                  <div
                    key={req.relationshipId}
                    className="p-3 rounded-xl border flex items-center justify-between gap-2"
                    style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                  >
                    <div>
                      <div className="text-xs font-bold">{req.otherUser.displayName}</div>
                      <div className="text-[11px]" style={{ color: palette.textMuted }}>
                        Request Sent • @{req.otherUser.username}
                      </div>
                    </div>
                    <button
                      onClick={() => friendService.cancelFriendRequest(myUserId, req.relationshipId)}
                      className="px-2.5 py-1 rounded-lg border text-xs font-semibold"
                      style={{ borderColor: palette.surfaceBorder, color: palette.textSecondary }}
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── LEADERBOARD ───────────────────────────────────────────────────── */}
      {activeSection === "leaderboard" && (
        <div
          className="rounded-2xl border p-5 shadow-xs space-y-4"
          style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
        >
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-500" />
            <h2 className="text-base font-extrabold">Global Leaderboard</h2>
          </div>

          {leaderboard.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: palette.textMuted }}>
              No ranked players recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b" style={{ borderColor: palette.surfaceBorder, color: palette.textMuted }}>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Player</th>
                    <th className="py-2.5 px-3">Rating</th>
                    <th className="py-2.5 px-3">Games</th>
                    <th className="py-2.5 px-3">W / L / D</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((p, idx) => (
                    <tr
                      key={p.uid}
                      className="border-b last:border-none"
                      style={{ borderColor: palette.surfaceBorder }}
                    >
                      <td className="py-2.5 px-3 font-bold tabular-nums">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-semibold">{p.displayName}</td>
                      <td className="py-2.5 px-3 font-extrabold tabular-nums" style={{ color: palette.accentText }}>
                        {p.rating}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">{p.gamesPlayed}</td>
                      <td className="py-2.5 px-3 tabular-nums" style={{ color: palette.textMuted }}>
                        {p.wins} / {p.losses} / {p.draws}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── MATCH HISTORY ─────────────────────────────────────────────────── */}
      {activeSection === "history" && (
        <div
          className="rounded-2xl border p-5 shadow-xs space-y-4"
          style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold">Match History</h2>
            <div className="flex gap-1.5">
              {(["all", "win", "loss", "draw"] as ResultFilter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setHistoryFilter(f)}
                  className="px-3 py-1 rounded-lg border text-xs font-semibold capitalize"
                  style={{
                    background: historyFilter === f ? palette.accent : palette.surfaceAlt,
                    borderColor: historyFilter === f ? palette.accent : palette.surfaceBorder,
                    color: historyFilter === f ? "#ffffff" : palette.textSecondary,
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {historyMatches.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: palette.textMuted }}>
              No matches found for this filter.
            </div>
          ) : (
            <div className="space-y-2">
              {historyMatches.map((m) => {
                const isWhite = m.white.uid === myUserId;
                const opp = isWhite ? m.black : m.white;
                const won = (m.result === "1-0" && isWhite) || (m.result === "0-1" && !isWhite);
                const drew = m.result === "1/2-1/2";
                return (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2"
                    style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          won
                            ? "bg-emerald-500/15 text-emerald-600"
                            : drew
                            ? "bg-slate-500/15 text-slate-600"
                            : "bg-red-500/15 text-red-600"
                        }`}
                      >
                        {won ? "WIN" : drew ? "DRAW" : "LOSS"}
                      </span>
                      <div>
                        <div className="text-xs font-bold">
                          vs {opp.displayName} ({opp.rating ?? 0} EPA)
                        </div>
                        <div className="text-[11px]" style={{ color: palette.textMuted }}>
                          {isWhite ? "White" : "Black"} • {m.moves.length} moves • {m.termination}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleCopyPgn(m)}
                        className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1"
                        style={{ borderColor: palette.surfaceBorder, color: palette.textSecondary }}
                      >
                        {copiedId === m.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>PGN</span>
                      </button>
                      <button
                        onClick={() => downloadPgnFile(m.pgn, `monix_chess_${m.id}.pgn`)}
                        className="p-1.5 rounded-lg border"
                        style={{ borderColor: palette.surfaceBorder, color: palette.textSecondary }}
                        title="Download PGN"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setReplayMatch(m)}
                        className="px-2.5 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-1"
                        style={{ background: palette.accent }}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Replay</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TIME CONTROL SELECTION MODAL FOR ONLINE MATCHMAKING ───────────── */}
      {showTimeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setShowTimeModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden"
            style={{ background: palette.surface, borderColor: palette.surfaceBorder }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
            >
              <div>
                <h3 className="text-sm font-bold">Select Time Control</h3>
                <p className="text-xs" style={{ color: palette.textMuted }}>
                  Choose your preferred duration before queuing
                </p>
              </div>
              <button
                onClick={() => setShowTimeModal(false)}
                className="p-1.5 rounded-lg hover:opacity-75"
                style={{ color: palette.textMuted }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[65vh] overflow-y-auto">
              <TimeControlSelector
                selected={selectedTimeControl}
                onSelect={setSelectedTimeControl}
              />
            </div>
            <div
              className="px-5 py-3.5 border-t flex items-center justify-end gap-2"
              style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
            >
              <button
                onClick={() => setShowTimeModal(false)}
                className="px-4 py-2 rounded-xl border text-xs font-semibold"
                style={{ borderColor: palette.surfaceBorder, color: palette.textSecondary }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowTimeModal(false);
                  onPlayOnline(selectedTimeControl);
                }}
                className="px-5 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5"
                style={{ background: palette.accent }}
              >
                <Swords className="w-3.5 h-3.5" />
                <span>Find {tcMeta.label} Match</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── REPLAY MODAL ──────────────────────────────────────────────────── */}
      {replayMatch && (
        <ChessReplayView
          match={replayMatch}
          onClose={() => setReplayMatch(null)}
          th={palette.mode === "light" ? LIGHT_THEME : DARK_THEME}
        />
      )}
    </div>
  );
}
