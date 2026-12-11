import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { readFirebaseClientConfig, shouldUseFirebaseEmulators } from "./config";

export interface FirebaseClient { app: FirebaseApp; auth: Auth; db: Firestore; }
let emulatorsConnected = false;

/** Lazy initialization means adoption does not alter existing UI boot behavior. */
export function getFirebaseClient(): FirebaseClient {
  const app = getApps().length ? getApp() : initializeApp(readFirebaseClientConfig());
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (shouldUseFirebaseEmulators() && !emulatorsConnected) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    emulatorsConnected = true;
  }
  return { app, auth, db };
}
