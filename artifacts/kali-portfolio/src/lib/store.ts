import { create } from "zustand";
import { type VFSNode, scanStorage, saveUserVFSNodes, getUserVFSNodes } from "./vfsUtils";
import { createAuraService, type AuraServiceHandle, type AuraMessage } from "./AuraService";
import type { ForgeAppSpec, PinnedWorkflow, RecentFileEntry } from "./osMemoryService";

export type { AuraMessage };

export const WALLPAPERS: string[] = [
  "/wallpaper_1.webp",
  "/wallpaper_2.webp",
  "/wallpaper_3.webp",
  "/wallpaper_4.webp",
  "/wallpaper_5.webp",
  "/wallpaper_6.webp",
  "/wallpaper_7.webp",
];

export const DEFAULT_WALLPAPER: string = WALLPAPERS[3];

export type TaskbarPosition = "top" | "bottom" | "left" | "right";

// ─── Process registry ─────────────────────────────────────────────────────────
export interface OSProcess {
  id: string;
  name: string;
  icon: string;
  pid: string;
  workspace?: number;
  isMinimized: boolean;
  isMaximized: boolean;
  launchedAt: number;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

let _killCallbackRef: ((id: string) => void) | null = null;

// ─── AURA singleton (lives outside Zustand so it survives re-renders) ────────
let _auraService: AuraServiceHandle | null = null;
let _openWindowFn: ((id: string) => void) | null = null;

interface OSState {
  isLocked: boolean;
  taskbarPosition: TaskbarPosition;
  currentWallpaper: string;
  wallpaperIndex: number;
  wallpapers: string[];
  defaultWallpaper: string;
  osVolume: number;
  brightness: number;
  warmth: number;
  cursorStyle: string;
  cursorColor: string;
  themeAccent: string;

  localFileSystem: VFSNode[];
  preloadLocalFS: () => void;
  addVFSNode: (node: VFSNode) => void;
  removeVFSNode: (id: string) => void;
  renameVFSNode: (id: string, newName: string) => void;
  setLocalFileSystem: (nodes: VFSNode[]) => void;

  // Window focus & workspace tracking
  activeWorkspace: number;
  setActiveWorkspace: (ws: number) => void;
  forgeApps: ForgeAppSpec[];
  setForgeApps: (apps: ForgeAppSpec[]) => void;
  addForgeApp: (app: ForgeAppSpec) => void;
  removeForgeApp: (id: string) => void;
  pinnedWorkflows: PinnedWorkflow[];
  setPinnedWorkflows: (wfs: PinnedWorkflow[]) => void;
  addPinnedWorkflow: (wf: PinnedWorkflow) => void;
  recentFiles: RecentFileEntry[];
  recordRecentFile: (file: RecentFileEntry) => void;
  focusedWindowId: string;
  highestZIndex: number;

  // Process management
  activeProcesses: OSProcess[];
  registerProcess: (proc: Pick<OSProcess, "id" | "name" | "icon" | "pid" | "isMinimized" | "launchedAt"> & Partial<Pick<OSProcess, "workspace" | "isMaximized" | "zIndex" | "x" | "y" | "width" | "height">>) => void;
  unregisterProcess: (id: string) => void;
  updateProcessMinimized: (id: string, minimized: boolean) => void;
  focusWindow: (id: string) => void;
  updateWindowBounds: (id: string, bounds: Partial<Pick<OSProcess, "x" | "y" | "width" | "height">>) => void;
  toggleMinimize: (id: string) => void;
  toggleMaximize: (id: string) => void;
  setKillCallback: (cb: (id: string) => void) => void;
  killProcess: (id: string) => void;

  setLocked: (locked: boolean) => void;
  setTaskbarPosition: (pos: TaskbarPosition) => void;
  setWallpaper: (path: string) => void;
  cycleWallpaper: () => void;
  resetWallpaper: () => void;
  setDefaultWallpaper: (path: string) => void;
  setOsVolume: (vol: number) => void;
  setBrightness: (val: number) => void;
  setWarmth: (val: number) => void;
  setCursorStyle: (style: string) => void;
  setCursorColor: (color: string) => void;
  setThemeAccent: (color: string) => void;

  // AURA global state
  auraMuted: boolean;
  auraArmed: boolean;
  auraWakeActive: boolean;
  auraHearingSound: boolean;
  auraVoicePreference: 'female' | 'male';
  auraMessages: AuraMessage[];
  setAuraMuted: (muted: boolean) => void;
  setAuraArmed: (armed: boolean) => void;
  setAuraWakeActive: (active: boolean) => void;
  setAuraHearingSound: (v: boolean) => void;
  setAuraVoicePreference: (v: 'female' | 'male') => void;
  addAuraMessage: (msg: AuraMessage) => void;
  clearAuraMessages: () => void;
  setOpenWindowCallback: (fn: (id: string) => void) => void;
  startAuraListening: () => void;
  stopAuraListening: () => void;
  toggleAuraMute: () => void;
  manualWakeAura: () => void;
}

export const useOSStore = create<OSState>((set, get) => ({
  isLocked: false,
  taskbarPosition: "bottom",
  currentWallpaper: DEFAULT_WALLPAPER,
  wallpaperIndex: 3,
  wallpapers: WALLPAPERS,
  defaultWallpaper: DEFAULT_WALLPAPER,
  osVolume: 75,
  brightness: 100,
  warmth: 0,
  cursorStyle: "default",
  cursorColor: "#ffffff",
  themeAccent: "#00f0ff",

  localFileSystem: [],
  preloadLocalFS: () => set({ localFileSystem: scanStorage() }),

  addVFSNode: (node: VFSNode) =>
    set((state) => {
      const updated = [...state.localFileSystem.filter((n) => n.id !== node.id), node];
      const userNodes = getUserVFSNodes().filter((n) => n.id !== node.id);
      saveUserVFSNodes([...userNodes, { ...node, isUserCreated: true }]);
      return { localFileSystem: updated };
    }),

  removeVFSNode: (id: string) =>
    set((state) => {
      // Remove node and all descendants
      const toRemove = new Set<string>([id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const n of state.localFileSystem) {
          if (toRemove.has(n.parentId) && !toRemove.has(n.id)) {
            toRemove.add(n.id);
            changed = true;
          }
        }
      }
      const updated = state.localFileSystem.filter((n) => !toRemove.has(n.id));
      const userNodes = getUserVFSNodes().filter((n) => !toRemove.has(n.id));
      saveUserVFSNodes(userNodes);
      return { localFileSystem: updated };
    }),

  renameVFSNode: (id: string, newName: string) =>
    set((state) => {
      const updated = state.localFileSystem.map((n) =>
        n.id === id ? { ...n, name: newName } : n
      );
      const userNodes = getUserVFSNodes().map((n) =>
        n.id === id ? { ...n, name: newName } : n
      );
      saveUserVFSNodes(userNodes);
      return { localFileSystem: updated };
    }),

  setLocalFileSystem: (nodes: VFSNode[]) => set({ localFileSystem: nodes }),

  activeWorkspace: 1,
  setActiveWorkspace: (ws: number) =>
    set({ activeWorkspace: Math.min(4, Math.max(1, Math.round(ws))) }),
  forgeApps: [],
  setForgeApps: (apps: ForgeAppSpec[]) => set({ forgeApps: apps }),
  addForgeApp: (app: ForgeAppSpec) =>
    set((state) => ({
      forgeApps: [app, ...state.forgeApps.filter((a) => a.id !== app.id)],
    })),
  removeForgeApp: (id: string) =>
    set((state) => ({
      forgeApps: state.forgeApps.filter((a) => a.id !== id),
    })),
  pinnedWorkflows: [],
  setPinnedWorkflows: (wfs: PinnedWorkflow[]) => set({ pinnedWorkflows: wfs }),
  addPinnedWorkflow: (wf: PinnedWorkflow) =>
    set((state) => ({
      pinnedWorkflows: [wf, ...state.pinnedWorkflows.filter((w) => w.id !== wf.id)].slice(0, 12),
    })),
  recentFiles: [],
  recordRecentFile: (file: RecentFileEntry) =>
    set((state) => ({
      recentFiles: [file, ...state.recentFiles.filter((f) => f.id !== file.id)].slice(0, 10),
    })),
  focusedWindowId: "",
  highestZIndex: 20,

  activeProcesses: [],

  registerProcess: (proc) =>
    set((state) => {
      if (state.activeProcesses.some((p) => p.id === proc.id)) return {};
      const zIndex = state.highestZIndex + 1;
      return {
        highestZIndex: zIndex,
        focusedWindowId: proc.id,
        activeProcesses: [
          ...state.activeProcesses,
          {
            isMaximized: false,
            zIndex,
            x: 100,
            y: 60,
            width: 700,
            height: 450,
            ...proc,
          },
        ],
      };
    }),

  unregisterProcess: (id) =>
    set((state) => ({
      activeProcesses: state.activeProcesses.filter((p) => p.id !== id),
      focusedWindowId: state.focusedWindowId === id ? "" : state.focusedWindowId,
    })),

  updateProcessMinimized: (id, minimized) =>
    set((state) => ({
      activeProcesses: state.activeProcesses.map((p) =>
        p.id === id ? { ...p, isMinimized: minimized } : p
      ),
    })),

  focusWindow: (id) =>
    set((state) => {
      const zIndex = state.highestZIndex + 1;
      return {
        highestZIndex: zIndex,
        focusedWindowId: id,
        activeProcesses: state.activeProcesses.map((p) =>
          p.id === id ? { ...p, zIndex, isMinimized: false } : p
        ),
      };
    }),

  updateWindowBounds: (id, bounds) =>
    set((state) => ({
      activeProcesses: state.activeProcesses.map((p) =>
        p.id === id ? { ...p, ...bounds } : p
      ),
    })),

  toggleMinimize: (id) =>
    set((state) => ({
      activeProcesses: state.activeProcesses.map((p) =>
        p.id === id ? { ...p, isMinimized: !p.isMinimized } : p
      ),
    })),

  toggleMaximize: (id) =>
    set((state) => ({
      activeProcesses: state.activeProcesses.map((p) =>
        p.id === id ? { ...p, isMaximized: !p.isMaximized } : p
      ),
    })),

  setKillCallback: (cb) => { _killCallbackRef = cb; },
  killProcess:     (id) => { _killCallbackRef?.(id); },

  setLocked:          (locked) => set({ isLocked: locked }),
  setTaskbarPosition: (pos)    => set({ taskbarPosition: pos }),

  setWallpaper: (path) =>
    set((state) => ({
      currentWallpaper: path,
      wallpaperIndex: state.wallpapers.indexOf(path),
    })),

  cycleWallpaper: () =>
    set((state) => {
      const nextIndex = (state.wallpaperIndex + 1) % state.wallpapers.length;
      return { wallpaperIndex: nextIndex, currentWallpaper: state.wallpapers[nextIndex] };
    }),

  resetWallpaper: () =>
    set((state) => ({
      currentWallpaper: state.defaultWallpaper,
      wallpaperIndex: state.wallpapers.indexOf(state.defaultWallpaper),
    })),

  setDefaultWallpaper: (path) => set({ defaultWallpaper: path, currentWallpaper: path }),

  setOsVolume:   (vol)   => set({ osVolume: Math.max(0, Math.min(100, vol)) }),
  setBrightness: (val)   => set({ brightness: Math.max(0, Math.min(150, val)) }),
  setWarmth:     (val)   => set({ warmth: Math.max(0, Math.min(50, val)) }),
  setCursorStyle:(style) => set({ cursorStyle: style }),
  setCursorColor:(color) => set({ cursorColor: color }),
  setThemeAccent:(color) => set({ themeAccent: color }),

  // ── AURA state ─────────────────────────────────────────────────────────────
  auraMuted:           false,
  auraArmed:           false,
  auraWakeActive:      false,
  auraHearingSound:    false,
  auraVoicePreference: 'female' as 'female' | 'male',
  auraMessages:        [],

  setAuraMuted:           (muted)  => set({ auraMuted: muted }),
  setAuraArmed:           (armed)  => set({ auraArmed: armed }),
  setAuraWakeActive:      (active) => set({ auraWakeActive: active }),
  setAuraHearingSound:    (v)      => set({ auraHearingSound: v }),
  setAuraVoicePreference: (v)      => set({ auraVoicePreference: v }),
  addAuraMessage:         (msg)    => set((s) => ({ auraMessages: [...s.auraMessages, msg] })),
  clearAuraMessages:      ()       => set({ auraMessages: [] }),

  setOpenWindowCallback: (fn) => { _openWindowFn = fn; },

  startAuraListening: () => {
    if (_auraService) return;
    _auraService = createAuraService({
      isArmed:            () => get().auraArmed,
      isWakeActive:       () => get().auraWakeActive,
      isMuted:            () => get().auraMuted,
      getVoicePreference: () => get().auraVoicePreference,
      setArmed:           (v) => set({ auraArmed: v }),
      setWakeActive:      (v) => set({ auraWakeActive: v }),
      setHearingSound:    (v) => set({ auraHearingSound: v }),
      setVoicePreference: (v) => set({ auraVoicePreference: v }),
      addMessage:         (msg) => set((s) => ({ auraMessages: [...s.auraMessages, msg] })),
      clearMessages:      () => set({ auraMessages: [] }),
      openWindow:         (id) => _openWindowFn?.(id),
      closeWindow:        (id) => get().killProcess(id),
      isAppActive:        (id) => get().activeProcesses.some((p) => p.id === id),
      getFocusedWindowId: () => get().focusedWindowId,
    });
    _auraService.start();
  },

  stopAuraListening: () => {
    _auraService?.stop();
    _auraService = null;
    set({ auraArmed: false, auraWakeActive: false, auraHearingSound: false });
  },

  toggleAuraMute: () => {
    const muted = !get().auraMuted;
    set({ auraMuted: muted });
    if (muted) {
      _auraService?.stop();
      _auraService = null;
      set({ auraArmed: false, auraWakeActive: false, auraHearingSound: false });
    } else {
      get().startAuraListening();
    }
  },

  manualWakeAura: () => {
    // If not yet armed, start the listener first then wake
    if (!_auraService) {
      get().startAuraListening();
      // Give recognition a moment to init before waking
      setTimeout(() => _auraService?.manualWake(), 600);
    } else {
      _auraService.manualWake();
    }
  },
}));
