import { useState, useRef, useEffect, useCallback, lazy, Suspense } from "react";
import { AnimatePresence, motion } from "framer-motion";
import TopPanel from "./TopPanel";
import DesktopIcons from "./DesktopIcons";
import RightClickMenu from "./RightClickMenu";
import { playClickSound, playCloseSound } from "@/utils/SoundEngine";
import type { MediaType } from "./MediaViewerApp";
import { useOSStore } from "@/lib/store";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import { loadUnifiedOSMemory, scheduleSaveUnifiedOSMemory } from "@/lib/osMemoryService";
import AuraBall from "@/components/ui/AuraBall";

const Terminal        = lazy(() => import("./Terminal"));
const FileExplorer    = lazy(() => import("./FileExplorer"));
const Trash           = lazy(() => import("./Trash"));
const GitHubApp       = lazy(() => import("./GitHubApp"));
const PortfolioApp    = lazy(() => import("./PortfolioApp"));
const FruitShopApp    = lazy(() => import("./FruitShopApp"));
const BrowserApp      = lazy(() => import("./BrowserApp"));
const WallpaperPicker = lazy(() => import("./WallpaperPicker"));
const SentinelApp     = lazy(() => import("./SentinelApp"));
const AuraApp         = lazy(() => import("./AuraApp"));
const CyberChefApp    = lazy(() => import("./CyberChefApp"));
const CodeStudioApp   = lazy(() => import("./CodeStudioApp"));
const ThreatModelerApp = lazy(() => import("./ThreatModelerApp"));
const ChessApp        = lazy(() => import("./ChessApp"));
const CykryptApp      = lazy(() => import("./CykryptApp"));
const TaskManagerApp  = lazy(() => import("./TaskManagerApp"));
const SettingsApp     = lazy(() => import("./SettingsApp"));
const ThreatMapApp    = lazy(() => import("./ThreatMapApp"));
const CodePadApp      = lazy(() => import("./CodePadApp"));
const SecureCommApp   = lazy(() => import("./SecureCommApp"));
const DossierApp      = lazy(() => import("./DossierApp"));
const RedTeamApp      = lazy(() => import("./RedTeamApp"));
const HeartLikeApp    = lazy(() => import("./HeartLikeApp"));
const AuraForgeApp    = lazy(() => import("./AuraForgeApp"));
const MediaViewerApp  = lazy(() => import("./MediaViewerApp"));

function AppWindowFallback() {
  return (
    <div className="fixed inset-0 pointer-events-none flex items-center justify-center z-50">
      <div className="px-3.5 py-2 rounded-xl bg-[#0a101d]/90 border border-cyan-400/25 text-xs font-mono text-cyan-300 shadow-lg">
        Loading module...
      </div>
    </div>
  );
}

// ── Process info registry ─────────────────────────────────────────────────────
const PROCESS_INFO: Record<string, { name: string; icon: string }> = {
  redteam:         { name: "Red Team Simulator",icon: "redteam" },
  terminal:        { name: "Root Terminal",     icon: "terminal" },
  files:           { name: "VFS Vault",         icon: "files" },
  trash:           { name: "Quarantine Trash",  icon: "trash" },
  github:          { name: "GitHub Nexus",      icon: "github" },
  portfolio:       { name: "Operative Dossier", icon: "portfolio" },
  fruitshop:       { name: "MONIX Market",      icon: "fruitshop" },
  heartlike:       { name: "Like MONIX OS",     icon: "heartlike" },
  auraforge:       { name: "AURA Forge",        icon: "auraforge" },
  browser:         { name: "NetRunner Browser", icon: "browser" },
  wallpaperpicker: { name: "Holo Wallpapers",   icon: "wallpaperpicker" },
  sentinel:        { name: "Sentinel SOC",      icon: "sentinel" },
  aura:            { name: "AURA Neural AI",    icon: "aura" },
  cyberchef:       { name: "CyberChef Forge",   icon: "cyberchef" },
  codestudio:      { name: "Code Studio",       icon: "codestudio" },
  threatmodeler:   { name: "Threat Modeler",    icon: "threatmodeler" },
  chess:           { name: "Grandmaster Chess", icon: "chess" },
  cykrypt:         { name: "CYKRYPT Arena",     icon: "cykrypt" },
  taskmanager:     { name: "Kernel Monitor",    icon: "taskmanager" },
  settings:        { name: "Kernel Settings",   icon: "settings" },
  threatmap:       { name: "Cyber Threat Map",  icon: "threatmap" },
  codepad:         { name: "NanoPad Editor",    icon: "codepad" },
  securecomm:      { name: "MONIX-COMM",        icon: "securecomm" },
  dossier:         { name: "Classified Dossier",icon: "dossier" },
};

function genPID(): string {
  return "0x" + Math.floor(Math.random() * 0xffff).toString(16).toUpperCase().padStart(4, "0");
}

export interface WindowEntry {
  id: string;
  minimized: boolean;
  zIndex: number;
  workspace?: number;
  props?: Record<string, string>;
}

const WINDOW_LABELS: Record<string, string> = {
  redteam:         "PhishGuard — Threat Simulator",
  terminal:        "Terminal",
  files:           "Files",
  trash:           "Trash",
  github:          "GitHub",
  portfolio:       "Portfolio",
  fruitshop:       "MONIX Market — Fruit Shop",
  heartlike:       "Like MONIX OS",
  auraforge:       "AURA Forge — Generative App Canvas",
  browser:         "Web Browser",
  wallpaperpicker: "Wallpaper Picker",
  sentinel:        "Sentinel SOC",
  aura:            "AURA AI",
  cyberchef:       "CyberChef",
  codestudio:      "Code Studio",
  threatmodeler:   "Threat Modeler",
  chess:           "Monix Grandmaster Chess",
  cykrypt:         "CYKRYPT — CTF Arena",
  taskmanager:     "System Monitor",
  settings:        "Settings",
  threatmap:       "Live Cyber Threat Map",
  codepad:         "CodePad",
  securecomm:      "MONIX-COMM — Secure Channel",
  dossier:         "Classified Dossier — MONIX Intel Bureau",
};

interface SelectionBox {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  isVisible: boolean;
}

export default function Desktop() {
  const [windows, setWindows] = useState<WindowEntry[]>([]);
  const [activeWindow, setActiveWindow] = useState<string>("");
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [selectedIcon, setSelectedIcon] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [arrangeVersion, setArrangeVersion] = useState(0);
  const [showGamesTip, setShowGamesTip] = useState(false);
  const [showTryAuraTip, setShowTryAuraTip] = useState(false);
  const [selectionBox, setSelectionBox] = useState<SelectionBox>({
    startX: 0, startY: 0, endX: 0, endY: 0, isVisible: false,
  });

  const nextZ = useRef(20);
  const desktopRef = useRef<HTMLDivElement>(null);
  const isDraggingSelection = useRef(false);

  const activeWorkspace = useOSStore((s) => s.activeWorkspace);
  const setActiveWorkspace = useOSStore((s) => s.setActiveWorkspace);
  const forgeApps = useOSStore((s) => s.forgeApps);
  const setForgeApps = useOSStore((s) => s.setForgeApps);
  const pinnedWorkflows = useOSStore((s) => s.pinnedWorkflows);
  const setPinnedWorkflows = useOSStore((s) => s.setPinnedWorkflows);
  const recentFiles = useOSStore((s) => s.recentFiles);
  const { user } = useChessAuth();
  const memoryHydratedRef = useRef(false);

  const currentWallpaper = useOSStore((s) => s.currentWallpaper);
  const cursorStyle = useOSStore((s) => s.cursorStyle);
  const cursorColor = useOSStore((s) => s.cursorColor);
  const preloadLocalFS       = useOSStore((s) => s.preloadLocalFS);
  const setOpenWindowCallback = useOSStore((s) => s.setOpenWindowCallback);
  const registerProcess = useOSStore((s) => s.registerProcess);
  const unregisterProcess = useOSStore((s) => s.unregisterProcess);
  const updateProcessMinimized = useOSStore((s) => s.updateProcessMinimized);
  const focusWindow = useOSStore((s) => s.focusWindow);
  const toggleMinimize = useOSStore((s) => s.toggleMinimize);
  const setKillCallback = useOSStore((s) => s.setKillCallback);
  const computedCursor =
    cursorStyle === "crosshair" || cursorStyle === "target" ? "crosshair" : "default";

  // Stable refs so callbacks never close over stale state
  const handleCloseWindowRef = useRef<(id: string) => void>(() => {});
  const handleOpenWindowRef  = useRef<(id: string) => void>(() => {});

  // Hydrate Unified OS Memory (forge apps, pinned workflows, workspace state)
  useEffect(() => {
    let active = true;
    void loadUnifiedOSMemory(user?.uid).then((mem) => {
      if (!active) return;
      memoryHydratedRef.current = true;
      setForgeApps(mem.forgeApps);
      setPinnedWorkflows(mem.pinnedWorkflows);
      if (mem.activeWorkspace >= 1 && mem.activeWorkspace <= 4) {
        setActiveWorkspace(mem.activeWorkspace);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.uid, setForgeApps, setPinnedWorkflows, setActiveWorkspace]);

  useEffect(() => {
    if (!memoryHydratedRef.current) return;
    const workspaceWindows: Record<string, string[]> = { "1": [], "2": [], "3": [], "4": [] };
    for (const w of windows) {
      const key = String(w.workspace ?? 1);
      workspaceWindows[key] = [...(workspaceWindows[key] || []), w.id];
    }
    scheduleSaveUnifiedOSMemory(
      {
        activeWorkspace,
        workspaceWindows,
        recentFiles,
        pinnedWorkflows,
        aiContext: [],
        forgeApps,
        updatedAt: Date.now(),
      },
      user?.uid
    );
  }, [activeWorkspace, windows, forgeApps, pinnedWorkflows, recentFiles, user?.uid]);

  // Auto-arm Aura AI if mic already granted; otherwise show "Try Aura AI" once
  useEffect(() => {
    let active = true;
    const prompted = typeof localStorage !== "undefined" && localStorage.getItem("monix_aura_mic_prompted") === "1";

    const initMic = async () => {
      try {
        if (navigator.permissions?.query) {
          const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
          if (!active) return;
          if (status.state === "granted") {
            useOSStore.getState().startAuraListening();
            return;
          }
          if (status.state === "prompt" && !prompted) {
            setShowTryAuraTip(true);
            return;
          }
        }
      } catch {}

      if (prompted) {
        useOSStore.getState().startAuraListening();
      } else if (active) {
        setShowTryAuraTip(true);
      }
    };

    void initMic();
    return () => {
      active = false;
    };
  }, []);

  const handleEnableAuraMic = async () => {
    try {
      const stream = await navigator.mediaDevices?.getUserMedia?.({ audio: true });
      stream?.getTracks().forEach((t) => t.stop());
    } catch {}
    try {
      localStorage.setItem("monix_aura_mic_prompted", "1");
    } catch {}
    setShowTryAuraTip(false);
    useOSStore.getState().startAuraListening();
  };

  // Preload the static VFS once on desktop mount (synchronous — zero UI delay)
  useEffect(() => {
    preloadLocalFS();
  }, [preloadLocalFS]);

  // Register the kill callback once so TaskManager can force-close windows
  useEffect(() => {
    setKillCallback((id: string) => handleCloseWindowRef.current(id));
  }, [setKillCallback]);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    const showT = setTimeout(() => {
      setShowGamesTip(true);
      const hideT = setTimeout(() => setShowGamesTip(false), 8000);
      return () => clearTimeout(hideT);
    }, 10000);
    return () => clearTimeout(showT);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === "Escape") {
        e.preventDefault();
        handleOpenWindow("taskmanager");
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  // ── Register openWindow callback with the store (for AURA voice commands) ──
  useEffect(() => {
    setOpenWindowCallback((id: string) => handleOpenWindowRef.current(id));

    const handleCloseAll = () => {
      setWindows([]);
      setActiveWindow("");
    };
    window.addEventListener("aura-close-all", handleCloseAll);

    // AURA voice "Type [text]" — inject text into focused input
    const handleTypeText = (e: Event) => {
      const text = (e as CustomEvent<{ text: string }>).detail?.text;
      if (!text) return;
      const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) {
        const nativeSetter = Object.getOwnPropertyDescriptor(
          el.tagName === "INPUT"
            ? HTMLInputElement.prototype
            : HTMLTextAreaElement.prototype,
          "value"
        )?.set;
        const newVal = el.value + text;
        nativeSetter?.call(el, newVal);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    };
    window.addEventListener("aura-type-text", handleTypeText);

    const handleOpenApp = (e: Event) => {
      const appId = (e as CustomEvent<{ appId: string }>).detail?.appId;
      if (appId) {
        handleOpenWindowRef.current?.(appId);
      }
    };
    window.addEventListener("monix-open-app", handleOpenApp);

    const handleSwitchWs = (e: Event) => {
      const ws = (e as CustomEvent<{ workspace?: number }>).detail?.workspace;
      if (ws) useOSStore.getState().setActiveWorkspace(ws);
    };
    window.addEventListener("monix-switch-workspace", handleSwitchWs);

    return () => {
      window.removeEventListener("aura-close-all", handleCloseAll);
      window.removeEventListener("aura-type-text", handleTypeText);
      window.removeEventListener("monix-open-app", handleOpenApp);
      window.removeEventListener("monix-switch-workspace", handleSwitchWs);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bringToFront = (id: string) => {
    const z = nextZ.current++;
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, zIndex: z, minimized: false } : w)));
    setActiveWindow(id);
    updateProcessMinimized(id, false);
    focusWindow(id);
  };

  const handleOpenWindow = (id: string) => {
    playClickSound();
    // Check before setWindows so we don't rely on setter callback side-effects
    const isNew = !windows.some((w) => w.id === id);
    setWindows((prev) => {
      const existing = prev.find((w) => w.id === id);
      const z = nextZ.current++;
      if (existing) return prev.map((w) => (w.id === id ? { ...w, minimized: false, zIndex: z } : w));
      return [...prev, { id, minimized: false, zIndex: z }];
    });
    // Register or un-minimize in process store
    const info = PROCESS_INFO[id] ?? { name: id.startsWith("forge:") ? "Forged Mini-App" : id, icon: id.startsWith("forge:") ? "auraforge" : "⬜" };
    const ws = useOSStore.getState().activeWorkspace;
    if (isNew) {
      setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, workspace: ws } : w)));
      registerProcess({
        id,
        name: info.name,
        icon: info.icon,
        pid: genPID(),
        workspace: ws,
        isMinimized: false,
        launchedAt: Date.now(),
      });
    } else {
      setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, workspace: w.workspace ?? ws } : w)));
      updateProcessMinimized(id, false);
    }
    setActiveWindow(id);
    setContextMenu(null);
  };

  const handleCloseWindow = (id: string) => {
    playCloseSound();
    setWindows((prev) => prev.filter((w) => w.id !== id));
    setActiveWindow((prev) => {
      if (prev !== id) return prev;
      const remaining = windows.filter((w) => w.id !== id && !w.minimized);
      return remaining.length > 0 ? remaining[remaining.length - 1].id : "";
    });
    unregisterProcess(id);
  };

  // Keep refs in sync so callbacks are never stale
  handleCloseWindowRef.current = handleCloseWindow;
  handleOpenWindowRef.current  = handleOpenWindow;

  const handleMinimizeWindow = (id: string) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, minimized: true } : w)));
    updateProcessMinimized(id, true);
    toggleMinimize(id);
    if (activeWindow === id) {
      const visible = windows.filter((w) => w.id !== id && !w.minimized);
      setActiveWindow(visible.length > 0 ? visible[visible.length - 1].id : "");
    }
  };

  const handleTaskbarClick = (id: string) => {
    const win = windows.find((w) => w.id === id);
    if (!win) return;
    if (win.minimized) bringToFront(id);
    else if (activeWindow === id) handleMinimizeWindow(id);
    else bringToFront(id);
  };

  const handleDesktopClick = () => {
    if (!isDraggingSelection.current) {
      setContextMenu(null);
      setSelectedIcon(null);
    }
  };

  const handleRightClick = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
    setSelectedIcon(null);
  };

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    setArrangeVersion((v) => v + 1);
    setTimeout(() => setIsRefreshing(false), 350);
  }, []);

  const handleOpenMediaViewer = useCallback((fileName: string, fileUrl: string, fileType: string) => {
    const id = `mediaviewer-${Date.now()}`;
    const z = nextZ.current++;
    setWindows((prev) => [...prev, { id, minimized: false, zIndex: z, props: { fileName, fileUrl, fileType } }]);
    setActiveWindow(id);
    registerProcess({
      id,
      name: fileName.length > 20 ? fileName.slice(0, 18) + "…" : fileName,
      icon: fileType === "image" ? "🖼️" : fileType === "video" ? "🎬" : fileType === "audio" ? "🎵" : "📄",
      pid: genPID(),
      isMinimized: false,
      launchedAt: Date.now(),
    });
  }, [registerProcess]);

  // ── Selection Box handlers ──
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only on left click directly on the desktop background
    if (e.button !== 0) return;
    if (e.target !== e.currentTarget) return;

    isDraggingSelection.current = false;
    const rect = desktopRef.current?.getBoundingClientRect();
    if (!rect) return;

    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;

    setSelectionBox({ startX, startY, endX: startX, endY: startY, isVisible: false });

    const onMouseMove = (me: MouseEvent) => {
      const endX = me.clientX - rect.left;
      const endY = me.clientY - rect.top;
      const moved = Math.abs(endX - startX) > 4 || Math.abs(endY - startY) > 4;
      if (moved) isDraggingSelection.current = true;
      setSelectionBox({ startX, startY, endX, endY, isVisible: moved });
    };

    const onMouseUp = () => {
      setSelectionBox((prev) => ({ ...prev, isVisible: false }));
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      // Small delay so the click handler can check the flag
      setTimeout(() => { isDraggingSelection.current = false; }, 50);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  };

  const getInitialPosition = (type: string) => {
    if (typeof window === "undefined") return { x: 100, y: 100 };
    const offsets: Record<string, { x: number; y: number }> = {
      terminal:        { x: window.innerWidth / 2 - 350, y: window.innerHeight / 2 - 240 },
      files:           { x: window.innerWidth / 2 - 300, y: window.innerHeight / 2 - 210 },
      trash:           { x: window.innerWidth / 2 - 250, y: window.innerHeight / 2 - 175 },
      github:          { x: window.innerWidth / 2 - 340, y: window.innerHeight / 2 - 280 },
      portfolio:       { x: window.innerWidth / 2 - 450, y: window.innerHeight / 2 - 290 },
      fruitshop:       { x: window.innerWidth / 2 - 520, y: window.innerHeight / 2 - 330 },
      heartlike:       { x: window.innerWidth / 2 - 190, y: window.innerHeight / 2 - 230 },
      browser:         { x: Math.round(window.innerWidth * 0.09), y: Math.round(window.innerHeight * 0.09) },
      wallpaperpicker: { x: window.innerWidth / 2 - 280, y: window.innerHeight / 2 - 230 },
      sentinel:        { x: window.innerWidth / 2 - 460, y: window.innerHeight / 2 - 300 },
      aura:            { x: window.innerWidth / 2 - 380, y: window.innerHeight / 2 - 270 },
      cyberchef:       { x: window.innerWidth / 2 - 500, y: window.innerHeight / 2 - 310 },
      codestudio:      { x: window.innerWidth / 2 - 490, y: window.innerHeight / 2 - 305 },
      threatmodeler:   { x: window.innerWidth / 2 - 480, y: window.innerHeight / 2 - 300 },
      chess:           { x: window.innerWidth / 2 - 390, y: window.innerHeight / 2 - 265 },
      cykrypt:         { x: window.innerWidth / 2 - 490, y: window.innerHeight / 2 - 320 },
      taskmanager:     { x: window.innerWidth / 2 - 330, y: window.innerHeight / 2 - 260 },
      settings:        { x: window.innerWidth / 2 - 390, y: window.innerHeight / 2 - 280 },
      mediaviewer:     { x: window.innerWidth / 2 - 410, y: window.innerHeight / 2 - 280 },
      threatmap:       { x: window.innerWidth / 2 - 450, y: window.innerHeight / 2 - 280 },
      codepad:         { x: window.innerWidth / 2 - 410, y: window.innerHeight / 2 - 270 },
      securecomm:      { x: window.innerWidth / 2 - 500, y: window.innerHeight / 2 - 310 },
      dossier:         { x: window.innerWidth / 2 - 380, y: window.innerHeight / 2 - 280 },
    };
    return offsets[type] ?? { x: 120, y: 60 };
  };

  const openWindowList = windows.map((w) => ({
    id: w.id,
    label: w.id.startsWith("mediaviewer-")
      ? `Media: ${w.props?.fileName ?? "File"}`
      : (WINDOW_LABELS[w.id] ?? w.id),
    minimized: w.minimized,
  }));

  const getWin = (id: string) => windows.find((w) => w.id === id);
  const isWinVisible = (w?: WindowEntry) => Boolean(w && !w.minimized && (w.workspace ?? 1) === activeWorkspace);

  // Compute selection rect
  const selLeft   = Math.min(selectionBox.startX, selectionBox.endX);
  const selTop    = Math.min(selectionBox.startY, selectionBox.endY);
  const selWidth  = Math.abs(selectionBox.endX - selectionBox.startX);
  const selHeight = Math.abs(selectionBox.endY - selectionBox.startY);

  // ── Long-press (touch right-click) on the desktop background ──────────────
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    longPressFired.current = false;
    const touch = e.touches[0];
    longPressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      setContextMenu({ x: touch.clientX, y: touch.clientY });
    }, 500);
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
  };

  const handleTouchMove = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
  };

  return (
    <div className="w-full h-full flex flex-col overflow-hidden bg-black text-white">
      <main
        ref={desktopRef}
        className="flex-1 relative overflow-hidden select-none"
        style={{
          backgroundImage: `url(${currentWallpaper})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          transition: "background-image 0.4s ease",
          cursor: computedCursor,
        }}
        onClick={handleDesktopClick}
        onContextMenu={handleRightClick}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchMove={handleTouchMove}
      >

      {/* Desktop icons — absolutely isolated layer (z-0), never affected by windows */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 0,
          pointerEvents: "none",   // let clicks fall through to desktop bg
        }}
      >
        <div
          className={isRefreshing ? "cyber-glitch-refresh" : undefined}
          style={{
            transformOrigin: "center center",
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
          }}
        >
          <DesktopIcons
            onOpenWindow={handleOpenWindow}
            selectedIcon={selectedIcon}
            onSelectIcon={setSelectedIcon}
            dragConstraintsRef={desktopRef}
            onLongPress={(x, y) => setContextMenu({ x, y })}
            arrangeVersion={arrangeVersion}
          />
        </div>
      </div>

      {/* Selection box */}
      {selectionBox.isVisible && (
        <div
          style={{
            position: "absolute",
            left: selLeft,
            top: selTop,
            width: selWidth,
            height: selHeight,
            background: "rgba(54,123,240,0.15)",
            border: "1px solid rgba(54,123,240,0.7)",
            pointerEvents: "none",
            zIndex: 40,
            borderRadius: 2,
          }}
        />
      )}

      {/* App windows — separate layer above icons, never interferes with icon flex layout */}
      <div style={{ position: "absolute", inset: 0, zIndex: 10, pointerEvents: "none" }}>
      <Suspense fallback={<AppWindowFallback />}>
      <AnimatePresence>
        {getWin("redteam") && (
          <div key="win-redteam" style={{ display: getWin("redteam")!.minimized ? "none" : "contents" }}>
            <RedTeamApp
              key="redteam"
              onClose={() => handleCloseWindow("redteam")}
              onMinimize={() => handleMinimizeWindow("redteam")}
              isActive={activeWindow === "redteam"}
              onFocus={() => bringToFront("redteam")}
              initialX={getInitialPosition("redteam").x}
              initialY={getInitialPosition("redteam").y}
              zIndex={getWin("redteam")!.zIndex}
            />
          </div>
        )}

        {getWin("terminal") && (
          <div key="win-terminal" style={{ display: getWin("terminal")!.minimized ? "none" : "contents" }}>
            <Terminal
              key="terminal"
              onClose={() => handleCloseWindow("terminal")}
              onMinimize={() => handleMinimizeWindow("terminal")}
              isActive={activeWindow === "terminal"}
              onFocus={() => bringToFront("terminal")}
              initialX={getInitialPosition("terminal").x}
              initialY={getInitialPosition("terminal").y}
              zIndex={getWin("terminal")!.zIndex}
              onOpenWindow={handleOpenWindow}
            />
          </div>
        )}

        {getWin("files") && (
          <div key="win-files" style={{ display: getWin("files")!.minimized ? "none" : "contents" }}>
            <FileExplorer
              key="files"
              onClose={() => handleCloseWindow("files")}
              onMinimize={() => handleMinimizeWindow("files")}
              isActive={activeWindow === "files"}
              onFocus={() => bringToFront("files")}
              initialX={getInitialPosition("files").x}
              initialY={getInitialPosition("files").y}
              zIndex={getWin("files")!.zIndex}
              onOpenMediaViewer={handleOpenMediaViewer}
            />
          </div>
        )}

        {getWin("trash") && (
          <div key="win-trash" style={{ display: getWin("trash")!.minimized ? "none" : "contents" }}>
            <Trash
              key="trash"
              onClose={() => handleCloseWindow("trash")}
              onMinimize={() => handleMinimizeWindow("trash")}
              isActive={activeWindow === "trash"}
              onFocus={() => bringToFront("trash")}
              initialX={getInitialPosition("trash").x}
              initialY={getInitialPosition("trash").y}
              zIndex={getWin("trash")!.zIndex}
            />
          </div>
        )}

        {getWin("github") && (
          <div key="win-github" style={{ display: getWin("github")!.minimized ? "none" : "contents" }}>
            <GitHubApp
              key="github"
              onClose={() => handleCloseWindow("github")}
              onMinimize={() => handleMinimizeWindow("github")}
              isActive={activeWindow === "github"}
              onFocus={() => bringToFront("github")}
              initialX={getInitialPosition("github").x}
              initialY={getInitialPosition("github").y}
              zIndex={getWin("github")!.zIndex}
            />
          </div>
        )}

        {getWin("portfolio") && (
          <div key="win-portfolio" style={{ display: getWin("portfolio")!.minimized ? "none" : "contents" }}>
            <PortfolioApp
              key="portfolio"
              onClose={() => handleCloseWindow("portfolio")}
              onMinimize={() => handleMinimizeWindow("portfolio")}
              isActive={activeWindow === "portfolio"}
              onFocus={() => bringToFront("portfolio")}
              initialX={getInitialPosition("portfolio").x}
              initialY={getInitialPosition("portfolio").y}
              zIndex={getWin("portfolio")!.zIndex}
            />
          </div>
        )}

        {getWin("fruitshop") && (
          <div key="win-fruitshop" style={{ display: getWin("fruitshop")!.minimized ? "none" : "contents" }}>
            <FruitShopApp
              key="fruitshop"
              onClose={() => handleCloseWindow("fruitshop")}
              onMinimize={() => handleMinimizeWindow("fruitshop")}
              isActive={activeWindow === "fruitshop"}
              onFocus={() => bringToFront("fruitshop")}
              initialX={getInitialPosition("fruitshop").x}
              initialY={getInitialPosition("fruitshop").y}
              zIndex={getWin("fruitshop")!.zIndex}
            />
          </div>
        )}

        {getWin("heartlike") && (
          <div key="win-heartlike" style={{ display: getWin("heartlike")!.minimized ? "none" : "contents" }}>
            <HeartLikeApp
              key="heartlike"
              onClose={() => handleCloseWindow("heartlike")}
              onMinimize={() => handleMinimizeWindow("heartlike")}
              isActive={activeWindow === "heartlike"}
              onFocus={() => bringToFront("heartlike")}
              initialX={getInitialPosition("heartlike").x}
              initialY={getInitialPosition("heartlike").y}
              zIndex={getWin("heartlike")!.zIndex}
            />
          </div>
        )}

        {getWin("browser") && (
          <div key="win-browser" style={{ display: getWin("browser")!.minimized ? "none" : "contents" }}>
            <BrowserApp
              key="browser"
              onClose={() => handleCloseWindow("browser")}
              onMinimize={() => handleMinimizeWindow("browser")}
              isActive={activeWindow === "browser"}
              onFocus={() => bringToFront("browser")}
              initialX={getInitialPosition("browser").x}
              initialY={getInitialPosition("browser").y}
              zIndex={getWin("browser")!.zIndex}
            />
          </div>
        )}

        {getWin("wallpaperpicker") && (
          <div key="win-wallpaperpicker" style={{ display: getWin("wallpaperpicker")!.minimized ? "none" : "contents" }}>
            <WallpaperPicker
              key="wallpaperpicker"
              onClose={() => handleCloseWindow("wallpaperpicker")}
              isActive={activeWindow === "wallpaperpicker"}
              onFocus={() => bringToFront("wallpaperpicker")}
              initialX={getInitialPosition("wallpaperpicker").x}
              initialY={getInitialPosition("wallpaperpicker").y}
              zIndex={getWin("wallpaperpicker")!.zIndex}
            />
          </div>
        )}

        {getWin("aura") && (
          <div key="win-aura" style={{ display: getWin("aura")!.minimized ? "none" : "contents" }}>
            <AuraApp
              key="aura"
              onClose={() => handleCloseWindow("aura")}
              onMinimize={() => handleMinimizeWindow("aura")}
              isActive={activeWindow === "aura"}
              onFocus={() => bringToFront("aura")}
              initialX={getInitialPosition("aura").x}
              initialY={getInitialPosition("aura").y}
              zIndex={getWin("aura")!.zIndex}
              onOpenWindow={handleOpenWindow}
            />
          </div>
        )}

        {getWin("sentinel") && (
          <div key="win-sentinel" style={{ display: getWin("sentinel")!.minimized ? "none" : "contents" }}>
            <SentinelApp
              key="sentinel"
              onClose={() => handleCloseWindow("sentinel")}
              onMinimize={() => handleMinimizeWindow("sentinel")}
              isActive={activeWindow === "sentinel"}
              onFocus={() => bringToFront("sentinel")}
              initialX={getInitialPosition("sentinel").x}
              initialY={getInitialPosition("sentinel").y}
              zIndex={getWin("sentinel")!.zIndex}
            />
          </div>
        )}

        {getWin("cyberchef") && (
          <div key="win-cyberchef" style={{ display: getWin("cyberchef")!.minimized ? "none" : "contents" }}>
            <CyberChefApp
              key="cyberchef"
              onClose={() => handleCloseWindow("cyberchef")}
              onMinimize={() => handleMinimizeWindow("cyberchef")}
              isActive={activeWindow === "cyberchef"}
              onFocus={() => bringToFront("cyberchef")}
              initialX={getInitialPosition("cyberchef").x}
              initialY={getInitialPosition("cyberchef").y}
              zIndex={getWin("cyberchef")!.zIndex}
            />
          </div>
        )}

        {getWin("codestudio") && (
          <div key="win-codestudio" style={{ display: getWin("codestudio")!.minimized ? "none" : "contents" }}>
            <CodeStudioApp
              key="codestudio"
              onClose={() => handleCloseWindow("codestudio")}
              onMinimize={() => handleMinimizeWindow("codestudio")}
              isActive={activeWindow === "codestudio"}
              onFocus={() => bringToFront("codestudio")}
              initialX={getInitialPosition("codestudio").x}
              initialY={getInitialPosition("codestudio").y}
              zIndex={getWin("codestudio")!.zIndex}
            />
          </div>
        )}

        {getWin("threatmodeler") && (
          <div key="win-threatmodeler" style={{ display: getWin("threatmodeler")!.minimized ? "none" : "contents" }}>
            <ThreatModelerApp
              key="threatmodeler"
              onClose={() => handleCloseWindow("threatmodeler")}
              onMinimize={() => handleMinimizeWindow("threatmodeler")}
              isActive={activeWindow === "threatmodeler"}
              onFocus={() => bringToFront("threatmodeler")}
              initialX={getInitialPosition("threatmodeler").x}
              initialY={getInitialPosition("threatmodeler").y}
              zIndex={getWin("threatmodeler")!.zIndex}
            />
          </div>
        )}

        {getWin("chess") && (
          <div key="win-chess" style={{ display: getWin("chess")!.minimized ? "none" : "contents" }}>
            <ChessApp
              key="chess"
              onClose={() => handleCloseWindow("chess")}
              onMinimize={() => handleMinimizeWindow("chess")}
              isActive={activeWindow === "chess"}
              onFocus={() => bringToFront("chess")}
              initialX={getInitialPosition("chess").x}
              initialY={getInitialPosition("chess").y}
              zIndex={getWin("chess")!.zIndex}
            />
          </div>
        )}

        {getWin("cykrypt") && (
          <div key="win-cykrypt" style={{ display: getWin("cykrypt")!.minimized ? "none" : "contents" }}>
            <CykryptApp
              key="cykrypt"
              onClose={() => handleCloseWindow("cykrypt")}
              onMinimize={() => handleMinimizeWindow("cykrypt")}
              isActive={activeWindow === "cykrypt"}
              onFocus={() => bringToFront("cykrypt")}
              initialX={getInitialPosition("cykrypt").x}
              initialY={getInitialPosition("cykrypt").y}
              zIndex={getWin("cykrypt")!.zIndex}
            />
          </div>
        )}

        {getWin("taskmanager") && (
          <div key="win-taskmanager" style={{ display: getWin("taskmanager")!.minimized ? "none" : "contents" }}>
            <TaskManagerApp
              key="taskmanager"
              onClose={() => handleCloseWindow("taskmanager")}
              onMinimize={() => handleMinimizeWindow("taskmanager")}
              isActive={activeWindow === "taskmanager"}
              onFocus={() => bringToFront("taskmanager")}
              initialX={getInitialPosition("taskmanager").x}
              initialY={getInitialPosition("taskmanager").y}
              zIndex={getWin("taskmanager")!.zIndex}
            />
          </div>
        )}

        {getWin("settings") && (
          <div key="win-settings" style={{ display: getWin("settings")!.minimized ? "none" : "contents" }}>
            <SettingsApp
              key="settings"
              onClose={() => handleCloseWindow("settings")}
              onMinimize={() => handleMinimizeWindow("settings")}
              isActive={activeWindow === "settings"}
              onFocus={() => bringToFront("settings")}
              initialX={getInitialPosition("settings").x}
              initialY={getInitialPosition("settings").y}
              zIndex={getWin("settings")!.zIndex}
              onOpenTaskManager={() => handleOpenWindow("taskmanager")}
            />
          </div>
        )}

        {getWin("threatmap") && (
          <div key="win-threatmap" style={{ display: getWin("threatmap")!.minimized ? "none" : "contents" }}>
            <ThreatMapApp
              key="threatmap"
              onClose={() => handleCloseWindow("threatmap")}
              onMinimize={() => handleMinimizeWindow("threatmap")}
              isActive={activeWindow === "threatmap"}
              onFocus={() => bringToFront("threatmap")}
              initialX={getInitialPosition("threatmap").x}
              initialY={getInitialPosition("threatmap").y}
              zIndex={getWin("threatmap")!.zIndex}
            />
          </div>
        )}

        {getWin("codepad") && (
          <div key="win-codepad" style={{ display: getWin("codepad")!.minimized ? "none" : "contents" }}>
            <CodePadApp
              key="codepad"
              onClose={() => handleCloseWindow("codepad")}
              onMinimize={() => handleMinimizeWindow("codepad")}
              isActive={activeWindow === "codepad"}
              onFocus={() => bringToFront("codepad")}
              initialX={getInitialPosition("codepad").x}
              initialY={getInitialPosition("codepad").y}
              zIndex={getWin("codepad")!.zIndex}
            />
          </div>
        )}

        {getWin("securecomm") && (
          <div key="win-securecomm" style={{ display: getWin("securecomm")!.minimized ? "none" : "contents" }}>
            <SecureCommApp
              key="securecomm"
              onClose={() => handleCloseWindow("securecomm")}
              onMinimize={() => handleMinimizeWindow("securecomm")}
              isActive={activeWindow === "securecomm"}
              onFocus={() => bringToFront("securecomm")}
              initialX={getInitialPosition("securecomm").x}
              initialY={getInitialPosition("securecomm").y}
              zIndex={getWin("securecomm")!.zIndex}
            />
          </div>
        )}

        {getWin("dossier") && (
          <div key="win-dossier" style={{ display: getWin("dossier")!.minimized ? "none" : "contents" }}>
            <DossierApp
              key="dossier"
              onClose={() => handleCloseWindow("dossier")}
              onMinimize={() => handleMinimizeWindow("dossier")}
              isActive={activeWindow === "dossier"}
              onFocus={() => bringToFront("dossier")}
              initialX={getInitialPosition("dossier").x}
              initialY={getInitialPosition("dossier").y}
              zIndex={getWin("dossier")!.zIndex}
            />
          </div>
        )}

        {getWin("auraforge") && (
          <div key="win-auraforge" style={{ display: isWinVisible(getWin("auraforge")) ? "contents" : "none" }}>
            <AuraForgeApp
              key="auraforge"
              onClose={() => handleCloseWindow("auraforge")}
              onMinimize={() => handleMinimizeWindow("auraforge")}
              isActive={activeWindow === "auraforge"}
              onFocus={() => bringToFront("auraforge")}
              initialX={getInitialPosition("aura").x}
              initialY={getInitialPosition("aura").y}
              zIndex={getWin("auraforge")!.zIndex}
            />
          </div>
        )}

        {windows.filter(w => w.id.startsWith("forge:")).map((win) => (
          <div key={win.id} style={{ display: isWinVisible(win) ? "contents" : "none" }}>
            <AuraForgeApp
              key={win.id}
              onClose={() => handleCloseWindow(win.id)}
              onMinimize={() => handleMinimizeWindow(win.id)}
              isActive={activeWindow === win.id}
              onFocus={() => bringToFront(win.id)}
              initialX={getInitialPosition("aura").x}
              initialY={getInitialPosition("aura").y}
              zIndex={win.zIndex}
              forgeAppId={win.id.replace(/^forge:/, "")}
            />
          </div>
        ))}

        {windows.filter(w => w.id.startsWith("mediaviewer-")).map((win) => (
          <div key={win.id} style={{ display: isWinVisible(win) ? "contents" : "none" }}>
            <MediaViewerApp
              key={win.id}
              onClose={() => handleCloseWindow(win.id)}
              onMinimize={() => handleMinimizeWindow(win.id)}
              isActive={activeWindow === win.id}
              onFocus={() => bringToFront(win.id)}
              initialX={getInitialPosition("mediaviewer").x}
              initialY={getInitialPosition("mediaviewer").y}
              zIndex={win.zIndex}
              fileName={win.props?.fileName ?? ""}
              fileUrl={win.props?.fileUrl ?? ""}
              fileType={(win.props?.fileType ?? "unknown") as MediaType}
            />
          </div>
        ))}
      </AnimatePresence>
      </Suspense>
      </div>{/* end windows layer */}

      <AnimatePresence>
        {contextMenu && (
          <RightClickMenu
            x={contextMenu.x}
            y={contextMenu.y}
            onClose={() => setContextMenu(null)}
            onOpenWindow={handleOpenWindow}
            onOpenWallpaperPicker={() => handleOpenWindow("wallpaperpicker")}
            onRefresh={handleRefresh}
            onArrangeIcons={() => setArrangeVersion((v) => v + 1)}
          />
        )}
      </AnimatePresence>

      {/* First-time "Try Aura AI" compact notification */}
      <AnimatePresence>
        {showTryAuraTip && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            onClick={() => void handleEnableAuraMic()}
            style={{
              position: "fixed",
              bottom: showGamesTip ? 132 : 62,
              right: 16,
              zIndex: 410,
              cursor: "pointer",
              background: "rgba(8, 15, 28, 0.92)",
              backdropFilter: "blur(16px)",
              WebkitBackdropFilter: "blur(16px)",
              border: "1px solid rgba(0, 240, 255, 0.35)",
              borderRadius: 10,
              padding: "9px 13px",
              display: "flex",
              alignItems: "center",
              gap: 10,
              boxShadow: "0 8px 28px rgba(0,0,0,0.7)",
              minWidth: 215,
              maxWidth: 265,
            }}
          >
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: "rgba(0,240,255,0.16)",
                border: "1px solid rgba(0,240,255,0.45)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#00f0ff",
                fontSize: 12,
                flexShrink: 0,
              }}
            >
              🎙
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#00f0ff", letterSpacing: "0.02em" }}>
                Try Aura AI
              </div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.65)", marginTop: 1 }}>
                Tap to enable mic & say &quot;Hey Aura&quot;
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                try {
                  localStorage.setItem("monix_aura_mic_prompted", "1");
                } catch {}
                setShowTryAuraTip(false);
              }}
              style={{ background: "none", border: "none", color: "rgba(255,255,255,0.35)", cursor: "pointer", fontSize: 14, lineHeight: 1, padding: 2 }}
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Games tip notification — bottom-right, above taskbar */}
      <AnimatePresence>
        {showGamesTip && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            onClick={() => { handleOpenWindow("chess"); setShowGamesTip(false); }}
            style={{
              position: "fixed",
              bottom: 62,
              right: 16,
              zIndex: 400,
              cursor: "pointer",
              background: "rgba(10, 8, 0, 0.88)",
              backdropFilter: "blur(16px)",
              WebkitBackdropFilter: "blur(16px)",
              border: "1px solid rgba(255,215,0,0.25)",
              borderRadius: 10,
              padding: "10px 14px",
              display: "flex",
              alignItems: "center",
              gap: 10,
              boxShadow: "0 8px 32px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,215,0,0.08)",
              minWidth: 240,
              maxWidth: 280,
            }}
          >
            <span style={{ fontSize: 22, lineHeight: 1, flexShrink: 0 }}>🎮</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#ffe566", fontFamily: "monospace", letterSpacing: "0.04em" }}>
                Try Games in MONIX OS!
              </div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.45)", marginTop: 2, fontFamily: "monospace" }}>
                Play Grandmaster Chess — click to open
              </div>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); setShowGamesTip(false); }}
              style={{ background: "none", border: "none", color: "rgba(255,255,255,0.3)", cursor: "pointer", fontSize: 14, lineHeight: 1, padding: 2, flexShrink: 0 }}
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      </main>

      <footer className="h-12 shrink-0 z-[9999]">
        <TopPanel
          openWindows={openWindowList}
          onOpenWindow={handleOpenWindow}
          onTaskbarClick={handleTaskbarClick}
          activeWindowId={activeWindow}
        />
      </footer>
    </div>
  );
}
