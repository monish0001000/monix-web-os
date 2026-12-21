import { useOSStore } from "./store";
import { parseOmniboxInput } from "@/components/chrome-browser/browserUtils";

export type KernelToolName =
  | "open_app"
  | "close_app"
  | "switch_workspace"
  | "tile_windows"
  | "vfs_write"
  | "vfs_read"
  | "terminal_exec"
  | "browser_search"
  | "chess_move"
  | "forge_app";

export interface KernelStep {
  id: string;
  tool: KernelToolName;
  label: string;
  args: Record<string, unknown>;
  status: "pending" | "running" | "done" | "error";
  output?: string;
}

const APP_ALIASES: Record<string, string> = {
  terminal: "terminal",
  console: "terminal",
  shell: "terminal",
  browser: "browser",
  chrome: "browser",
  google: "browser",
  files: "files",
  vfs: "files",
  chess: "chess",
  aura: "aura",
  forge: "auraforge",
  "aura forge": "auraforge",
  cyberchef: "cyberchef",
  "code studio": "codestudio",
  codestudio: "codestudio",
  codepad: "codepad",
  notepad: "codepad",
  sentinel: "sentinel",
  settings: "settings",
  "task manager": "taskmanager",
  taskmanager: "taskmanager",
  "red team": "redteam",
  redteam: "redteam",
  threatmap: "threatmap",
  "threat map": "threatmap",
  "threat modeler": "threatmodeler",
  threatmodeler: "threatmodeler",
  cykrypt: "cykrypt",
  comm: "securecomm",
  "monix-comm": "securecomm",
  securecomm: "securecomm",
  dossier: "dossier",
  portfolio: "portfolio",
  github: "github",
  "fruit shop": "fruitshop",
  fruitshop: "fruitshop",
  "like os": "heartlike",
  heartlike: "heartlike",
  like: "heartlike",
  trash: "trash",
  wallpaper: "wallpaperpicker",
  wallpapers: "wallpaperpicker",
};

function resolveAppId(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  if (APP_ALIASES[clean]) return APP_ALIASES[clean];
  for (const [k, v] of Object.entries(APP_ALIASES)) {
    if (clean.includes(k)) return v;
  }
  return null;
}

/**
 * Deterministic fast-path planner supporting single or chained ("then" / "and then" / ";") intents.
 */
export function buildDeterministicPlan(prompt: string): KernelStep[] {
  const clauses = prompt
    .split(/\s*(?:->|;|\band\s+then\b|\bthen\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const steps: KernelStep[] = [];
  let idx = 0;

  for (const clause of clauses) {
    const lower = clause.toLowerCase();

    // Workspace switch
    const wsMatch = lower.match(/(?:switch|go|move)?\s*(?:to\s*)?(?:workspace|sector|desktop)\s*0?([1-4])/);
    if (wsMatch) {
      const ws = Number(wsMatch[1]);
      steps.push({
        id: `step_${++idx}`,
        tool: "switch_workspace",
        label: `Switch to Workspace 0${ws}`,
        args: { workspace: ws },
        status: "pending",
      });
      continue;
    }

    // Tile windows
    if (/\btile\b.*\bwindows?\b|\bsplit\s*screen\b/i.test(lower)) {
      steps.push({
        id: `step_${++idx}`,
        tool: "tile_windows",
        label: "Tile open windows side-by-side",
        args: { layout: "side_by_side" },
        status: "pending",
      });
      continue;
    }

    // Close all / close app
    if (/\bclose\s+all\b/i.test(lower)) {
      steps.push({
        id: `step_${++idx}`,
        tool: "close_app",
        label: "Close all windows in current workspace",
        args: { appId: "all" },
        status: "pending",
      });
      continue;
    }

    // Forge app generation
    const forgeMatch = clause.match(/^(?:forge|build|create|generate)\s+(?:me\s+)?(?:a|an)?\s*(.+)/i);
    if (forgeMatch && !/\bfile\b|\bfolder\b/i.test(lower)) {
      const toolPrompt = forgeMatch[1].trim();
      steps.push({
        id: `step_${++idx}`,
        tool: "forge_app",
        label: `Generate mini-app: "${toolPrompt}"`,
        args: { prompt: toolPrompt },
        status: "pending",
      });
      continue;
    }

    // Terminal command
    const termMatch = clause.match(/^(?:run|exec|execute)\s+(.+?)(?:\s+in\s+terminal)?$/i);
    if (termMatch) {
      const command = termMatch[1].trim();
      steps.push({
        id: `step_${++idx}`,
        tool: "terminal_exec",
        label: `Run "${command}" in Terminal`,
        args: { command },
        status: "pending",
      });
      continue;
    }

    // VFS write
    const writeMatch = clause.match(/^(?:write|save|create)\s+file\s+([^\s]+)\s+(?:with|:)\s+(.+)$/i);
    if (writeMatch) {
      steps.push({
        id: `step_${++idx}`,
        tool: "vfs_write",
        label: `Save VFS file "${writeMatch[1]}"`,
        args: { name: writeMatch[1], content: writeMatch[2] },
        status: "pending",
      });
      continue;
    }

    // Browser search
    const searchMatch = clause.match(/^(?:search|google|browse|open\s+url)\s+(?:for\s+)?(.+)$/i);
    if (searchMatch) {
      const query = searchMatch[1].trim();
      steps.push({
        id: `step_${++idx}`,
        tool: "browser_search",
        label: `Search Browser: "${query}"`,
        args: { query },
        status: "pending",
      });
      continue;
    }

    // Chess voice move
    const chessMatch = clause.match(/^(?:chess\s+move|play\s+move|move)\s+(.+)$/i);
    if (chessMatch) {
      steps.push({
        id: `step_${++idx}`,
        tool: "chess_move",
        label: `Play Chess move "${chessMatch[1].trim()}"`,
        args: { move: chessMatch[1].trim() },
        status: "pending",
      });
      continue;
    }

    // Open app
    const openMatch = clause.match(/^(?:open|launch|start)\s+(.+)$/i);
    const candidate = openMatch ? openMatch[1] : clause;
    const appId = resolveAppId(candidate);
    if (appId) {
      steps.push({
        id: `step_${++idx}`,
        tool: "open_app",
        label: `Open ${appId}`,
        args: { appId },
        status: "pending",
      });
      continue;
    }
  }

  return steps;
}

/**
 * Uses free Groq / Gemini LLM if available to decompose complex multi-app goals into KernelSteps,
 * falling back cleanly to deterministic parsing.
 */
export async function planKernelWorkflow(prompt: string): Promise<KernelStep[]> {
  const deterministic = buildDeterministicPlan(prompt);
  if (deterministic.length > 0) return deterministic;

  const groqKey = (import.meta.env.VITE_GROQ_API_KEY as string | undefined)?.trim();
  const geminiKey = (import.meta.env.VITE_GEMINI_KEY_1 as string | undefined)?.trim();

  const sysPrompt = `You are MONIX WebOS AURA Kernel. Convert the user's goal into a JSON array of OS tool steps.
Available tools:
- open_app: {"appId": "terminal"|"browser"|"files"|"chess"|"codestudio"|"codepad"|"cyberchef"|"sentinel"|"auraforge"|"heartlike"|"settings"}
- switch_workspace: {"workspace": 1|2|3|4}
- tile_windows: {"layout": "side_by_side"}
- vfs_write: {"name": "filename.txt", "content": "..."}
- terminal_exec: {"command": "ls -la"}
- browser_search: {"query": "..."}
- forge_app: {"prompt": "..."}
Return ONLY a valid JSON array like [{"tool":"open_app","label":"Open Terminal","args":{"appId":"terminal"}}].`;

  try {
    if (groqKey) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          temperature: 0.1,
          max_tokens: 450,
          messages: [
            { role: "system", content: sysPrompt },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.choices?.[0]?.message?.content || "");
        const match = raw.match(/\[[\s\S]*\]/);
        if (match) {
          const parsed = JSON.parse(match[0]) as Array<{
            tool: KernelToolName;
            label: string;
            args: Record<string, unknown>;
          }>;
          return parsed.map((s, i) => ({
            id: `llm_step_${i + 1}`,
            tool: s.tool,
            label: s.label || s.tool,
            args: s.args || {},
            status: "pending",
          }));
        }
      }
    } else if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${sysPrompt}\n\nUser goal: ${prompt}` }] }],
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
        const match = raw.match(/\[[\s\S]*\]/);
        if (match) {
          const parsed = JSON.parse(match[0]) as Array<{
            tool: KernelToolName;
            label: string;
            args: Record<string, unknown>;
          }>;
          return parsed.map((s, i) => ({
            id: `llm_step_${i + 1}`,
            tool: s.tool,
            label: s.label || s.tool,
            args: s.args || {},
            status: "pending",
          }));
        }
      }
    }
  } catch (err) {
    console.warn("[AuraKernel] LLM planning fallback:", err);
  }

  // Ultimate fallback: search in browser or open AURA Forge
  return [
    {
      id: "fallback_1",
      tool: "browser_search",
      label: `Search Browser for "${prompt}"`,
      args: { query: prompt },
      status: "pending",
    },
  ];
}

export async function executeKernelStep(step: KernelStep): Promise<string> {
  const store = useOSStore.getState();

  switch (step.tool) {
    case "open_app": {
      const appId = String(step.args.appId || "");
      window.dispatchEvent(new CustomEvent("aura-open-app", { detail: { appId } }));
      return `Opened ${appId}`;
    }
    case "close_app": {
      const appId = String(step.args.appId || "all");
      if (appId === "all") {
        window.dispatchEvent(new CustomEvent("aura-close-all"));
        return "Closed all windows in active workspace";
      }
      store.killProcess(appId);
      return `Closed ${appId}`;
    }
    case "switch_workspace": {
      const ws = Number(step.args.workspace || 1);
      store.setActiveWorkspace(ws);
      return `Switched to Sector 0${Math.min(4, Math.max(1, ws))}`;
    }
    case "tile_windows": {
      window.dispatchEvent(
        new CustomEvent("monix-tile-windows", { detail: { layout: step.args.layout || "side_by_side" } })
      );
      return "Tiled active windows";
    }
    case "vfs_write": {
      const name = String(step.args.name || `note_${Date.now()}.txt`);
      const content = String(step.args.content || "");
      const id = `root/${name}`;
      store.addVFSNode({
        id,
        name,
        type: "file",
        parentId: "root",
        url: `data:text/plain;charset=utf-8,${encodeURIComponent(content)}`,
        ext: name.includes(".") ? name.split(".").pop()?.toLowerCase() : "txt",
        size: content.length,
        isUserCreated: true,
      });
      store.recordRecentFile({ id, name, path: id, openedAt: Date.now() });
      return `Saved ${name} to VFS`;
    }
    case "vfs_read": {
      const name = String(step.args.name || "").toLowerCase();
      const found = store.localFileSystem.find((n) => n.name.toLowerCase().includes(name));
      return found ? `Found ${found.name}` : `File "${name}" not found`;
    }
    case "terminal_exec": {
      const command = String(step.args.command || "ls");
      window.dispatchEvent(new CustomEvent("aura-open-app", { detail: { appId: "terminal" } }));
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("monix-terminal-exec", { detail: { command } }));
      }, 250);
      return `Executed "${command}" in Terminal`;
    }
    case "browser_search": {
      const query = String(step.args.query || "");
      const url = parseOmniboxInput(query, "google");
      window.dispatchEvent(new CustomEvent("aura-open-app", { detail: { appId: "browser" } }));
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("monix-browser-navigate", { detail: { url } }));
      }, 250);
      return `Navigated Browser to ${url}`;
    }
    case "chess_move": {
      const move = String(step.args.move || "");
      window.dispatchEvent(new CustomEvent("aura-open-app", { detail: { appId: "chess" } }));
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("monix-chess-voice-move", { detail: { move } }));
      }, 250);
      return `Sent Chess move "${move}"`;
    }
    case "forge_app": {
      const prompt = String(step.args.prompt || "");
      window.dispatchEvent(new CustomEvent("aura-open-app", { detail: { appId: "auraforge" } }));
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("monix-forge-generate", { detail: { prompt } }));
      }, 250);
      return `Opened AURA Forge for "${prompt}"`;
    }
    default:
      return "Done";
  }
}
