import { type User, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";
import { getFirebaseClient } from "./client";
import type { AppPermissionRecord, AppPermissions, MonixNotification, OwnedDocument, WorkspaceMetadata } from "../types";

type NewOwned<T extends OwnedDocument> = Omit<T, "ownerId" | "createdAt" | "updatedAt">;
type Patch<T> = Partial<Omit<T, "ownerId" | "createdAt" | "updatedAt">>;
const requireUid = (uid: string) => { if (!uid) throw new Error("An authenticated user UID is required."); return uid; };
const userCollection = (db: Firestore, uid: string, name: string) => collection(db, "users", uid, name);
const createOwned = <T extends OwnedDocument>(uid: string, value: NewOwned<T>) => ({ ...value, ownerId: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const updateOwned = <T extends OwnedDocument>(value: Patch<T>) => ({ ...value, updatedAt: serverTimestamp() });

export interface AuthService {
  currentUser(): User | null;
  subscribe(listener: (user: User | null) => void): () => void;
  signInWithEmail(email: string, password: string): Promise<User>;
  signOut(): Promise<void>;
}
export interface WorkspaceService {
  get(uid: string, id: string): Promise<WorkspaceMetadata | null>;
  list(uid: string): Promise<WorkspaceMetadata[]>;
  save(uid: string, value: NewOwned<WorkspaceMetadata>): Promise<void>;
  update(uid: string, id: string, value: Patch<WorkspaceMetadata>): Promise<void>;
  remove(uid: string, id: string): Promise<void>;
}
export interface NotificationService {
  list(uid: string): Promise<MonixNotification[]>;
  save(uid: string, value: NewOwned<MonixNotification>): Promise<void>;
  markRead(uid: string, id: string): Promise<void>;
}
export interface PermissionService { get(uid: string, appId: string): Promise<AppPermissions>; save(uid: string, appId: string, permissions: AppPermissions): Promise<void>; }
export interface MonixServices { auth: AuthService; workspaces: WorkspaceService; notifications: NotificationService; permissions: PermissionService; }

/** The only Firebase boundary UI code should use. Additional typed collections can follow this pattern. */
export function createMonixServices(db = getFirebaseClient().db): MonixServices {
  const { auth } = getFirebaseClient();
  return {
    auth: {
      currentUser: () => auth.currentUser,
      subscribe: (listener) => onAuthStateChanged(auth, listener),
      signInWithEmail: async (email, password) => (await signInWithEmailAndPassword(auth, email, password)).user,
      signOut: () => signOut(auth),
    },
    workspaces: {
      async get(uid, id) { const snapshot = await getDoc(doc(userCollection(db, requireUid(uid), "workspaces"), id)); return snapshot.exists() ? snapshot.data() as WorkspaceMetadata : null; },
      async list(uid) { return (await getDocs(userCollection(db, requireUid(uid), "workspaces"))).docs.map((entry) => entry.data() as WorkspaceMetadata); },
      async save(uid, value) { const safeUid = requireUid(uid); await setDoc(doc(userCollection(db, safeUid, "workspaces"), value.id), createOwned<WorkspaceMetadata>(safeUid, value)); },
      update: (uid, id, value) => setDoc(doc(userCollection(db, requireUid(uid), "workspaces"), id), updateOwned<WorkspaceMetadata>(value), { merge: true }),
      remove: (uid, id) => deleteDoc(doc(userCollection(db, requireUid(uid), "workspaces"), id)),
    },
    notifications: {
      async list(uid) { return (await getDocs(userCollection(db, requireUid(uid), "notifications"))).docs.map((entry) => entry.data() as MonixNotification); },
      async save(uid, value) { const safeUid = requireUid(uid); await setDoc(doc(userCollection(db, safeUid, "notifications"), value.id), createOwned<MonixNotification>(safeUid, value)); },
      markRead: (uid, id) => setDoc(doc(userCollection(db, requireUid(uid), "notifications"), id), { readAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true }),
    },
    permissions: {
      async get(uid, appId) { const snapshot = await getDoc(doc(userCollection(db, requireUid(uid), "appPermissions"), appId)); return snapshot.exists() ? (snapshot.data() as AppPermissionRecord).permissions : {}; },
      async save(uid, appId, permissions) { const safeUid = requireUid(uid); const value: NewOwned<AppPermissionRecord> = { appId, permissions }; await setDoc(doc(userCollection(db, safeUid, "appPermissions"), appId), createOwned<AppPermissionRecord>(safeUid, value)); },
    },
  };
}
