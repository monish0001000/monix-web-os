import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  connectAuthEmulator,
  browserLocalPersistence,
  setPersistence,
  type Auth,
  type User,
} from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, type Firestore } from "firebase/firestore";
import { getDatabase, connectDatabaseEmulator, type Database } from "firebase/database";

export interface ChessFirebaseClient {
  app: FirebaseApp | null;
  auth: Auth | null;
  db: Firestore | null;
  rtdb: Database | null;
  isConfigured: boolean;
}

export interface FirebaseConfigDiagnostics {
  isConfigured: boolean;
  missingKeys: string[];
  projectId: string;
  authDomain: string;
  currentHost: string | null;
  useEmulators: boolean;
}

let cachedClient: ChessFirebaseClient | null = null;
let emulatorsConnected = false;
let persistencePromise: Promise<void> | null = null;

function readFirebaseEnv(): Record<string, string | undefined> {
  return typeof import.meta !== "undefined" && import.meta.env
    ? (import.meta.env as Record<string, string | undefined>)
    : {};
}

export function getFirebaseConfigDiagnostics(): FirebaseConfigDiagnostics {
  const env = readFirebaseEnv();
  const missingKeys: string[] = [];
  if (!env.VITE_FIREBASE_API_KEY) missingKeys.push("VITE_FIREBASE_API_KEY");
  if (!env.VITE_FIREBASE_APP_ID) missingKeys.push("VITE_FIREBASE_APP_ID");

  const projectId = env.VITE_FIREBASE_PROJECT_ID || "monix-portfolio";
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
  const currentHost = typeof window !== "undefined" ? window.location.hostname : null;

  return {
    isConfigured: missingKeys.length === 0,
    missingKeys,
    projectId,
    authDomain,
    currentHost,
    useEmulators: env.VITE_USE_FIREBASE_EMULATORS === "true",
  };
}

export async function waitForAuthPersistence(): Promise<void> {
  if (persistencePromise) {
    await persistencePromise;
  }
}

export function getChessFirebase(): ChessFirebaseClient {
  if (cachedClient) return cachedClient;

  const env = readFirebaseEnv();

  const apiKey = env.VITE_FIREBASE_API_KEY;
  const projectId = env.VITE_FIREBASE_PROJECT_ID || "monix-portfolio";
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
  const appId = env.VITE_FIREBASE_APP_ID;

  if (!apiKey || !appId) {
    // Graceful offline/local mode when API keys are not yet configured in client .env
    cachedClient = {
      app: null,
      auth: null,
      db: null,
      rtdb: null,
      isConfigured: false,
    };
    return cachedClient;
  }

  try {
    const databaseURL = env.VITE_FIREBASE_DATABASE_URL?.trim();
    const app = getApps().length > 0
      ? getApp()
      : initializeApp({
          apiKey,
          authDomain,
          projectId,
          appId,
          ...(databaseURL ? { databaseURL } : {}),
          storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
          messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
        });

    const auth = getAuth(app);
    const databaseId = env.VITE_FIREBASE_DATABASE_ID?.trim();
    const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
    const rtdb = databaseURL ? getDatabase(app) : null;

    // Ensure session persistence survives tab reload, window closure, and return visits
    persistencePromise = setPersistence(auth, browserLocalPersistence).catch((err) => {
      console.warn("[ChessFirebase] Failed to set browser local persistence:", err);
    });

    // Connect to local Firebase Emulators if requested
    if (env.VITE_USE_FIREBASE_EMULATORS === "true" && !emulatorsConnected) {
      try {
        connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
        connectFirestoreEmulator(db, "127.0.0.1", 8080);
        if (rtdb) connectDatabaseEmulator(rtdb, "127.0.0.1", 9000);
        emulatorsConnected = true;
        console.info("[ChessFirebase] Connected to Firebase Auth, Firestore, and RTDB Emulators.");
      } catch (emuErr) {
        console.warn("[ChessFirebase] Emulator connection warning:", emuErr);
      }
    }

    cachedClient = {
      app,
      auth,
      db,
      rtdb,
      isConfigured: true,
    };
  } catch (err) {
    console.warn("[ChessFirebase] Failed to initialize Firebase client:", err);
    cachedClient = {
      app: null,
      auth: null,
      db: null,
      rtdb: null,
      isConfigured: false,
    };
  }

  return cachedClient;
}

/**
 * Initiates Google Sign-In popup with Firebase Auth, falling back to redirect
 * when popups are blocked or unsupported by the environment.
 */
export async function signInWithGoogle(): Promise<User | null> {
  const { auth, isConfigured } = getChessFirebase();
  if (!auth || !isConfigured) {
    console.info("[ChessAuth] Firebase not configured with live credentials. Using local verified profile.");
    return null;
  }

  await waitForAuthPersistence();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (err: unknown) {
    const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "";
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

/**
 * Checks for a completed Google Sign-In redirect result on page load.
 */
export async function consumeGoogleRedirectResult(): Promise<User | null> {
  const { auth, isConfigured } = getChessFirebase();
  if (!auth || !isConfigured) return null;
  await waitForAuthPersistence();
  try {
    const res = await getRedirectResult(auth);
    return res?.user ?? null;
  } catch (err) {
    console.warn("[ChessAuth] Redirect result check warning:", err);
    return null;
  }
}

/**
 * Signs out current user from Firebase Auth.
 */
export async function signOutChessUser(): Promise<void> {
  const { auth } = getChessFirebase();
  if (auth) {
    await signOut(auth);
  }
}

/**
 * Listens for Firebase Auth state changes.
 */
export function subscribeToChessAuth(callback: (user: User | null) => void): () => void {
  const { auth } = getChessFirebase();
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

let cachedServerOffsetMs = 0;
let lastOffsetSyncAt = 0;

/**
 * Returns local epoch time adjusted by the measured server time offset
 * to eliminate OS clock skew between two competing browser clients.
 */
export function getServerNowMs(): number {
  return Date.now() + cachedServerOffsetMs;
}

/**
 * Synchronizes server clock offset against same-origin HTTP Date header (zero Firestore reads)
 * or RTDB `.info/serverTimeOffset` when available.
 */
export async function syncServerTimeOffset(): Promise<number> {
  if (typeof window === "undefined") return 0;
  if (Date.now() - lastOffsetSyncAt < 60_000) return cachedServerOffsetMs;
  lastOffsetSyncAt = Date.now();
  try {
    const t0 = Date.now();
    const res = await fetch(window.location.origin + "/manifest.json", {
      method: "HEAD",
      cache: "no-store",
    }).catch(() => fetch(window.location.origin, { method: "HEAD", cache: "no-store" }));
    const t1 = Date.now();
    const dateHdr = res.headers.get("date");
    if (dateHdr) {
      const serverMs = Date.parse(dateHdr);
      if (Number.isFinite(serverMs)) {
        const midpointLocal = Math.round((t0 + t1) / 2);
        const offset = serverMs - midpointLocal;
        // Ignore jitter < 1200ms since HTTP Date header has 1-second resolution
        cachedServerOffsetMs = Math.abs(offset) > 1200 ? offset : 0;
      }
    }
  } catch {
    // Non-critical; keep existing offset
  }
  return cachedServerOffsetMs;
}
