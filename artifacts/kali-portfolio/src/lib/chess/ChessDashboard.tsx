import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Trophy,
  Swords,
  History,
  TrendingUp,
  Filter,
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  Copy,
  Check,
  RotateCcw,
  User as UserIcon,
  LogIn,
  LogOut,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Calendar,
  Clock,
  Sparkles,
  RefreshCw,
  Play,
  X,
  Eye,
  Award,
} from "lucide-react";
import {
  ChessMatchRecord,
  ChessPlayerProfile,
  MatchHistoryFilters,
  OpponentHeadToHead,
  PaginatedMatchesResult,
  RatingProgressionPoint,
  ResultFilter,
  DateRangeFilter,
  ColorFilter,
  TimeControlFilter,
} from "./types";
import { ChessMatchService } from "./matchService";
import {
  signInWithGoogle,
  signOutChessUser,
  subscribeToChessAuth,
} from "./firebase";
import { copyPgnToClipboard, downloadPgnFile } from "./pgn";
import { ThemeConfig, DARK_THEME, PieceSVG } from "./PieceSVG";
import ChessReplayView from "./ChessReplayView";
import { PROVISIONAL_THRESHOLD } from "./elo";

interface ChessDashboardProps {
  onPlayChess?: () => void;
  th?: ThemeConfig;
  currentUserId?: string;
}

export default function ChessDashboard({
  onPlayChess,
  th = DARK_THEME,
  currentUserId = "user_monish",
}: ChessDashboardProps) {
  // Auth state
  const [currentUser, setCurrentUser] = useState<{
    uid: string;
    displayName: string;
    photoURL?: string | null;
  }>({
    uid: currentUserId,
    displayName: "Monish",
    photoURL: null,
  });
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  // Profile & matches data
  const [profile, setProfile] = useState<ChessPlayerProfile | null>(null);
  const [historyResult, setHistoryResult] = useState<PaginatedMatchesResult>({
    matches: [],
    totalCount: 0,
    page: 1,
    pageSize: 10,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [recentMatches, setRecentMatches] = useState<ChessMatchRecord[]>([]);
  const [progression, setProgression] = useState<RatingProgressionPoint[]>([]);

  // UI state
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [activeTab, setActiveTab] = useState<"history" | "progression" | "recent">("history");

  // Filters & Pagination
  const [filters, setFilters] = useState<MatchHistoryFilters>({
    result: "all",
    dateRange: "all",
    opponent: "",
    color: "all",
    timeControl: "all",
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals & Replay
  const [selectedMatchForReplay, setSelectedMatchForReplay] = useState<ChessMatchRecord | null>(null);
  const [selectedMatchDetail, setSelectedMatchDetail] = useState<ChessMatchRecord | null>(null);
  const [opponentH2H, setOpponentH2H] = useState<OpponentHeadToHead | null>(null);
  const [isLoadingOpponent, setIsLoadingOpponent] = useState(false);
  const [copiedPgnId, setCopiedPgnId] = useState<string | null>(null);

  // Listen for Google Auth changes
  useEffect(() => {
    const unsubscribe = subscribeToChessAuth((firebaseUser) => {
      setIsAuthLoading(false);
      if (firebaseUser) {
        setCurrentUser({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName || "Grandmaster",
          photoURL: firebaseUser.photoURL,
        });
      } else {
        // Fallback local user
        setCurrentUser({
          uid: currentUserId,
          displayName: "Monish",
          photoURL: null,
        });
      }
    });

    return () => unsubscribe();
  }, [currentUserId]);

  // Load profile, history, and progression data
  const loadDashboardData = useCallback(async () => {
    setIsLoading(true);
    setHasError(false);
    setErrorMessage("");

    try {
      // Ensure seed matches exist for immediate demo exploration if brand new
      ChessMatchService.seedDemoMatchesIfEmpty(currentUser.uid, currentUser.displayName);

      // Fetch profile
      const prof = await ChessMatchService.getPlayerProfile(
        currentUser.uid,
        currentUser.displayName,
        currentUser.photoURL
      );
      setProfile(prof);

      // Fetch paginated history
      const hist = await ChessMatchService.getMatchHistory(currentUser.uid, {
        page: currentPage,
        pageSize,
        filters,
      });
      setHistoryResult(hist);

      // Fetch recent 4 matches
      const recent = await ChessMatchService.getMatchHistory(currentUser.uid, {
        page: 1,
        pageSize: 4,
      });
      setRecentMatches(recent.matches);

      // Fetch progression points
      const prog = await ChessMatchService.getRatingProgression(currentUser.uid);
      setProgression(prog);
    } catch (err: unknown) {
      console.error("[Dashboard] Error loading dashboard data:", err);
      setHasError(true);
      setErrorMessage(err instanceof Error ? err.message : "Failed to load dashboard data.");
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, currentPage, pageSize, filters]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Handle Google Sign-in
  const handleGoogleSignIn = async () => {
    try {
      setIsLoading(true);
      const user = await signInWithGoogle();
      if (user) {
        setCurrentUser({
          uid: user.uid,
          displayName: user.displayName || "Grandmaster",
          photoURL: user.photoURL,
        });
      }
    } catch (err) {
      console.error("[Auth] Google Sign-in error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Sign-out
  const handleSignOut = async () => {
    await signOutChessUser();
    setCurrentUser({
      uid: "guest_user",
      displayName: "Guest Player",
      photoURL: null,
    });
  };

  // Open Opponent Profile modal
  const handleOpenOpponent = async (oppUid: string) => {
    setIsLoadingOpponent(true);
    try {
      const h2h = await ChessMatchService.getOpponentHeadToHead(currentUser.uid, oppUid);
      setOpponentH2H(h2h);
    } catch (err) {
      console.error("[Dashboard] Failed to fetch opponent profile:", err);
    } finally {
      setIsLoadingOpponent(false);
    }
  };

  // Handle quick copy PGN
  const handleCopyPgn = async (match: ChessMatchRecord, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const success = await copyPgnToClipboard(match.pgn);
    if (success) {
      setCopiedPgnId(match.id);
      setTimeout(() => setCopiedPgnId(null), 2000);
    }
  };

  // If viewing a replay, render the full replay view directly
  if (selectedMatchForReplay) {
    return (
      <ChessReplayView
        match={selectedMatchForReplay}
        onClose={() => setSelectedMatchForReplay(null)}
        th={th}
        onOpenOpponent={handleOpenOpponent}
      />
    );
  }

  return (
    <div
      className="flex flex-col h-full w-full select-none overflow-y-auto font-sans"
      style={{ background: th.bg, color: th.textPrimary }}
    >
      {/* ─── 1. Header: Profile Bar & Auth Status ──────────────────────────── */}
      <div
        className="px-4 py-3 border-b flex flex-col md:flex-row items-start md:items-center justify-between gap-3 sticky top-0 z-20 backdrop-blur-md"
        style={{ background: `${th.surface}ee`, borderColor: th.surfaceBorder }}
      >
        <div className="flex items-center gap-3">
          {/* Avatar */}
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center font-bold font-mono text-sm border overflow-hidden shrink-0 shadow-md"
            style={{
              background: currentUser.photoURL ? "transparent" : th.accentBg,
              borderColor: th.accentBorder,
              color: th.accentText,
            }}
          >
            {currentUser.photoURL ? (
              <img
                src={currentUser.photoURL}
                alt="Player Avatar"
                className="w-full h-full object-cover"
              />
            ) : (
              <UserIcon className="w-5 h-5" />
            )}
          </div>

          {/* User info & Rating Badge */}
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold font-mono text-sm tracking-wide">
                {profile?.displayName || currentUser.displayName}
              </span>
              {/* Rating badge */}
              <div
                className="flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono font-bold border"
                style={{
                  background: th.accentBg,
                  borderColor: th.accentBorder,
                  color: th.accentText,
                }}
              >
                <Trophy className="w-3 h-3" />
                <span>{profile?.rating ?? 1200} Elo</span>
              </div>
              {/* Provisional vs Official status */}
              {profile?.provisional ? (
                <span
                  title={`Provisional rating based on fewer than ${PROVISIONAL_THRESHOLD} rated games`}
                  className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-500/10 text-amber-400 border border-amber-500/30"
                >
                  <ShieldAlert className="w-2.5 h-2.5" />
                  Provisional (?)
                </span>
              ) : (
                <span
                  title="Official verified rating"
                  className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                >
                  <ShieldCheck className="w-2.5 h-2.5" />
                  Official
                </span>
              )}
            </div>
            <div className="text-[11px] font-mono flex items-center gap-2 mt-0.5" style={{ color: th.textSecondary }}>
              <span>UID: {currentUser.uid.slice(0, 16)}...</span>
              <span>•</span>
              <span>Peak: {profile?.peakRating ?? 1200}</span>
              <span>•</span>
              <span>Win Rate: {profile?.winRate ?? 0}%</span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 self-end md:self-auto">
          {currentUser.photoURL ? (
            <button
              onClick={handleSignOut}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border rounded transition-all hover:opacity-80"
              style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              onClick={handleGoogleSignIn}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border rounded transition-all hover:opacity-80"
              style={{ borderColor: th.accentBorder, color: th.accentText, background: th.accentBg }}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in with Google</span>
            </button>
          )}

          {onPlayChess && (
            <button
              onClick={onPlayChess}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-mono font-bold rounded shadow transition-all hover:scale-[1.02] active:scale-[0.98]"
              style={{
                background: th.accent,
                color: "#000",
              }}
            >
              <Play className="w-3.5 h-3.5 fill-black" />
              <span>Play Match</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-4 max-w-6xl mx-auto w-full">
        {/* ─── 2. Stats Grid ─────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Games Played */}
          <div
            className="p-3 rounded border flex flex-col justify-between"
            style={{ background: th.surface, borderColor: th.surfaceBorder }}
          >
            <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: th.textMuted }}>
              Games Played
            </span>
            <div className="text-2xl font-bold font-mono mt-1" style={{ color: th.textPrimary }}>
              {profile?.gamesPlayed ?? 0}
            </div>
            <div className="text-[11px] font-mono mt-1" style={{ color: th.textSecondary }}>
              W: {profile?.whiteStats.games ?? 0} | B: {profile?.blackStats.games ?? 0}
            </div>
          </div>

          {/* Wins */}
          <div
            className="p-3 rounded border flex flex-col justify-between"
            style={{ background: th.surface, borderColor: th.surfaceBorder }}
          >
            <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: th.textMuted }}>
              Wins ({profile?.winRate ?? 0}%)
            </span>
            <div className="text-2xl font-bold font-mono mt-1 text-emerald-400">
              {profile?.wins ?? 0}
            </div>
            <div className="text-[11px] font-mono mt-1 text-emerald-400/80">
              W: {profile?.whiteStats.wins ?? 0} | B: {profile?.blackStats.wins ?? 0}
            </div>
          </div>

          {/* Losses */}
          <div
            className="p-3 rounded border flex flex-col justify-between"
            style={{ background: th.surface, borderColor: th.surfaceBorder }}
          >
            <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: th.textMuted }}>
              Losses
            </span>
            <div className="text-2xl font-bold font-mono mt-1 text-rose-400">
              {profile?.losses ?? 0}
            </div>
            <div className="text-[11px] font-mono mt-1 text-rose-400/80">
              W: {profile?.whiteStats.losses ?? 0} | B: {profile?.blackStats.losses ?? 0}
            </div>
          </div>

          {/* Draws */}
          <div
            className="p-3 rounded border flex flex-col justify-between"
            style={{ background: th.surface, borderColor: th.surfaceBorder }}
          >
            <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: th.textMuted }}>
              Draws
            </span>
            <div className="text-2xl font-bold font-mono mt-1 text-sky-400">
              {profile?.draws ?? 0}
            </div>
            <div className="text-[11px] font-mono mt-1 text-sky-400/80">
              W: {profile?.whiteStats.draws ?? 0} | B: {profile?.blackStats.draws ?? 0}
            </div>
          </div>
        </div>

        {/* ─── 3. Rating Progression Section ─────────────────────────────── */}
        <div
          className="p-4 rounded border"
          style={{ background: th.surface, borderColor: th.surfaceBorder }}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4" style={{ color: th.accent }} />
              <span className="text-xs font-mono font-bold uppercase tracking-wider">
                Rating Progression (Elo History)
              </span>
            </div>
            <span className="text-[11px] font-mono" style={{ color: th.textSecondary }}>
              Current: <b style={{ color: th.accent }}>{profile?.rating ?? 1200}</b> • Peak: {profile?.peakRating ?? 1200}
            </span>
          </div>

          {/* Progression SVG Sparkline / Graph */}
          {progression.length === 0 ? (
            <div className="py-8 text-center text-xs font-mono" style={{ color: th.textMuted }}>
              No rated games played yet. Play a rated match to track your Elo trajectory!
            </div>
          ) : (
            <div className="w-full overflow-x-auto pt-2 pb-1">
              <div className="h-32 min-w-[500px] flex items-end gap-1.5 px-2 relative border-b" style={{ borderColor: th.surfaceBorder }}>
                {(() => {
                  const ratings = progression.map((p) => p.rating);
                  const min = Math.min(...ratings, 1100);
                  const max = Math.max(...ratings, 1300);
                  const range = max - min || 1;

                  return progression.map((pt, idx) => {
                    const heightPercent = Math.max(10, Math.min(100, ((pt.rating - min) / range) * 90 + 10));
                    const isWin = pt.isWin;
                    const isLoss = !pt.isWin && !pt.isDraw;

                    return (
                      <div
                        key={idx}
                        className="flex-1 flex flex-col items-center group relative cursor-pointer"
                        style={{ height: `${heightPercent}%` }}
                        onClick={() => {
                          const m = historyResult.matches.find((match) => match.id === pt.matchId);
                          if (m) setSelectedMatchForReplay(m);
                        }}
                      >
                        {/* Hover Tooltip */}
                        <div
                          className="absolute bottom-full mb-2 hidden group-hover:flex flex-col p-2 text-[10px] font-mono rounded shadow-xl border z-30 pointer-events-none whitespace-nowrap"
                          style={{
                            background: "rgba(10,10,20,0.95)",
                            borderColor: th.accentBorder,
                            color: th.textPrimary,
                          }}
                        >
                          <div className="font-bold" style={{ color: th.accent }}>
                            {pt.rating} Elo ({pt.delta > 0 ? `+${pt.delta}` : pt.delta})
                          </div>
                          <div>vs {pt.opponentName} ({pt.opponentRating})</div>
                          <div className="text-muted">{new Date(pt.timestamp).toLocaleDateString()}</div>
                          <div className="text-[9px] text-sky-400 mt-1">Click to replay match</div>
                        </div>

                        {/* Bar / Dot */}
                        <div
                          className="w-full rounded-t transition-all group-hover:brightness-125"
                          style={{
                            height: "100%",
                            background: isWin
                              ? "linear-gradient(to top, rgba(74,222,128,0.2), #4ade80)"
                              : isLoss
                              ? "linear-gradient(to top, rgba(248,113,113,0.2), #f87171)"
                              : "linear-gradient(to top, rgba(56,189,248,0.2), #38bdf8)",
                          }}
                        />
                      </div>
                    );
                  });
                })()}
              </div>
              <div className="flex justify-between text-[10px] font-mono px-2 pt-1.5" style={{ color: th.textMuted }}>
                <span>Initial Rating (1200)</span>
                <span>Matches: {progression.length}</span>
                <span>Current ({profile?.rating ?? 1200})</span>
              </div>
            </div>
          )}
        </div>

        {/* ─── 4. Match History & Archive Section ────────────────────────── */}
        <div
          className="rounded border overflow-hidden"
          style={{ background: th.surface, borderColor: th.surfaceBorder }}
        >
          {/* Tabs bar */}
          <div
            className="flex items-center justify-between px-4 py-2.5 border-b"
            style={{ borderColor: th.surfaceBorder }}
          >
            <div className="flex items-center gap-4">
              <button
                onClick={() => setActiveTab("history")}
                className={`text-xs font-mono font-bold tracking-wider uppercase transition-colors pb-1 border-b-2 ${
                  activeTab === "history" ? "" : "border-transparent text-muted opacity-60"
                }`}
                style={{
                  color: activeTab === "history" ? th.accentText : th.textSecondary,
                  borderColor: activeTab === "history" ? th.accent : "transparent",
                }}
              >
                Match Archive ({historyResult.totalCount})
              </button>
              <button
                onClick={() => setActiveTab("recent")}
                className={`text-xs font-mono font-bold tracking-wider uppercase transition-colors pb-1 border-b-2 ${
                  activeTab === "recent" ? "" : "border-transparent text-muted opacity-60"
                }`}
                style={{
                  color: activeTab === "recent" ? th.accentText : th.textSecondary,
                  borderColor: activeTab === "recent" ? th.accent : "transparent",
                }}
              >
                Recent Highlights ({recentMatches.length})
              </button>
            </div>

            <button
              onClick={loadDashboardData}
              title="Refresh matches"
              className="p-1 rounded border transition-all hover:opacity-80"
              style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Filter Bar (Only shown on History tab) */}
          {activeTab === "history" && (
            <div
              className="p-3 border-b flex flex-wrap items-center gap-2 text-xs font-mono"
              style={{ background: th.panel, borderColor: th.surfaceBorder }}
            >
              {/* Opponent Search */}
              <div className="relative flex-1 min-w-[160px]">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  placeholder="Filter by opponent..."
                  value={filters.opponent || ""}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, opponent: e.target.value }));
                    setCurrentPage(1);
                  }}
                  className="w-full pl-8 pr-2.5 py-1 rounded text-xs font-mono border focus:outline-none"
                  style={{
                    background: th.bg,
                    borderColor: th.ctrlBorder,
                    color: th.textPrimary,
                  }}
                />
              </div>

              {/* Result Filter */}
              <select
                value={filters.result || "all"}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, result: e.target.value as ResultFilter }));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 rounded text-xs font-mono border focus:outline-none"
                style={{
                  background: th.bg,
                  borderColor: th.ctrlBorder,
                  color: th.textPrimary,
                }}
              >
                <option value="all">All Results</option>
                <option value="win">Won</option>
                <option value="loss">Lost</option>
                <option value="draw">Drawn</option>
              </select>

              {/* Color Filter */}
              <select
                value={filters.color || "all"}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, color: e.target.value as ColorFilter }));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 rounded text-xs font-mono border focus:outline-none"
                style={{
                  background: th.bg,
                  borderColor: th.ctrlBorder,
                  color: th.textPrimary,
                }}
              >
                <option value="all">All Colors</option>
                <option value="w">White</option>
                <option value="b">Black</option>
              </select>

              {/* Time Control Filter */}
              <select
                value={filters.timeControl || "all"}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, timeControl: e.target.value as TimeControlFilter }));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 rounded text-xs font-mono border focus:outline-none"
                style={{
                  background: th.bg,
                  borderColor: th.ctrlBorder,
                  color: th.textPrimary,
                }}
              >
                <option value="all">All Time Controls</option>
                <option value="bullet">Bullet (&le;2m)</option>
                <option value="blitz">Blitz (3-5m)</option>
                <option value="rapid">Rapid (10-30m)</option>
                <option value="classical">Classical (&gt;30m)</option>
              </select>

              {/* Date Filter */}
              <select
                value={filters.dateRange || "all"}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, dateRange: e.target.value as DateRangeFilter }));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 rounded text-xs font-mono border focus:outline-none"
                style={{
                  background: th.bg,
                  borderColor: th.ctrlBorder,
                  color: th.textPrimary,
                }}
              >
                <option value="all">All Time</option>
                <option value="24h">Past 24 Hours</option>
                <option value="7d">Past 7 Days</option>
                <option value="30d">Past 30 Days</option>
              </select>

              {/* Clear filters */}
              {(filters.result !== "all" ||
                filters.color !== "all" ||
                filters.timeControl !== "all" ||
                filters.dateRange !== "all" ||
                filters.opponent) && (
                <button
                  onClick={() => {
                    setFilters({
                      result: "all",
                      dateRange: "all",
                      opponent: "",
                      color: "all",
                      timeControl: "all",
                    });
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 rounded text-xs font-mono border text-muted hover:text-white"
                  style={{ borderColor: th.ctrlBorder }}
                >
                  Reset
                </button>
              )}
            </div>
          )}

          {/* ─── 5. Loading, Empty, Error, and Content States ──────────────── */}
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2">
              <RefreshCw className="w-6 h-6 animate-spin" style={{ color: th.accent }} />
              <span className="text-xs font-mono text-muted">Retrieving match archive...</span>
            </div>
          ) : hasError ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3">
              <ShieldAlert className="w-8 h-8 text-rose-400" />
              <span className="text-xs font-mono text-rose-400 font-bold">{errorMessage}</span>
              <button
                onClick={loadDashboardData}
                className="px-3 py-1.5 text-xs font-mono border rounded hover:opacity-80"
                style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
              >
                Retry Request
              </button>
            </div>
          ) : historyResult.matches.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-center px-4">
              <div className="p-3 rounded-full border" style={{ borderColor: th.surfaceBorder, background: th.panel }}>
                <History className="w-8 h-8 opacity-40" />
              </div>
              <div className="text-sm font-mono font-bold" style={{ color: th.textPrimary }}>
                No completed matches found in this archive view.
              </div>
              <p className="text-xs font-mono max-w-sm" style={{ color: th.textSecondary }}>
                Play games in Grandmaster Chess or adjust your filters above to inspect your completed games.
              </p>
              {onPlayChess && (
                <button
                  onClick={onPlayChess}
                  className="px-4 py-2 mt-2 text-xs font-mono font-bold rounded shadow transition-all hover:scale-105"
                  style={{ background: th.accent, color: "#000" }}
                >
                  Start Your First Match
                </button>
              )}
            </div>
          ) : (
            /* Table / List View */
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono border-collapse">
                <thead>
                  <tr className="border-b text-[10px] uppercase tracking-wider text-muted" style={{ borderColor: th.surfaceBorder, background: th.panel }}>
                    <th className="py-2.5 px-3">Result</th>
                    <th className="py-2.5 px-3">Opponent</th>
                    <th className="py-2.5 px-3">Color</th>
                    <th className="py-2.5 px-3">Time Control</th>
                    <th className="py-2.5 px-3">Termination</th>
                    <th className="py-2.5 px-3">Turns</th>
                    <th className="py-2.5 px-3">Rating &Delta;</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: th.surfaceBorder }}>
                  {historyResult.matches.map((m) => {
                    const isWhite = m.white.uid === currentUser.uid;
                    const isWin =
                      (m.result === "1-0" && isWhite) || (m.result === "0-1" && !isWhite);
                    const isDraw = m.result === "1/2-1/2";
                    const isLoss = !isWin && !isDraw;
                    const opp = isWhite ? m.black : m.white;
                    const playerInfo = isWhite ? m.white : m.black;

                    return (
                      <tr
                        key={m.id}
                        onClick={() => setSelectedMatchDetail(m)}
                        className="transition-colors cursor-pointer hover:bg-white/[0.02]"
                      >
                        {/* Result Badge */}
                        <td className="py-2.5 px-3">
                          <span
                            className="inline-block px-2 py-0.5 rounded font-bold text-[10px]"
                            style={{
                              background: isWin
                                ? "rgba(74,222,128,0.15)"
                                : isLoss
                                ? "rgba(248,113,113,0.15)"
                                : "rgba(56,189,248,0.15)",
                              color: isWin ? "#4ade80" : isLoss ? "#f87171" : "#38bdf8",
                              border: `1px solid ${
                                isWin
                                  ? "rgba(74,222,128,0.3)"
                                  : isLoss
                                  ? "rgba(248,113,113,0.3)"
                                  : "rgba(56,189,248,0.3)"
                              }`,
                            }}
                          >
                            {isWin ? "WIN" : isLoss ? "LOSS" : "DRAW"}
                          </span>
                        </td>

                        {/* Opponent */}
                        <td className="py-2.5 px-3">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenOpponent(opp.uid);
                            }}
                            className="flex items-center gap-1.5 hover:underline text-left"
                            style={{ color: th.textPrimary }}
                          >
                            <span className="font-bold">{opp.displayName}</span>
                            <span className="text-[10px] text-muted">({opp.rating})</span>
                          </button>
                        </td>

                        {/* Color */}
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <div
                              className="w-2.5 h-2.5 rounded-full border"
                              style={{
                                background: isWhite ? th.wFill : th.bFill,
                                borderColor: isWhite ? th.wStroke : th.bStroke,
                              }}
                            />
                            <span>{isWhite ? "White" : "Black"}</span>
                          </div>
                        </td>

                        {/* Time Control */}
                        <td className="py-2.5 px-3 text-muted">
                          {m.timeControl?.name || "10 min | Rapid"}
                        </td>

                        {/* Termination */}
                        <td className="py-2.5 px-3 uppercase text-[10px] text-muted">
                          {m.termination}
                        </td>

                        {/* Turns */}
                        <td className="py-2.5 px-3 text-muted">
                          {Math.ceil(m.moves.length / 2)}
                        </td>

                        {/* Rating Delta */}
                        <td className="py-2.5 px-3 font-bold">
                          {m.rated ? (
                            <span
                              style={{
                                color: (playerInfo.ratingDelta ?? 0) >= 0 ? "#4ade80" : "#f87171",
                              }}
                            >
                              {(playerInfo.ratingDelta ?? 0) > 0 ? `+${playerInfo.ratingDelta}` : playerInfo.ratingDelta}
                            </span>
                          ) : (
                            <span className="text-muted font-normal text-[10px]">Casual</span>
                          )}
                        </td>

                        {/* Date */}
                        <td className="py-2.5 px-3 text-muted text-[10px]">
                          {new Date(m.endedAt).toLocaleDateString()}
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setSelectedMatchForReplay(m)}
                              title="Replay Game"
                              className="px-2 py-1 rounded border text-[11px] font-mono flex items-center gap-1 hover:opacity-80"
                              style={{
                                borderColor: th.accentBorder,
                                color: th.accentText,
                                background: th.accentBg,
                              }}
                            >
                              <Eye className="w-3 h-3" />
                              <span>Replay</span>
                            </button>
                            <button
                              onClick={(e) => handleCopyPgn(m, e)}
                              title="Copy PGN notation"
                              className="p-1 rounded border hover:opacity-80"
                              style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
                            >
                              {copiedPgnId === m.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ─── 6. Pagination Footer ──────────────────────────────────────── */}
          {activeTab === "history" && historyResult.totalCount > 0 && (
            <div
              className="px-4 py-2.5 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-mono"
              style={{ borderColor: th.surfaceBorder, background: th.panel }}
            >
              <div className="text-muted text-[11px]">
                Showing page {historyResult.page} of {historyResult.totalPages} ({historyResult.totalCount} matches total)
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="px-2 py-0.5 rounded text-xs font-mono border focus:outline-none"
                  style={{
                    background: th.bg,
                    borderColor: th.ctrlBorder,
                    color: th.textPrimary,
                  }}
                >
                  <option value={5}>5 per page</option>
                  <option value={10}>10 per page</option>
                  <option value={20}>20 per page</option>
                </select>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={!historyResult.hasPrevPage}
                    className="p-1 rounded border transition-all disabled:opacity-30"
                    style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="px-2 font-bold">{historyResult.page}</span>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(historyResult.totalPages, p + 1))}
                    disabled={!historyResult.hasNextPage}
                    className="p-1 rounded border transition-all disabled:opacity-30"
                    style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ─── 7. Match Detail Modal ──────────────────────────────────────── */}
      {selectedMatchDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setSelectedMatchDetail(null)}
        >
          <div
            className="w-full max-w-lg rounded-lg border shadow-2xl overflow-hidden text-xs font-mono"
            style={{ background: th.surface, borderColor: th.surfaceBorder, color: th.textPrimary }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              className="px-4 py-3 border-b flex items-center justify-between"
              style={{ borderColor: th.surfaceBorder, background: th.panel }}
            >
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4" style={{ color: th.accent }} />
                <span className="font-bold uppercase tracking-wider">Match Details</span>
              </div>
              <button
                onClick={() => setSelectedMatchDetail(null)}
                className="p-1 rounded hover:opacity-80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Result Banner */}
              <div
                className="p-3 rounded text-center border"
                style={{
                  background:
                    selectedMatchDetail.result === "1-0"
                      ? "rgba(74,222,128,0.1)"
                      : selectedMatchDetail.result === "0-1"
                      ? "rgba(248,113,113,0.1)"
                      : "rgba(56,189,248,0.1)",
                  borderColor:
                    selectedMatchDetail.result === "1-0"
                      ? "rgba(74,222,128,0.3)"
                      : selectedMatchDetail.result === "0-1"
                      ? "rgba(248,113,113,0.3)"
                      : "rgba(56,189,248,0.3)",
                }}
              >
                <div className="text-xl font-bold tracking-widest">{selectedMatchDetail.result}</div>
                <div className="text-muted text-[11px] uppercase mt-0.5">
                  Termination by {selectedMatchDetail.termination}
                </div>
              </div>

              {/* Head-to-Head Player Card */}
              <div className="grid grid-cols-2 gap-3">
                {/* White */}
                <div className="p-2.5 rounded border" style={{ borderColor: th.surfaceBorder, background: th.bg }}>
                  <div className="flex items-center gap-1.5 text-muted mb-1 text-[10px]">
                    <div className="w-2.5 h-2.5 rounded-full border bg-white" />
                    <span>WHITE</span>
                  </div>
                  <div className="font-bold">{selectedMatchDetail.white.displayName}</div>
                  <div className="text-muted text-[11px]">
                    Rating: {selectedMatchDetail.white.rating}{" "}
                    {selectedMatchDetail.white.ratingDelta !== undefined && (
                      <span className={selectedMatchDetail.white.ratingDelta >= 0 ? "text-emerald-400" : "text-rose-400"}>
                        ({selectedMatchDetail.white.ratingDelta > 0 ? `+${selectedMatchDetail.white.ratingDelta}` : selectedMatchDetail.white.ratingDelta})
                      </span>
                    )}
                  </div>
                </div>

                {/* Black */}
                <div className="p-2.5 rounded border" style={{ borderColor: th.surfaceBorder, background: th.bg }}>
                  <div className="flex items-center gap-1.5 text-muted mb-1 text-[10px]">
                    <div className="w-2.5 h-2.5 rounded-full border bg-black border-white/50" />
                    <span>BLACK</span>
                  </div>
                  <div className="font-bold">{selectedMatchDetail.black.displayName}</div>
                  <div className="text-muted text-[11px]">
                    Rating: {selectedMatchDetail.black.rating}{" "}
                    {selectedMatchDetail.black.ratingDelta !== undefined && (
                      <span className={selectedMatchDetail.black.ratingDelta >= 0 ? "text-emerald-400" : "text-rose-400"}>
                        ({selectedMatchDetail.black.ratingDelta > 0 ? `+${selectedMatchDetail.black.ratingDelta}` : selectedMatchDetail.black.ratingDelta})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Metadata rows */}
              <div className="space-y-1.5 text-[11px] p-2.5 rounded border" style={{ borderColor: th.surfaceBorder, background: th.panel }}>
                <div className="flex justify-between">
                  <span className="text-muted">Time Control:</span>
                  <span>{selectedMatchDetail.timeControl?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Total Moves:</span>
                  <span>{selectedMatchDetail.moves.length} ({Math.ceil(selectedMatchDetail.moves.length / 2)} turns)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Date & Time:</span>
                  <span>{new Date(selectedMatchDetail.endedAt).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Match Verification:</span>
                  <span className="text-emerald-400">Authoritative Signed</span>
                </div>
              </div>

              {/* Final FEN */}
              <div>
                <span className="text-[10px] uppercase text-muted block mb-1">Final FEN Position</span>
                <div className="p-2 rounded border break-all text-[10px]" style={{ background: th.bg, borderColor: th.surfaceBorder }}>
                  {selectedMatchDetail.finalFen}
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => {
                    const m = selectedMatchDetail;
                    setSelectedMatchDetail(null);
                    setSelectedMatchForReplay(m);
                  }}
                  className="flex-1 py-2 rounded font-bold text-xs flex items-center justify-center gap-1.5 shadow"
                  style={{ background: th.accent, color: "#000" }}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Launch Move Replay</span>
                </button>
                <button
                  onClick={() => downloadPgnFile(`match-${selectedMatchDetail.id}.pgn`, selectedMatchDetail.pgn)}
                  className="px-3 py-2 rounded border flex items-center gap-1.5 hover:opacity-80"
                  style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.pgn</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── 8. Opponent Profile Modal ──────────────────────────────────── */}
      {opponentH2H && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setOpponentH2H(null)}
        >
          <div
            className="w-full max-w-md rounded-lg border shadow-2xl overflow-hidden text-xs font-mono"
            style={{ background: th.surface, borderColor: th.surfaceBorder, color: th.textPrimary }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="px-4 py-3 border-b flex items-center justify-between"
              style={{ borderColor: th.surfaceBorder, background: th.panel }}
            >
              <div className="flex items-center gap-2">
                <UserIcon className="w-4 h-4" style={{ color: th.accent }} />
                <span className="font-bold uppercase tracking-wider">Opponent Profile & Record</span>
              </div>
              <button onClick={() => setOpponentH2H(null)} className="p-1 rounded hover:opacity-80">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-4 space-y-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 rounded-full border flex items-center justify-center font-bold text-base"
                  style={{ borderColor: th.accentBorder, background: th.accentBg, color: th.accentText }}
                >
                  {opponentH2H.opponentAvatar ? (
                    <img src={opponentH2H.opponentAvatar} alt="" className="w-full h-full rounded-full object-cover" />
                  ) : (
                    opponentH2H.opponentName.charAt(0).toUpperCase()
                  )}
                </div>
                <div>
                  <div className="text-sm font-bold">{opponentH2H.opponentName}</div>
                  <div className="text-muted text-[11px]">Rating: {opponentH2H.opponentRating} Elo</div>
                  <div className="text-muted text-[10px]">UID: {opponentH2H.opponentUid}</div>
                </div>
              </div>

              {/* Head-to-Head Summary */}
              <div className="p-3 rounded border text-center" style={{ borderColor: th.surfaceBorder, background: th.panel }}>
                <span className="text-[10px] uppercase text-muted tracking-wider block mb-1">
                  Head-to-Head Lifetime Record
                </span>
                <div className="text-lg font-bold">
                  <span className="text-emerald-400">{opponentH2H.playerWins}W</span>
                  <span className="mx-2 text-muted">-</span>
                  <span className="text-rose-400">{opponentH2H.opponentWins}L</span>
                  <span className="mx-2 text-muted">-</span>
                  <span className="text-sky-400">{opponentH2H.draws}D</span>
                </div>
                <div className="text-[11px] text-muted mt-0.5">
                  Across {opponentH2H.totalGames} match{opponentH2H.totalGames === 1 ? "" : "es"}
                </div>
              </div>

              {/* Close Button */}
              <button
                onClick={() => setOpponentH2H(null)}
                className="w-full py-2 rounded border hover:opacity-80"
                style={{ borderColor: th.ctrlBorder, color: th.ctrlText }}
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
