import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  Terminal as TerminalIcon,
  BookOpen,
  Target,
  Play,
  RotateCcw,
  LogOut,
  CheckCircle2,
  Lightbulb,
  ChevronRight,
  Search,
  ShieldAlert,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  Sparkles,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  CommandCategory,
  LabProgress,
  LEVEL_LABELS,
  LinuxChallenge,
  LinuxCommandDoc,
  OutputLine,
  SandboxState,
  SkillLevel,
} from "../../lib/linuxLab/types";
import { filterCommands, getCommandDoc, LINUX_COMMANDS } from "../../lib/linuxLab/commandsData";
import {
  createInitialSandboxState,
  executeSandboxCommand,
  getAutocompleteCandidates,
} from "../../lib/linuxLab/sandboxEngine";
import { LINUX_CHALLENGES } from "../../lib/linuxLab/challengesData";
import {
  loadLabProgress,
  markChallengeCompleted,
  recordCommandExecution,
  resetLabProgress,
} from "../../lib/linuxLab/progressStorage";

export type LabInitialTab = "explore" | "challenges" | "shell";

interface LinuxLabViewProps {
  initialTab?: LabInitialTab;
  initialCommand?: string;
  initialChallengeId?: string;
  onExit: () => void;
}

interface SandboxTranscriptEntry {
  kind: "prompt" | "output" | "system";
  cwd?: string;
  user?: string;
  isRoot?: boolean;
  text: string;
  tone?: OutputLine["tone"];
}

const LEVEL_BADGE_STYLES: Record<SkillLevel, string> = {
  beginner: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  intermediate: "bg-amber-500/15 text-amber-300 border-amber-500/35",
  advanced: "bg-rose-500/15 text-rose-300 border-rose-500/35",
};

const TONE_CLASS: Record<NonNullable<OutputLine["tone"]>, string> = {
  normal: "text-emerald-200",
  cyan: "text-cyan-300",
  green: "text-emerald-400",
  yellow: "text-amber-300",
  red: "text-rose-400",
  dim: "text-zinc-400",
};

export default function LinuxLabView({
  initialTab = "explore",
  initialCommand,
  initialChallengeId,
  onExit,
}: LinuxLabViewProps) {
  const [activeTab, setActiveTab] = useState<LabInitialTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<SkillLevel | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<CommandCategory | "all">("all");

  const [selectedCmdName, setSelectedCmdName] = useState<string>(() => {
    if (initialCommand && getCommandDoc(initialCommand)) return initialCommand.toLowerCase();
    return LINUX_COMMANDS[0].name;
  });

  const [challengeLevelFilter, setChallengeLevelFilter] = useState<SkillLevel | "all">("all");
  const [activeChallengeId, setActiveChallengeId] = useState<string>(
    initialChallengeId && LINUX_CHALLENGES.some((c) => c.id === initialChallengeId)
      ? initialChallengeId
      : LINUX_CHALLENGES[0].id
  );
  const [revealedHints, setRevealedHints] = useState<number>(0);
  const [challengeFeedback, setChallengeFeedback] = useState<{
    passed: boolean;
    message: string;
  } | null>(null);

  const [sandboxState, setSandboxState] = useState<SandboxState>(() => {
    const base = createInitialSandboxState();
    if (initialTab === "challenges") {
      const ch = LINUX_CHALLENGES.find((c) => c.id === (initialChallengeId || LINUX_CHALLENGES[0].id));
      if (ch?.setupState) return ch.setupState(base);
    }
    return base;
  });

  const [transcript, setTranscript] = useState<SandboxTranscriptEntry[]>([
    {
      kind: "system",
      text: "MONIX Interactive Linux Sandbox ready. Type 'help' or click any example's Run button.",
      tone: "cyan",
    },
  ]);
  const [cmdInput, setCmdInput] = useState("");
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [sandboxExpanded, setSandboxExpanded] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [progress, setProgress] = useState<LabProgress>(() => loadLabProgress());

  const sandboxInputRef = useRef<HTMLInputElement>(null);
  const transcriptBottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    transcriptBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript, activeTab]);

  const filteredCommands = useMemo(
    () =>
      filterCommands({
        query: searchQuery,
        level: levelFilter,
        category: categoryFilter,
      }),
    [searchQuery, levelFilter, categoryFilter]
  );

  const selectedDoc: LinuxCommandDoc = useMemo(() => {
    return getCommandDoc(selectedCmdName) ?? LINUX_COMMANDS[0];
  }, [selectedCmdName]);

  const filteredChallenges = useMemo(() => {
    if (challengeLevelFilter === "all") return LINUX_CHALLENGES;
    return LINUX_CHALLENGES.filter((c) => c.level === challengeLevelFilter);
  }, [challengeLevelFilter]);

  const activeChallenge: LinuxChallenge = useMemo(() => {
    return LINUX_CHALLENGES.find((c) => c.id === activeChallengeId) ?? LINUX_CHALLENGES[0];
  }, [activeChallengeId]);

  const selectChallenge = useCallback((challenge: LinuxChallenge) => {
    setActiveChallengeId(challenge.id);
    setRevealedHints(0);
    setChallengeFeedback(null);
    setSandboxState((prev) => {
      const base = createInitialSandboxState();
      return challenge.setupState ? challenge.setupState(base) : prev.cwd ? base : base;
    });
    setTranscript((prev) => [
      ...prev,
      {
        kind: "system",
        text: `[Mission Loaded] ${challenge.title}: ${challenge.objective}`,
        tone: "yellow",
      },
    ]);
    setTimeout(() => sandboxInputRef.current?.focus(), 50);
  }, []);

  const runInSandbox = useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) return;

      if (trimmed === "exit" && !sandboxState.isRoot) {
        onExit();
        return;
      }

      if (trimmed === "exit" && sandboxState.isRoot) {
        setSandboxState((prev) => ({
          ...prev,
          isRoot: false,
          user: "monix",
          env: { ...prev.env, USER: "monix", HOME: "/home/monix" },
        }));
        setTranscript((prev) => [
          ...prev,
          { kind: "prompt", cwd: sandboxState.cwd, user: sandboxState.user, isRoot: sandboxState.isRoot, text: trimmed },
          { kind: "output", text: "Dropped root privileges back to monix.", tone: "dim" },
        ]);
        return;
      }

      const prevState = sandboxState;
      const result = executeSandboxCommand(trimmed, prevState);

      const firstToken = trimmed.split(/\s+/)[0]?.toLowerCase() === "sudo"
        ? trimmed.split(/\s+/)[1]?.toLowerCase() ?? "sudo"
        : trimmed.split(/\s+/)[0]?.toLowerCase() ?? "";

      let nextProg = recordCommandExecution(progress, firstToken);

      if (result.clear) {
        setTranscript([]);
      } else {
        const promptEntry: SandboxTranscriptEntry = {
          kind: "prompt",
          cwd: prevState.cwd,
          user: prevState.user,
          isRoot: prevState.isRoot,
          text: trimmed,
        };
        const outEntries: SandboxTranscriptEntry[] = result.output.map((o) => ({
          kind: "output",
          text: o.text,
          tone: o.tone,
        }));
        setTranscript((prev) => [...prev, promptEntry, ...outEntries]);
      }

      setSandboxState(result.nextState);
      setCmdHistory((prev) => [...prev, trimmed]);
      setHistoryIdx(-1);

      if (activeTab === "challenges") {
        const verification = activeChallenge.verify(trimmed, result, prevState, result.nextState);
        setChallengeFeedback({
          passed: verification.passed,
          message: verification.feedback,
        });
        if (verification.passed) {
          nextProg = markChallengeCompleted(nextProg, activeChallenge.id);
        }
      }

      setProgress(nextProg);
    },
    [sandboxState, progress, activeTab, activeChallenge, onExit]
  );

  const handleSandboxKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      const val = cmdInput;
      setCmdInput("");
      runInSandbox(val);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      const nextIdx = historyIdx < cmdHistory.length - 1 ? historyIdx + 1 : historyIdx;
      setHistoryIdx(nextIdx);
      setCmdInput(cmdHistory[cmdHistory.length - 1 - nextIdx] ?? "");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIdx > 0) {
        const nextIdx = historyIdx - 1;
        setHistoryIdx(nextIdx);
        setCmdInput(cmdHistory[cmdHistory.length - 1 - nextIdx] ?? "");
      } else {
        setHistoryIdx(-1);
        setCmdInput("");
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      const candidates = getAutocompleteCandidates(cmdInput, sandboxState);
      if (candidates.length === 1) {
        const parts = cmdInput.split(/\s+/);
        parts[parts.length - 1] = candidates[0];
        setCmdInput(parts.join(" ") + (candidates[0].endsWith("/") ? "" : " "));
      } else if (candidates.length > 1) {
        setTranscript((prev) => [
          ...prev,
          { kind: "system", text: candidates.join("  "), tone: "dim" },
        ]);
      }
    } else if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      setTranscript([]);
    }
  };

  const handleResetSandbox = () => {
    const fresh = createInitialSandboxState();
    setSandboxState(
      activeTab === "challenges" && activeChallenge.setupState
        ? activeChallenge.setupState(fresh)
        : fresh
    );
    setChallengeFeedback(null);
    setTranscript([
      { kind: "system", text: "Sandbox filesystem, processes, services, and firewall reset to baseline.", tone: "cyan" },
    ]);
  };

  const handleResetProgress = () => {
    setProgress(resetLabProgress());
    setChallengeFeedback(null);
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1200);
  };

  const formatPromptCwd = (cwd: string) => {
    if (cwd === "/home/monix") return "~";
    if (cwd.startsWith("/home/monix/")) return "~/" + cwd.slice("/home/monix/".length);
    return cwd;
  };

  const completionPct = Math.round(
    (progress.completedChallengeIds.length / Math.max(1, LINUX_CHALLENGES.length)) * 100
  );

  const renderSandboxPanel = (fullHeight: boolean) => (
    <div
      className={`flex flex-col border-t border-cyan-500/25 bg-[#070b10] ${
        fullHeight ? "flex-1 min-h-0" : sandboxExpanded ? "h-56 shrink-0" : "h-36 shrink-0"
      }`}
      onClick={() => sandboxInputRef.current?.focus()}
    >
      <div className="flex items-center justify-between px-3 py-1 bg-[#0c131d] border-b border-white/10 text-[11px] shrink-0">
        <div className="flex items-center gap-2 text-cyan-300 font-semibold tracking-wide">
          <TerminalIcon size={12} />
          <span>LIVE SANDBOX SHELL</span>
          <span className="text-zinc-500 font-normal hidden sm:inline">
            (Tab autocomplete · pipes | · redirection &gt; · type exit to leave lab)
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setTranscript([]);
            }}
            className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-300 transition"
          >
            Clear
          </button>
          {!fullHeight && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSandboxExpanded((v) => !v);
              }}
              title={sandboxExpanded ? "Compact shell" : "Expand shell"}
              className="p-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-300 transition"
            >
              {sandboxExpanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-xs leading-relaxed">
        {transcript.map((entry, idx) => {
          if (entry.kind === "prompt") {
            return (
              <div key={idx} className="whitespace-pre-wrap break-all">
                <span className={entry.isRoot ? "text-rose-400" : "text-emerald-400"}>
                  {entry.user ?? "monix"}@lab
                </span>
                <span className="text-zinc-500">:</span>
                <span className="text-cyan-400">{formatPromptCwd(entry.cwd ?? "~")}</span>
                <span className="text-zinc-400">{entry.isRoot ? "# " : "$ "}</span>
                <span className="text-white">{entry.text}</span>
              </div>
            );
          }
          return (
            <div
              key={idx}
              className={`whitespace-pre-wrap break-all ${TONE_CLASS[entry.tone ?? "normal"]}`}
            >
              {entry.text}
            </div>
          );
        })}

        <div className="flex items-center mt-1">
          <span className={sandboxState.isRoot ? "text-rose-400 shrink-0" : "text-emerald-400 shrink-0"}>
            {sandboxState.user}@lab
          </span>
          <span className="text-zinc-500 shrink-0">:</span>
          <span className="text-cyan-400 shrink-0">{formatPromptCwd(sandboxState.cwd)}</span>
          <span className="text-zinc-400 shrink-0">{sandboxState.isRoot ? "# " : "$ "}</span>
          <input
            ref={sandboxInputRef}
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            onKeyDown={handleSandboxKeyDown}
            className="bg-transparent border-none outline-none flex-1 text-white font-mono text-xs caret-cyan-400 min-w-0"
            placeholder="Type a Linux command (e.g. ls -la, grep -i failed /var/log/auth.log)..."
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
          />
        </div>
        <div ref={transcriptBottomRef} />
      </div>
    </div>
  );

  return (
    <div className="w-full h-full flex flex-col bg-[#0a0f14] text-zinc-100 font-mono select-text overflow-hidden">
      {/* ── Top Lab Header ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#0e1621] border-b border-cyan-500/25 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-cyan-400 font-bold text-xs tracking-wider">
            <TerminalIcon size={14} />
            <span>MONIX LINUX LAB</span>
          </div>

          <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-white/10 text-[11px]">
            <span className="text-zinc-400">
              Missions:{" "}
              <span className="text-emerald-400 font-semibold">
                {progress.completedChallengeIds.length}/{LINUX_CHALLENGES.length}
              </span>
            </span>
            <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <span className="text-zinc-500">|</span>
            <span className="text-zinc-400">
              Practiced: <span className="text-cyan-300 font-semibold">{progress.triedCommands.length}</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded bg-[#080c12] p-0.5 border border-white/10 text-[11px]">
            <button
              type="button"
              onClick={() => setActiveTab("explore")}
              className={`flex items-center gap-1 px-2 py-1 rounded transition ${
                activeTab === "explore"
                  ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <BookOpen size={12} />
              <span>Commands</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("challenges");
                if (activeChallenge.setupState) {
                  setSandboxState((prev) => activeChallenge.setupState!(prev));
                }
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded transition ${
                activeTab === "challenges"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Target size={12} />
              <span>Challenges</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("shell");
                setTimeout(() => sandboxInputRef.current?.focus(), 40);
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded transition ${
                activeTab === "shell"
                  ? "bg-purple-500/20 text-purple-300 border border-purple-500/30"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <TerminalIcon size={12} />
              <span>Shell</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetSandbox}
            title="Reset Sandbox Environment"
            className="flex items-center gap-1 px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-zinc-300 text-[11px] border border-white/10 transition"
          >
            <RotateCcw size={11} />
            <span className="hidden md:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={onExit}
            title="Return to MONIX Terminal"
            className="flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] border border-rose-500/30 transition"
          >
            <LogOut size={11} />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* ── Main Content Area ── */}
      {activeTab === "explore" && (
        <div className="flex-1 flex flex-col sm:flex-row min-h-0 overflow-hidden">
          {/* Left Command Directory */}
          <div className="sm:w-60 w-full sm:h-full max-h-44 sm:max-h-none border-b sm:border-b-0 sm:border-r border-white/10 bg-[#0b1118] flex flex-col shrink-0">
            <div className="p-2 space-y-1.5 border-b border-white/10">
              <div className="relative">
                <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search commands or flags..."
                  className="w-full pl-7 pr-2 py-1 rounded bg-[#070b10] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-500/50"
                />
              </div>

              <div className="flex gap-1 text-[10px]">
                {(["all", "beginner", "intermediate", "advanced"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevelFilter(lvl)}
                    className={`flex-1 py-0.5 rounded capitalize border transition ${
                      levelFilter === lvl
                        ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                        : "bg-white/5 text-zinc-400 border-transparent hover:text-white"
                    }`}
                  >
                    {lvl === "all" ? "All" : lvl.slice(0, 3)}
                  </button>
                ))}
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as CommandCategory | "all")}
                className="w-full bg-[#070b10] border border-white/10 rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-cyan-500/50"
              >
                <option value="all">All Categories ({LINUX_COMMANDS.length})</option>
                {(Object.keys(CATEGORY_LABELS) as CommandCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {filteredCommands.length === 0 ? (
                <div className="text-center text-zinc-500 text-xs py-6">No matching commands</div>
              ) : (
                filteredCommands.map((cmd) => {
                  const isSelected = cmd.name === selectedDoc.name;
                  const tried = progress.triedCommands.includes(cmd.name.toLowerCase());
                  return (
                    <button
                      key={cmd.name}
                      type="button"
                      onClick={() => setSelectedCmdName(cmd.name)}
                      className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-left text-xs transition ${
                        isSelected
                          ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/35"
                          : "hover:bg-white/5 text-zinc-300 border border-transparent"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              cmd.level === "beginner"
                                ? "bg-emerald-400"
                                : cmd.level === "intermediate"
                                  ? "bg-amber-400"
                                  : "bg-rose-400"
                            }`}
                          />
                          <span className="font-semibold truncate">{cmd.name}</span>
                        </div>
                        <div className="text-[10px] text-zinc-500 truncate pl-3">
                          {cmd.title}
                        </div>
                      </div>
                      {tried && <CheckCircle2 size={12} className="text-emerald-400 shrink-0 ml-1" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Command Documentation Pane */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#0a0f14]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-white">{selectedDoc.name}</h2>
                  <span className={`px-2 py-0.5 rounded text-[10px] border ${LEVEL_BADGE_STYLES[selectedDoc.level]}`}>
                    {LEVEL_LABELS[selectedDoc.level]}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] bg-white/5 text-cyan-300 border border-white/10">
                    {CATEGORY_LABELS[selectedDoc.category]}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-1">{selectedDoc.title} — {selectedDoc.summary}</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const sample = selectedDoc.examples[0]?.command ?? selectedDoc.name;
                  setCmdInput(sample);
                  sandboxInputRef.current?.focus();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-xs transition"
              >
                <Play size={11} />
                <span>Load into Sandbox</span>
              </button>
            </div>

            <div className="p-3 rounded bg-[#0f1722] border border-white/10 text-xs text-zinc-200 leading-relaxed">
              {selectedDoc.explanation}
            </div>

            {selectedDoc.safetyNote && (
              <div className="flex items-start gap-2 p-2.5 rounded bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                <ShieldAlert size={14} className="shrink-0 mt-0.5 text-amber-400" />
                <span>{selectedDoc.safetyNote}</span>
              </div>
            )}

            {/* Syntax */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-1">Syntax</div>
              <div className="flex items-center justify-between px-3 py-2 rounded bg-[#06090e] border border-cyan-500/20 text-xs text-cyan-300">
                <code>{selectedDoc.syntax}</code>
                <button
                  type="button"
                  onClick={() => copyText("syntax", selectedDoc.syntax)}
                  className="text-zinc-400 hover:text-white p-1"
                  title="Copy syntax"
                >
                  {copiedKey === "syntax" ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                </button>
              </div>
            </div>

            {/* Flags */}
            {selectedDoc.flags.length > 0 && (
              <div>
                <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Essential Flags &amp; Options
                </div>
                <div className="space-y-1.5">
                  {selectedDoc.flags.map((f) => (
                    <div
                      key={f.flag}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-2.5 py-2 rounded bg-[#0d141d] border border-white/10 text-xs"
                    >
                      <div className="flex items-start gap-2">
                        <code className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-semibold shrink-0">
                          {f.flag}
                        </code>
                        <span className="text-zinc-300">{f.description}</span>
                      </div>
                      {f.example && (
                        <button
                          type="button"
                          onClick={() => runInSandbox(f.example!)}
                          className="self-start sm:self-auto shrink-0 flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] transition"
                        >
                          <Play size={10} />
                          <span>Try</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Practical Use Cases */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                Practical Use Cases
              </div>
              <ul className="space-y-1 text-xs text-zinc-300">
                {selectedDoc.useCases.map((uc, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <ChevronRight size={13} className="text-cyan-400 shrink-0 mt-0.5" />
                    <span>{uc}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Real-World Examples */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                Real-World Examples (Click Run to Execute Live)
              </div>
              <div className="space-y-2">
                {selectedDoc.examples.map((ex, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded bg-[#0c131c] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <code className="text-xs text-emerald-300 break-all">$ {ex.command}</code>
                      <div className="text-[11px] text-zinc-400 mt-0.5">{ex.description}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyText(`ex-${idx}`, ex.command)}
                        className="p-1 rounded bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white"
                        title="Copy command"
                      >
                        {copiedKey === `ex-${idx}` ? (
                          <Check size={12} className="text-emerald-400" />
                        ) : (
                          <Copy size={12} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => runInSandbox(ex.command)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs transition"
                      >
                        <Play size={11} />
                        <span>Run</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Related Commands */}
            {selectedDoc.relatedCommands && selectedDoc.relatedCommands.length > 0 && (
              <div className="pt-1">
                <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Related Commands
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDoc.relatedCommands.map((rel) => {
                    const exists = Boolean(getCommandDoc(rel));
                    return (
                      <button
                        key={rel}
                        type="button"
                        disabled={!exists}
                        onClick={() => exists && setSelectedCmdName(rel)}
                        className={`px-2 py-0.5 rounded text-xs border transition ${
                          exists
                            ? "bg-white/5 hover:bg-cyan-500/15 text-cyan-300 border-white/10 hover:border-cyan-500/40"
                            : "bg-white/5 text-zinc-500 border-transparent cursor-default"
                        }`}
                      >
                        {rel}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "challenges" && (
        <div className="flex-1 flex flex-col sm:flex-row min-h-0 overflow-hidden">
          {/* Challenge List */}
          <div className="sm:w-64 w-full sm:h-full max-h-44 sm:max-h-none border-b sm:border-b-0 sm:border-r border-white/10 bg-[#0b1118] flex flex-col shrink-0">
            <div className="p-2 border-b border-white/10 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Guided Missions</span>
                <button
                  type="button"
                  onClick={handleResetProgress}
                  className="text-[10px] text-zinc-500 hover:text-rose-300 transition"
                >
                  Reset Progress
                </button>
              </div>
              <div className="flex gap-1 text-[10px]">
                {(["all", "beginner", "intermediate", "advanced"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setChallengeLevelFilter(lvl)}
                    className={`flex-1 py-0.5 rounded capitalize border transition ${
                      challengeLevelFilter === lvl
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                        : "bg-white/5 text-zinc-400 border-transparent hover:text-white"
                    }`}
                  >
                    {lvl === "all" ? "All" : lvl.slice(0, 3)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
              {filteredChallenges.map((ch) => {
                const solved = progress.completedChallengeIds.includes(ch.id);
                const isActive = ch.id === activeChallenge.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => selectChallenge(ch)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left text-xs transition ${
                      isActive
                        ? "bg-emerald-500/15 text-emerald-200 border border-emerald-500/35"
                        : "hover:bg-white/5 text-zinc-300 border border-transparent"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{ch.title}</div>
                      <div className="text-[10px] text-zinc-500 capitalize">
                        {ch.level} · {CATEGORY_LABELS[ch.category]}
                      </div>
                    </div>
                    {solved && <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Challenge Workspace */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0a0f14]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded text-[10px] border ${LEVEL_BADGE_STYLES[activeChallenge.level]}`}>
                  {LEVEL_LABELS[activeChallenge.level]}
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] bg-white/5 text-cyan-300 border border-white/10">
                  {CATEGORY_LABELS[activeChallenge.category]}
                </span>
                {progress.completedChallengeIds.includes(activeChallenge.id) && (
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    <CheckCircle2 size={11} />
                    Completed
                  </span>
                )}
              </div>
            </div>

            <h2 className="text-base font-bold text-white">{activeChallenge.title}</h2>

            <p className="text-xs text-zinc-300 leading-relaxed">{activeChallenge.briefing}</p>

            <div className="p-3 rounded bg-cyan-500/10 border border-cyan-500/30">
              <div className="text-[10px] uppercase tracking-wider text-cyan-400 font-semibold mb-1">
                Mission Objective
              </div>
              <div className="text-xs text-white">{activeChallenge.objective}</div>
            </div>

            {challengeFeedback && (
              <div
                className={`p-3 rounded border text-xs flex items-start justify-between gap-2 ${
                  challengeFeedback.passed
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                    : "bg-amber-500/10 border-amber-500/30 text-amber-200"
                }`}
              >
                <div className="flex items-start gap-2">
                  {challengeFeedback.passed ? (
                    <Sparkles size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Lightbulb size={15} className="text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <span>{challengeFeedback.message}</span>
                </div>

                {challengeFeedback.passed && (
                  <button
                    type="button"
                    onClick={() => {
                      const idx = LINUX_CHALLENGES.findIndex((c) => c.id === activeChallenge.id);
                      const next = LINUX_CHALLENGES[(idx + 1) % LINUX_CHALLENGES.length];
                      selectChallenge(next);
                    }}
                    className="shrink-0 px-2.5 py-1 rounded bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-500/50 text-[11px]"
                  >
                    Next Mission
                  </button>
                )}
              </div>
            )}

            {/* Hints & Guided Assistance */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {revealedHints < activeChallenge.hints.length && (
                <button
                  type="button"
                  onClick={() => setRevealedHints((h) => h + 1)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-xs transition"
                >
                  <Lightbulb size={12} />
                  <span>
                    Reveal Hint ({revealedHints}/{activeChallenge.hints.length})
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setCmdInput(activeChallenge.suggestedCommand);
                  sandboxInputRef.current?.focus();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-xs transition"
              >
                <TerminalIcon size={12} />
                <span>Insert Suggested Command</span>
              </button>
            </div>

            {revealedHints > 0 && (
              <div className="space-y-1.5">
                {activeChallenge.hints.slice(0, revealedHints).map((hint, i) => (
                  <div
                    key={i}
                    className="px-3 py-2 rounded bg-[#0f1722] border border-amber-500/25 text-xs text-amber-200"
                  >
                    <span className="text-amber-400 font-semibold">Hint {i + 1}: </span>
                    {hint}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Docked or Full-Height Sandbox Shell */}
      {renderSandboxPanel(activeTab === "shell")}
    </div>
  );
}
