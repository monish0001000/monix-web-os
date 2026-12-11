import type { FirebaseOptions } from "firebase/app";

export interface FirebaseClientConfig extends FirebaseOptions { projectId: string; }
const required = ["VITE_FIREBASE_API_KEY", "VITE_FIREBASE_AUTH_DOMAIN", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_APP_ID"] as const;

/** Reads only Vite public client configuration; never service-account credentials. */
export function readFirebaseClientConfig(env: ImportMetaEnv = import.meta.env): FirebaseClientConfig {
  const missing = required.filter((key) => !env[key]);
  if (missing.length) throw new Error(`Firebase is not configured. Missing: ${missing.join(", ")}`);
  return { apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID, messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID };
}
export const shouldUseFirebaseEmulators = (env: ImportMetaEnv = import.meta.env) => env.VITE_USE_FIREBASE_EMULATORS === "true";
