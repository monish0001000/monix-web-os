import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Sparkles,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Pin,
  Mic,
  MicOff,
  Terminal,
  Globe,
  Layers,
  Wand2,
  X,
  ArrowRight,
} from "lucide-react";
import { useOSStore } from "@/lib/store";
import {
  planKernelWorkflow,
  executeKernelStep,
  type KernelStep,
} from "@/lib/auraKernel";

const QUICK_WORKFLOWS = [
  {
    name: "Recon Workspace",
    prompt: "switch to workspace 2 then open terminal then open browser",
  },
  {
    name: "Subnet CIDR Tool",
    prompt: "forge a subnet CIDR calculator",
  },
  {
    name: "Linux Lab Session",
    prompt: "run linux-cmd in terminal",
  },
  {
    name: "Tile Workspace",
    prompt: "tile windows",
  },
];

export default function AuraCommandBar() {
  const isOpen = useOSStore((s) => s.commandBarOpen);
  const setOpen = useOSStore((s) => s.setCommandBarOpen);
  const pinnedWorkflows = useOSStore((s) => s.pinnedWorkflows);
  const addPinnedWorkflow = useOSStore((s) => s.addPinnedWorkflow);
  const recentFiles = useOSStore((s) => s.recentFiles);
  const forgeApps = useOSStore((s) => s.forgeApps);

  const [query, setQuery] = useState("");
  const [steps, setSteps] = useState<KernelStep[]>([]);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [pinnedDone, setPinnedDone] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!useOSStore.getState().commandBarOpen);
      } else if (e.key === "Escape" && useOSStore.getState().commandBarOpen) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setOpen]);

  useEffect(() => {
    if (isOpen) {
      setPinnedDone(false);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const runPrompt = async (rawPrompt: string) => {
    const text = rawPrompt.trim();
    if (!text || isPlanning || isExecuting) return;
    setPinnedDone(false);
    setIsPlanning(true);
    setSteps([]);

    try {
      const planned = await planKernelWorkflow(text);
      setSteps(planned);
      setIsPlanning(false);
      setIsExecuting(true);

      for (let i = 0; i < planned.length; i++) {
        const s = planned[i];
        setSteps((prev) =>
          prev.map((item) => (item.id === s.id ? { ...item, status: "running" } : item))
        );
        try {
          const out = await executeKernelStep(s);
          setSteps((prev) =>
            prev.map((item) =>
              item.id === s.id ? { ...item, status: "done", output: out } : item
            )
          );
        } catch (err: any) {
          setSteps((prev) =>
            prev.map((item) =>
              item.id === s.id
                ? { ...item, status: "error", output: err?.message || "Failed" }
                : item
            )
          );
        }
        if (i < planned.length - 1) {
          await new Promise((r) => setTimeout(r, 180));
        }
      }
    } finally {
      setIsPlanning(false);
      setIsExecuting(false);
    }
  };

  const handleVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec || isListening) return;
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setIsListening(true);
    rec.onresult = (e: any) => {
      const spoken = String(e?.results?.[0]?.[0]?.transcript || "").trim();
      if (spoken) {
        setQuery(spoken);
        void runPrompt(spoken);
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[10000] flex items-start justify-center pt-[10vh] px-3 bg-black/65 backdrop-blur-md"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-cyan-400/25 bg-[#0a101d]/95 shadow-[0_24px_90px_rgba(0,0,0,0.85)] overflow-hidden text-white"
          >
            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runPrompt(query);
              }}
              className="flex items-center gap-3 px-4 py-3.5 border-b border-white/10"
            >
              <Sparkles className="w-5 h-5 text-cyan-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder='Ask AURA Kernel... (e.g. "open terminal then search linux ls" or "forge a CIDR calculator")'
                className="flex-1 bg-transparent text-sm text-white placeholder-white/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleVoiceInput}
                title="Voice command"
                className={`p-1.5 rounded-lg border transition-colors ${
                  isListening
                    ? "border-rose-400/60 bg-rose-500/20 text-rose-300 animate-pulse"
                    : "border-white/10 bg-white/5 text-white/60 hover:text-white"
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="submit"
                disabled={!query.trim() || isPlanning || isExecuting}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041018] text-xs font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                {isPlanning || isExecuting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5" />
                )}
                <span>Run</span>
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 text-white/40 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </form>

            {/* Body */}
            <div className="max-h-[60vh] overflow-y-auto p-4 space-y-4">
              {/* Live Step-by-Step Workflow Progress */}
              {steps.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                      Execution Plan ({steps.filter((s) => s.status === "done").length}/{steps.length})
                    </span>
                    {query.trim() && !pinnedDone && (
                      <button
                        type="button"
                        onClick={() => {
                          addPinnedWorkflow({
                            id: `wf_${Date.now()}`,
                            name: query.trim().slice(0, 32),
                            prompt: query.trim(),
                            createdAt: Date.now(),
                          });
                          setPinnedDone(true);
                        }}
                        className="flex items-center gap-1 text-[11px] text-cyan-300 hover:underline cursor-pointer"
                      >
                        <Pin className="w-3 h-3" /> Pin Workflow
                      </button>
                    )}
                    {pinnedDone && (
                      <span className="text-[11px] text-emerald-400">Pinned to OS Memory</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {steps.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-white/10 bg-white/5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {s.status === "done" ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : s.status === "running" ? (
                            <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
                          ) : s.status === "error" ? (
                            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          ) : (
                            <Search className="w-3.5 h-3.5 text-white/40 shrink-0" />
                          )}
                          <span className="font-medium truncate">{s.label}</span>
                        </div>
                        {s.output && (
                          <span className="text-[11px] text-white/50 truncate max-w-[45%]">
                            {s.output}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Workflows & Pinned Workflows */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                  Agentic Workflows
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[...pinnedWorkflows, ...QUICK_WORKFLOWS].slice(0, 6).map((wf, i) => (
                    <button
                      key={`${wf.name}_${i}`}
                      type="button"
                      onClick={() => {
                        setQuery(wf.prompt);
                        void runPrompt(wf.prompt);
                      }}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-cyan-500/10 hover:border-cyan-400/35 text-left transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{wf.name}</div>
                        <div className="text-[11px] text-white/45 truncate">{wf.prompt}</div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Pinned Forge Apps & Recent Files */}
              {(forgeApps.length > 0 || recentFiles.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {forgeApps.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45 flex items-center gap-1">
                        <Wand2 className="w-3 h-3 text-purple-400" /> AURA Forge Apps
                      </div>
                      {forgeApps.slice(0, 4).map((fa) => (
                        <button
                          key={fa.id}
                          type="button"
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent("aura-open-app", { detail: { appId: `forge:${fa.id}` } })
                            );
                            setOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-purple-500/10 text-left text-xs text-white/80 truncate cursor-pointer"
                        >
                          {fa.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {recentFiles.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45 flex items-center gap-1">
                        <Layers className="w-3 h-3 text-cyan-400" /> Recent VFS Files
                      </div>
                      {recentFiles.slice(0, 4).map((rf) => (
                        <button
                          key={rf.id}
                          type="button"
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent("aura-open-app", { detail: { appId: "files" } })
                            );
                            setOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/10 text-left text-xs text-white/80 truncate cursor-pointer"
                        >
                          {rf.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Quick Tool Shortcuts */}
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/10 text-[11px] text-white/50">
                <span className="flex items-center gap-1"><Terminal className="w-3 h-3" /> run &lt;cmd&gt;</span>
                <span>•</span>
                <span className="flex items-center gap-1"><Globe className="w-3 h-3" /> search &lt;query&gt;</span>
                <span>•</span>
                <span className="flex items-center gap-1"><Wand2 className="w-3 h-3" /> forge &lt;tool&gt;</span>
                <span className="ml-auto font-mono text-white/35">ESC to close</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
