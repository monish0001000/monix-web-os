import { doc, getDoc, setDoc } from "firebase/firestore";
import { getChessFirebase } from "./chess/firebase";

export interface ForgeAppSpec {
  id: string;
  title: string;
  prompt: string;
  html: string;
  pinnedToDesktop: boolean;
  createdAt: number;
}

export interface PinnedWorkflow {
  id: string;
  name: string;
  prompt: string;
  createdAt: number;
}

export interface RecentFileEntry {
  id: string;
  name: string;
  path: string;
  openedAt: number;
}

export interface OSMemorySnapshot {
  activeWorkspace: number;
  workspaceWindows: Record<string, string[]>;
  recentFiles: RecentFileEntry[];
  pinnedWorkflows: PinnedWorkflow[];
  aiContext: string[];
  forgeApps: ForgeAppSpec[];
  updatedAt: number;
}

const LOCAL_MEMORY_KEY = "monix_os_unified_memory_v1";

export function getDefaultOSMemory(): OSMemorySnapshot {
  return {
    activeWorkspace: 1,
    workspaceWindows: { "1": [], "2": [], "3": [], "4": [] },
    recentFiles: [],
    pinnedWorkflows: [],
    aiContext: [],
    forgeApps: [],
    updatedAt: Date.now(),
  };
}

export function loadLocalOSMemory(uid?: string | null): OSMemorySnapshot {
  if (typeof localStorage === "undefined") return getDefaultOSMemory();
  try {
    const key = uid ? `${LOCAL_MEMORY_KEY}_${uid}` : LOCAL_MEMORY_KEY;
    const raw = localStorage.getItem(key);
    if (!raw) return getDefaultOSMemory();
    const parsed = JSON.parse(raw) as Partial<OSMemorySnapshot>;
    return {
      ...getDefaultOSMemory(),
      ...parsed,
      workspaceWindows: {
        "1": [],
        "2": [],
        "3": [],
        "4": [],
        ...(parsed.workspaceWindows || {}),
      },
      recentFiles: Array.isArray(parsed.recentFiles) ? parsed.recentFiles : [],
      pinnedWorkflows: Array.isArray(parsed.pinnedWorkflows) ? parsed.pinnedWorkflows : [],
      aiContext: Array.isArray(parsed.aiContext) ? parsed.aiContext : [],
      forgeApps: Array.isArray(parsed.forgeApps) ? parsed.forgeApps : [],
    };
  } catch {
    return getDefaultOSMemory();
  }
}

export function saveLocalOSMemory(snapshot: OSMemorySnapshot, uid?: string | null): void {
  if (typeof localStorage === "undefined") return;
  try {
    const key = uid ? `${LOCAL_MEMORY_KEY}_${uid}` : LOCAL_MEMORY_KEY;
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {}
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;

export async function loadUnifiedOSMemory(uid?: string | null): Promise<OSMemorySnapshot> {
  const local = loadLocalOSMemory(uid);
  if (!uid) return local;

  const { db, auth, isConfigured } = getChessFirebase();
  if (!db || !isConfigured || !auth?.currentUser || auth.currentUser.uid !== uid) {
    return local;
  }

  try {
    const snap = await getDoc(doc(db, "os_memory", uid));
    if (!snap.exists()) return local;
    const remote = snap.data() as Partial<OSMemorySnapshot>;
    const merged: OSMemorySnapshot =
      (remote.updatedAt ?? 0) >= local.updatedAt
        ? { ...getDefaultOSMemory(), ...remote }
        : local;
    saveLocalOSMemory(merged, uid);
    return merged;
  } catch {
    return local;
  }
}

export function scheduleSaveUnifiedOSMemory(
  snapshot: OSMemorySnapshot,
  uid?: string | null
): void {
  const stamped: OSMemorySnapshot = { ...snapshot, updatedAt: Date.now() };
  saveLocalOSMemory(stamped, uid);

  if (!uid) return;
  const { db, auth, isConfigured } = getChessFirebase();
  if (!db || !isConfigured || !auth?.currentUser || auth.currentUser.uid !== uid) {
    return;
  }

  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    void setDoc(doc(db, "os_memory", uid), stamped, { merge: true }).catch((err) => {
      console.warn("[OSMemory] Remote sync warning:", err?.message || err);
    });
  }, 600);
}
