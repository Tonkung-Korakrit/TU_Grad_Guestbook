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
    const timer = setTimeout(() => {
      reject(new Error("IndexedDB open timed out"));
    }, 5_000);
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error);
    };
    request.onblocked = () => {
      clearTimeout(timer);
      reject(new Error("IndexedDB open blocked"));
    };
  });
}

function normalizeBlob(blob?: Blob, fallbackType = "image/jpeg"): Blob | undefined {
  if (!blob) return undefined;
  return blob.slice(0, blob.size, blob.type || fallbackType);
}

function notifyQueueChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("grad-guestbook-queue-changed"));
  }
}

export async function enqueuePendingUpload(
  record: PendingUploadRecord
): Promise<void> {
  try {
    const safeRecord: PendingUploadRecord = {
      ...record,
      thumbBlob: normalizeBlob(record.thumbBlob, record.thumbType || "image/webp"),
      originalBlob: normalizeBlob(
        record.originalBlob,
        record.originalType || "image/jpeg"
      ),
      extraPhotos: record.extraPhotos?.map((extra) => ({
        ...extra,
        thumbBlob: extra.thumbBlob.slice(
          0,
          extra.thumbBlob.size,
          extra.thumbBlob.type || extra.thumbType || "image/webp"
        ),
        originalBlob: extra.originalBlob.slice(
          0,
          extra.originalBlob.size,
          extra.originalBlob.type || extra.originalType || "image/jpeg"
        ),
      })),
    };
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(safeRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    notifyQueueChanged();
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
    notifyQueueChanged();
  } catch (err) {
    console.warn("[offlineQueue] remove failed:", err);
  }
}

export async function clearPendingUploads(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    notifyQueueChanged();
  } catch (err) {
    console.warn("[offlineQueue] clear failed:", err);
  }
}
