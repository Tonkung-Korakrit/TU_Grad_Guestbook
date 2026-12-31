import { getSupabaseClient, isSupabaseConfigured } from "./supabase";
import { retryFetch, uploadWithProgress } from "./retryFetch";
import {
  getRemainingCooldownSeconds,
  recordUploadTimestamp,
  setMyLatestEntryId,
} from "./clientFingerprint";
import { validateGuestbookContent } from "./profanityFilter";
import {
  enqueuePendingUpload,
  getPendingUploads,
  OfflineExtraPhoto,
  PendingUploadRecord,
  removePendingUpload,
} from "./offlineQueue";
import {
  GuestbookEntry,
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_RELATION_TAG_LENGTH,
} from "@/types/database";

export interface StageProgressCallbacks {
  onStage1Progress?: (pct: number) => void;
  onStage1Complete?: (entry: GuestbookEntry) => void;
  onStage2Progress?: (pct: number) => void;
  onStage2Complete?: (originalUrl: string) => void;
  onStage2Partial?: (uploaded: number, total: number) => void;
  onStatusText?: (text: string) => void;
}

class NonRetryableUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NonRetryableUploadError";
  }
}

async function requestPresignedUrl(params: {
  stage: "thumb" | "original";
  contentType: string;
  fileSize: number;
  entryId?: string;
  guestName?: string;
  relationTag?: string | null;
  message?: string | null;
  signal?: AbortSignal;
}): Promise<{ presignedUrl: string; storageKey: string; publicUrl: string }> {
  const { signal, ...payload } = params;
  const res = await retryFetch(
    "/api/presign",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    { maxRetries: 2, timeoutMs: 15_000, signal }
  );

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = data.error || "Failed to get upload URL";
    if (res.status >= 400 && res.status < 500 && res.status !== 429) {
      throw new NonRetryableUploadError(msg);
    }
    throw new Error(msg);
  }

  return res.json();
}

export async function runStage2OriginalUpload(
  entryId: string,
  originalBlob: Blob,
  originalType: string,
  callbacks?: Pick<
    StageProgressCallbacks,
    "onStage2Progress" | "onStage2Complete" | "onStatusText"
  >,
  skipQueueOnFail = false,
  uploadToken?: string,
  imageIndex = 0
): Promise<string | null> {
  try {
    const mimeType = originalBlob.type || originalType || "image/jpeg";
    if (originalBlob.size <= 0) {
      throw new NonRetryableUploadError("ไม่พบข้อมูลไฟล์ภาพต้นฉบับ (ขนาด 0 bytes)");
    }

    callbacks?.onStatusText?.("กำลังสำรองไฟล์ความชัดสูง...");
    const { presignedUrl, storageKey } = await requestPresignedUrl({
      stage: "original",
      contentType: mimeType,
      fileSize: originalBlob.size,
      entryId,
    });

    await uploadWithProgress(
      presignedUrl,
      originalBlob,
      mimeType,
      callbacks?.onStage2Progress,
      { maxRetries: 4, baseDelayMs: 1500, timeoutMs: 60_000 }
    );

    const completeRes = await retryFetch(
      "/api/entries/complete-original",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryId,
          originalStorageKey: storageKey,
          uploadToken,
          imageIndex,
        }),
      },
      { maxRetries: 3, timeoutMs: 15_000 }
    );

    if (!completeRes.ok) {
      const errData = await completeRes.json().catch(() => ({}));
      const msg = errData.error || "Failed to link HD image";
      if (
        completeRes.status === 400 ||
        completeRes.status === 401 ||
        completeRes.status === 404
      ) {
        throw new NonRetryableUploadError(msg);
      }
      throw new Error(msg);
    }

    const { originalImageUrl } = await completeRes.json();
    callbacks?.onStage2Complete?.(originalImageUrl);
    return originalImageUrl;
  } catch (err) {
    if (err instanceof NonRetryableUploadError) {
      console.warn("[uploadPipeline] Stage 2 permanent error:", err.message);
      if (skipQueueOnFail) {
        throw err;
      }
      return null;
    }
    console.warn("[uploadPipeline] Stage 2 deferred to offline queue:", err);
    if (!skipQueueOnFail) {
      await enqueuePendingUpload({
        id: `orig-${entryId}-${imageIndex}`,
        stage: "original_only",
        entryId,
        imageIndex,
        uploadToken,
        guestName: "",
        relationTag: null,
        message: null,
        originalBlob,
        originalType: originalType || "image/jpeg",
        clientFingerprint: "",
        createdAt: Date.now(),
      });
    }
    return null;
  }
}

async function runStage2AlbumOriginals(
  entryId: string,
  items: { originalBlob: Blob; originalType: string }[],
  uploadToken: string,
  callbacks?: Pick<
    StageProgressCallbacks,
    "onStage2Progress" | "onStage2Complete" | "onStage2Partial" | "onStatusText"
  >
): Promise<void> {
  let coverOriginalUrl: string | null = null;
  let successCount = 0;
  const total = items.length;

  for (let i = 0; i < total; i++) {
    const item = items[i];
    const url = await runStage2OriginalUpload(
      entryId,
      item.originalBlob,
      item.originalType,
      {
        onStage2Progress: (pct) => {
          const overall = Math.min(
            100,
            Math.round(((i + pct / 100) / total) * 100)
          );
          callbacks?.onStage2Progress?.(overall);
        },
      },
      false,
      uploadToken,
      i
    );
    if (url) {
      successCount++;
      if (i === 0) coverOriginalUrl = url;
    }
  }

  if (successCount === total && coverOriginalUrl) {
    callbacks?.onStage2Complete?.(coverOriginalUrl);
  } else {
    callbacks?.onStage2Partial?.(successCount, total);
  }
}

export async function saveOfflineFullUpload(input: {
  guestName: string;
  relationTag: string | null;
  message: string | null;
  thumbBlob: Blob;
  thumbType: string;
  originalBlob: Blob;
  originalType: string;
  extraPhotos?: OfflineExtraPhoto[];
  clientFingerprint: string;
}): Promise<void> {
  await enqueuePendingUpload({
    id: `full-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    stage: "full",
    ...input,
    createdAt: Date.now(),
  });
}

export async function executeTwoStageUpload(
  input: {
    guestName: string;
    relationTag: string | null;
    message: string | null;
    thumbBlob: Blob;
    thumbType: string;
    originalBlob: Blob;
    originalType: string;
    extraPhotos?: OfflineExtraPhoto[];
    clientFingerprint: string;
  },
  callbacks?: StageProgressCallbacks,
  options?: {
    skipQueueOnFail?: boolean;
    awaitStage2?: boolean;
    signal?: AbortSignal;
  }
): Promise<{ entry: GuestbookEntry | null; queuedOffline: boolean }> {
  const safeGuestName = input.guestName.trim().slice(0, MAX_GUEST_NAME_LENGTH);
  const safeRelationTag = input.relationTag
    ? input.relationTag.trim().slice(0, MAX_RELATION_TAG_LENGTH) || null
    : null;
  const safeMessage = input.message
    ? input.message.trim().slice(0, MAX_MESSAGE_LENGTH) || null
    : null;

  const profanityError = validateGuestbookContent({
    guestName: safeGuestName,
    relationTag: safeRelationTag,
    message: safeMessage,
  });
  if (profanityError) {
    throw new Error(profanityError);
  }

  if (!isSupabaseConfigured()) {
    throw new Error(
      "Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  // If browser reports offline, queue immediately without waiting for timeout
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    if (!options?.skipQueueOnFail) {
      await enqueuePendingUpload({
        id: `full-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        stage: "full",
        ...input,
        createdAt: Date.now(),
      });
    }
    return { entry: null, queuedOffline: true };
  }

  const allMedia = [
    {
      thumbBlob: input.thumbBlob,
      thumbType: input.thumbType,
      originalBlob: input.originalBlob,
      originalType: input.originalType,
    },
    ...(input.extraPhotos || []),
  ].slice(0, 5);

  try {
    // Stage 1: Upload all thumbnails in the album & insert 1 entry into Supabase
    const thumbKeys: string[] = [];
    const total = allMedia.length;

    for (let i = 0; i < total; i++) {
      const media = allMedia[i];
      const thumbMime = media.thumbBlob.type || media.thumbType || "image/webp";
      if (media.thumbBlob.size <= 0) {
        throw new NonRetryableUploadError("ไม่พบข้อมูลภาพตัวอย่าง (ขนาด 0 bytes)");
      }
      callbacks?.onStatusText?.(
        total > 1
          ? `กำลังอัปโหลดภาพ (${i + 1}/${total})...`
          : "กำลังขอสิทธิ์อัปโหลด..."
      );

      const thumbPresign = await requestPresignedUrl({
        stage: "thumb",
        contentType: thumbMime,
        fileSize: media.thumbBlob.size,
        guestName: i === 0 ? safeGuestName : undefined,
        relationTag: i === 0 ? safeRelationTag : undefined,
        message: i === 0 ? safeMessage : undefined,
        signal: options?.signal,
      });

      if (total === 1) {
        callbacks?.onStatusText?.("กำลังอัปโหลดภาพ...");
      }

      await uploadWithProgress(
        thumbPresign.presignedUrl,
        media.thumbBlob,
        thumbMime,
        (pct) => {
          const overall = Math.min(
            98,
            Math.round(((i + pct / 100) / total) * 100)
          );
          callbacks?.onStage1Progress?.(overall);
        },
        {
          maxRetries: 2,
          baseDelayMs: 900,
          timeoutMs: 20_000,
          signal: options?.signal,
          onRetry: (attempt) =>
            callbacks?.onStatusText?.(
              `สัญญาณไม่เสถียร กำลังลองใหม่ (${attempt}/2)...`
            ),
        }
      );

      thumbKeys.push(thumbPresign.storageKey);
    }

    callbacks?.onStatusText?.("กำลังเผยแพร่ขึ้นบอร์ด...");
    const createRes = await retryFetch(
      "/api/entries",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guest_name: safeGuestName,
          relation_tag: safeRelationTag,
          message: safeMessage,
          thumb_storage_keys: thumbKeys,
          client_fingerprint: input.clientFingerprint,
        }),
      },
      { maxRetries: 2, timeoutMs: 15_000, signal: options?.signal }
    );

    if (!createRes.ok) {
      const errData = await createRes.json().catch(() => ({}));
      const msg = errData.error || "Failed to save guestbook entry";
      if (createRes.status === 400) {
        throw new NonRetryableUploadError(msg);
      }
      throw new Error(msg);
    }

    const { entry, uploadToken } = (await createRes.json()) as {
      entry: GuestbookEntry;
      uploadToken: string;
    };
    callbacks?.onStage1Progress?.(100);
    setMyLatestEntryId(entry.id);
    callbacks?.onStage1Complete?.(entry);

    // Stage 2: Background HD upload (or awaited during queue flush)
    const stage2Promise = runStage2AlbumOriginals(
      entry.id,
      allMedia.map((m) => ({
        originalBlob: m.originalBlob,
        originalType: m.originalType,
      })),
      uploadToken,
      callbacks
    );

    if (options?.awaitStage2) {
      await stage2Promise;
    } else {
      void stage2Promise;
    }

    return { entry, queuedOffline: false };
  } catch (err) {
    if (
      err instanceof NonRetryableUploadError ||
      options?.signal?.aborted ||
      (err as { name?: string })?.name === "AbortError"
    ) {
      throw err;
    }
    console.warn("[uploadPipeline] Stage 1 failed, queueing offline:", err);
    if (!options?.skipQueueOnFail) {
      await saveOfflineFullUpload(input);
    }
    return {
      entry: null,
      queuedOffline: true,
    };
  }
}

let activeFlushPromise: Promise<{
  synced: number;
  remaining: number;
  lastError?: string;
}> | null = null;

export async function flushOfflineQueue(): Promise<{
  synced: number;
  remaining: number;
  lastError?: string;
}> {
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const items = await getPendingUploads();
      return { synced: 0, remaining: items.length };
    }

    const items = await getPendingUploads();
    let synced = 0;
    let lastFullSyncAt = 0;
    let lastReplySyncAt = 0;
    let lastError: string | undefined;

    for (const item of items) {
      if (item.stage === "full") {
        const waitSec = getRemainingCooldownSeconds();
        const batchElapsed = lastFullSyncAt > 0 ? Date.now() - lastFullSyncAt : 10_000;
        const neededWaitMs = Math.max(
          waitSec > 0 ? waitSec * 1000 + 300 : 0,
          batchElapsed < 8_500 ? 8_500 - batchElapsed : 0
        );
        if (neededWaitMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, neededWaitMs));
        }
      }

      if (item.stage === "reply" && lastReplySyncAt > 0) {
        const elapsed = Date.now() - lastReplySyncAt;
        if (elapsed < 5_300) {
          await new Promise((resolve) => setTimeout(resolve, 5_300 - elapsed));
        }
      }

      const result = await processQueuedItem(item);
      if (result.ok) {
        if (item.stage === "full") {
          recordUploadTimestamp();
          lastFullSyncAt = Date.now();
        }
        if (item.stage === "reply") {
          lastReplySyncAt = Date.now();
        }
        await removePendingUpload(item.id);
        synced++;
      } else if (result.drop) {
        await removePendingUpload(item.id);
        if (result.error) lastError = result.error;
      } else if (result.error) {
        lastError = result.error;
      }
    }

    if (synced > 0 && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("grad-guestbook-synced"));
    }

    const remaining = (await getPendingUploads()).length;
    return { synced, remaining, lastError };
  })().finally(() => {
    activeFlushPromise = null;
  });

  return activeFlushPromise;
}

async function processQueuedItem(item: PendingUploadRecord): Promise<{
  ok: boolean;
  drop?: boolean;
  error?: string;
}> {
  try {
    if (item.stage === "like" && item.entryId && item.likeAction) {
      const supabase = getSupabaseClient();
      if (!supabase) return { ok: false, error: "Supabase ยังไม่พร้อมใช้งาน" };
      const rpcName =
        item.likeAction === "increment" ? "increment_like" : "decrement_like";
      const { error } = await supabase.rpc(rpcName, {
        entry_id: item.entryId,
      });
      return error
        ? { ok: false, error: error.message }
        : { ok: true };
    }

    if (item.stage === "reply" && item.entryId && item.message) {
      const senderName = (item.senderName || item.guestName || "").trim();
      if (
        validateGuestbookContent({
          guestName: senderName,
          message: item.message,
        })
      ) {
        return { ok: true };
      }

      const res = await retryFetch(
        `/api/entries/${encodeURIComponent(item.entryId)}/replies`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-client-fingerprint": item.clientFingerprint,
          },
          body: JSON.stringify({
            sender_name: senderName,
            message: item.message,
            client_fingerprint: item.clientFingerprint,
          }),
        },
        { maxRetries: 2, baseDelayMs: 800, timeoutMs: 12_000 }
      );

      if (res.ok || res.status === 400 || res.status === 404) {
        return { ok: true };
      }
      return { ok: false, error: `ส่งคอมเมนต์ไม่สำเร็จ (HTTP ${res.status})` };
    }

    if (
      item.stage === "original_only" &&
      item.entryId &&
      item.originalBlob
    ) {
      try {
        const url = await runStage2OriginalUpload(
          item.entryId,
          item.originalBlob,
          item.originalType || "image/jpeg",
          undefined,
          true,
          item.uploadToken,
          item.imageIndex ?? 0
        );
        return url
          ? { ok: true }
          : { ok: false, error: "สำรองไฟล์ความชัดสูงไม่สำเร็จ" };
      } catch (err) {
        if (err instanceof NonRetryableUploadError) {
          return { ok: false, drop: true, error: err.message };
        }
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "สำรองไฟล์ความชัดสูงไม่สำเร็จ",
        };
      }
    }

    if (item.stage === "full" && item.thumbBlob && item.originalBlob) {
      if (
        validateGuestbookContent({
          guestName: item.guestName,
          relationTag: item.relationTag,
          message: item.message,
        })
      ) {
        return { ok: true };
      }

      try {
        const res = await executeTwoStageUpload(
          {
            guestName: item.guestName,
            relationTag: item.relationTag,
            message: item.message,
            thumbBlob: item.thumbBlob,
            thumbType: item.thumbType || "image/webp",
            originalBlob: item.originalBlob,
            originalType: item.originalType || "image/jpeg",
            extraPhotos: item.extraPhotos,
            clientFingerprint: item.clientFingerprint,
          },
          undefined,
          { skipQueueOnFail: true, awaitStage2: true }
        );
        return res.entry
          ? { ok: true }
          : { ok: false, error: "อัปโหลดไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" };
      } catch (err) {
        if (err instanceof NonRetryableUploadError) {
          return { ok: false, drop: true, error: err.message };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : "อัปโหลดไม่สำเร็จ",
        };
      }
    }
    return { ok: false, drop: true, error: "ข้อมูลคิวไม่สมบูรณ์" };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการซิงค์",
    };
  }
}
