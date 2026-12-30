const DB_NAME = "grad_guestbook_offline_db";
const DB_VERSION = 1;
const STORE_NAME = "pending_uploads";

export interface OfflineExtraPhoto {
  thumbBlob: Blob;
  thumbType: string;
  originalBlob: Blob;
  originalType: string;
}

export interface PendingUploadRecord {
  id: string;
  stage: "full" | "original_only" | "like" | "reply";
  entryId?: string;
  imageIndex?: number;
  uploadToken?: string;
  likeAction?: "increment" | "decrement";
  senderName?: string;
  guestName: string;
  relationTag: string | null;
  message: string | null;
  thumbBlob?: Blob;
  thumbType?: string;
  originalBlob?: Blob;
  originalType?: string;
  extraPhotos?: OfflineExtraPhoto[];
  clientFingerprint: string;
  createdAt: number;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function enqueuePendingUpload(
  record: PendingUploadRecord
): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("[offlineQueue] enqueue failed:", err);
  }
}

export async function getPendingUploads(): Promise<PendingUploadRecord[]> {
  try {
    const db = await openDB();
    return await new Promise<PendingUploadRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () =>
        resolve((req.result as PendingUploadRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removePendingUpload(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("[offlineQueue] remove failed:", err);
  }
}
