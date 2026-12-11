export const MONIX_LOCAL_SCHEMA_VERSION = 1;
const STORE_NAME = "records";
export interface LocalRecord<T = unknown> { key: string; schemaVersion: number; value: T; updatedAt: number; }
export interface LocalPersistence { get<T>(key: string): Promise<T | null>; set<T>(key: string, value: T): Promise<void>; remove(key: string): Promise<void>; clearNamespace(prefix: string): Promise<void>; }
export type LocalMigration = (database: IDBDatabase) => void;

export class IndexedDbPersistence implements LocalPersistence {
  private opening?: Promise<IDBDatabase>;
  constructor(private readonly options: { database?: string; version?: number; migrate?: LocalMigration } = {}) {}
  async get<T>(key: string): Promise<T | null> { return (await this.request<LocalRecord<T> | undefined>("readonly", (store) => store.get(key)))?.value ?? null; }
  async set<T>(key: string, value: T): Promise<void> { await this.request("readwrite", (store) => store.put({ key, value, schemaVersion: this.options.version ?? MONIX_LOCAL_SCHEMA_VERSION, updatedAt: Date.now() } satisfies LocalRecord<T>)); }
  async remove(key: string): Promise<void> { await this.request("readwrite", (store) => store.delete(key)); }
  async clearNamespace(prefix: string): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => { const tx = db.transaction(STORE_NAME, "readwrite"); const cursor = tx.objectStore(STORE_NAME).openCursor(); cursor.onsuccess = () => { const item = cursor.result; if (!item) return; if (String(item.key).startsWith(prefix)) item.delete(); item.continue(); }; tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
  }
  private open(): Promise<IDBDatabase> {
    if (this.opening) return this.opening;
    if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable in this environment."));
    this.opening = new Promise((resolve, reject) => { const request = indexedDB.open(this.options.database ?? "monix-os", this.options.version ?? MONIX_LOCAL_SCHEMA_VERSION); request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: "key" }); this.options.migrate?.(request.result); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    return this.opening;
  }
  private async request<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> { const db = await this.open(); return new Promise((resolve, reject) => { const request = operation(db.transaction(STORE_NAME, mode).objectStore(STORE_NAME)); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
}
