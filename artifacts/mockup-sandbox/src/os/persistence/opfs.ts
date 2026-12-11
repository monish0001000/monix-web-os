/** Local binary storage contract; Firestore stores only FileMetadata. */
export interface BinaryFileAdapter { isAvailable(): boolean; write(path: string, data: Blob): Promise<void>; read(path: string): Promise<File | null>; remove(path: string): Promise<void>; }
export class OpfsBinaryFileAdapter implements BinaryFileAdapter {
  isAvailable(): boolean { return typeof navigator !== "undefined" && typeof navigator.storage?.getDirectory === "function"; }
  async write(path: string, data: Blob): Promise<void> { const writable = await (await this.fileHandle(path, true)).createWritable(); await writable.write(data); await writable.close(); }
  async read(path: string): Promise<File | null> { try { return await (await this.fileHandle(path, false)).getFile(); } catch (error) { if (error instanceof DOMException && error.name === "NotFoundError") return null; throw error; } }
  async remove(path: string): Promise<void> { const pieces = this.pieces(path); const name = pieces.pop(); if (!name) throw new Error("A file path is required."); let directory = await navigator.storage.getDirectory(); for (const piece of pieces) directory = await directory.getDirectoryHandle(piece); await directory.removeEntry(name); }
  private async fileHandle(path: string, create: boolean): Promise<FileSystemFileHandle> { if (!this.isAvailable()) throw new Error("OPFS is unavailable in this browser."); const pieces = this.pieces(path); const name = pieces.pop(); if (!name) throw new Error("A file path is required."); let directory = await navigator.storage.getDirectory(); for (const piece of pieces) directory = await directory.getDirectoryHandle(piece, { create }); return directory.getFileHandle(name, { create }); }
  private pieces(path: string) { const pieces = path.split("/").filter(Boolean); if (!pieces.length || pieces.some((piece) => piece === "." || piece === "..")) throw new Error("Invalid binary path."); return pieces; }
}
