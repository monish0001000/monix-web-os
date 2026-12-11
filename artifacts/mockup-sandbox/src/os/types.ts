import type { Timestamp } from "firebase/firestore";

export type MonixTimestamp = Timestamp | Date;

export interface OwnedDocument {
  ownerId: string;
  createdAt: MonixTimestamp;
  updatedAt: MonixTimestamp;
}

export interface UserProfile extends OwnedDocument {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  lastSeenAt: MonixTimestamp | null;
}

export interface WorkspaceMetadata extends OwnedDocument {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  archivedAt: MonixTimestamp | null;
}

export interface UserSettings extends OwnedDocument {
  theme: "system" | "light" | "dark";
  locale: string;
  reducedMotion: boolean;
  notificationPreferences: Record<string, boolean>;
}

export interface DesktopSession extends OwnedDocument {
  id: string;
  workspaceId: string;
  deviceId: string;
  activeWindowId: string | null;
  lastActiveAt: MonixTimestamp;
}

export type WindowState = "normal" | "minimized" | "maximized" | "closed";
export interface DesktopWindow extends OwnedDocument {
  id: string;
  sessionId: string;
  appId: string;
  title: string;
  state: WindowState;
  bounds: { x: number; y: number; width: number; height: number };
  zIndex: number;
}

export interface AppState extends OwnedDocument {
  appId: string;
  workspaceId: string;
  version: number;
  value: Record<string, unknown>;
}

export interface FileMetadata extends OwnedDocument {
  id: string;
  workspaceId: string;
  parentId: string | null;
  name: string;
  mimeType: string;
  sizeBytes: number;
  binaryLocator: string | null;
  deletedAt: MonixTimestamp | null;
}

export type NotificationLevel = "info" | "success" | "warning" | "error";
export interface MonixNotification extends OwnedDocument {
  id: string;
  title: string;
  body: string;
  level: NotificationLevel;
  readAt: MonixTimestamp | null;
  action: { label: string; href: string } | null;
}

export interface CollaborationRoom extends OwnedDocument {
  id: string;
  workspaceId: string;
  name: string;
  participantIds: string[];
  lastActivityAt: MonixTimestamp;
}

export type AppCapability = "files.read" | "files.write" | "notifications" | "network" | "clipboard.read" | "clipboard.write";
export type AppPermissions = Partial<Record<AppCapability, "granted" | "denied" | "prompt">>;
export interface AppPermissionRecord extends OwnedDocument { appId: string; permissions: AppPermissions; }
export interface WindowDefaults { width: number; height: number; minWidth?: number; minHeight?: number; resizable: boolean; }
export interface AppManifest {
  id: string;
  title: string;
  icon: string;
  capabilities: AppCapability[];
  fileAssociations: string[];
  window: WindowDefaults;
  lifecycle: { version: number; entrypoint: string; supportsBackground: boolean; restoreOnLaunch: boolean };
}
