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
}): Promise<{ presignedUrl: string; storageKey: string; publicUrl: string }> {
  const res = await retryFetch(
    "/api/presign",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    },
    { maxRetries: 3, timeoutMs: 15_000 }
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
  uploadToken?: string
): Promise<string | null> {
  try {
    callbacks?.onStatusText?.("กำลังสำรองไฟล์ความชัดสูง...");
    const { presignedUrl, storageKey } = await requestPresignedUrl({
      stage: "original",
      contentType: originalType || "image/jpeg",
      fileSize: originalBlob.size,
      entryId,
    });

    await uploadWithProgress(
      presignedUrl,
      originalBlob,
      originalType || "image/jpeg",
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
        }),
      },
      { maxRetries: 3, timeoutMs: 15_000 }
    );

    if (!completeRes.ok) {
      throw new Error("Failed to link HD image");
    }

    const { originalImageUrl } = await completeRes.json();
    callbacks?.onStage2Complete?.(originalImageUrl);
    return originalImageUrl;
  } catch (err) {
    console.warn("[uploadPipeline] Stage 2 deferred to offline queue:", err);
    if (!skipQueueOnFail) {
      await enqueuePendingUpload({
        id: `orig-${entryId}`,
        stage: "original_only",
        entryId,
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

export async function executeTwoStageUpload(
  input: {
    guestName: string;
    relationTag: string | null;
    message: string | null;
    thumbBlob: Blob;
    thumbType: string;
    originalBlob: Blob;
    originalType: string;
    clientFingerprint: string;
  },
  callbacks?: StageProgressCallbacks,
  options?: { skipQueueOnFail?: boolean }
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

  try {
    // Stage 1: Upload fast thumbnail (~200-300 KB) & insert into Supabase
    callbacks?.onStatusText?.("กำลังขอสิทธิ์อัปโหลด...");
    const thumbPresign = await requestPresignedUrl({
      stage: "thumb",
      contentType: input.thumbType || "image/webp",
      fileSize: input.thumbBlob.size,
      guestName: safeGuestName,
      relationTag: safeRelationTag,
      message: safeMessage,
    });

    callbacks?.onStatusText?.("กำลังอัปโหลดภาพ...");
    await uploadWithProgress(
      thumbPresign.presignedUrl,
      input.thumbBlob,
      input.thumbType || "image/webp",
      callbacks?.onStage1Progress,
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        timeoutMs: 30_000,
        onRetry: (attempt) =>
          callbacks?.onStatusText?.(`สัญญาณไม่เสถียร กำลังลองใหม่ (${attempt}/3)...`),
      }
    );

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
          thumb_storage_key: thumbPresign.storageKey,
          client_fingerprint: input.clientFingerprint,
        }),
      },
      { maxRetries: 2, timeoutMs: 15_000 }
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
    setMyLatestEntryId(entry.id);
    callbacks?.onStage1Complete?.(entry);

    // Stage 2: Fire-and-forget / background HD upload (non-blocking for user celebration)
    void runStage2OriginalUpload(
      entry.id,
      input.originalBlob,
      input.originalType,
      callbacks,
      false,
      uploadToken
    );

    return { entry, queuedOffline: false };
  } catch (err) {
    if (err instanceof NonRetryableUploadError) {
      throw err;
    }
    console.warn("[uploadPipeline] Stage 1 failed, queueing offline:", err);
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
}

export async function flushOfflineQueue(): Promise<{
  synced: number;
  remaining: number;
}> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const items = await getPendingUploads();
    return { synced: 0, remaining: items.length };
  }

  const items = await getPendingUploads();
  let synced = 0;
  let lastReplySyncAt = 0;

  for (const item of items) {
    // Respect server 8s rate-limit window between consecutive 'full' entry creations
    if (item.stage === "full") {
      const waitSec = getRemainingCooldownSeconds();
      if (waitSec > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, waitSec * 1000 + 300)
        );
      }
    }

    // Respect server 5s rate-limit window between consecutive queued replies
    if (item.stage === "reply" && lastReplySyncAt > 0) {
      const elapsed = Date.now() - lastReplySyncAt;
      if (elapsed < 5_300) {
        await new Promise((resolve) => setTimeout(resolve, 5_300 - elapsed));
      }
    }

    const ok = await processQueuedItem(item);
    if (ok) {
      if (item.stage === "full") {
        recordUploadTimestamp();
      }
      if (item.stage === "reply") {
        lastReplySyncAt = Date.now();
      }
      await removePendingUpload(item.id);
      synced++;
    }
  }

  if (synced > 0 && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("grad-guestbook-synced"));
  }

  const remaining = (await getPendingUploads()).length;
  return { synced, remaining };
}

async function processQueuedItem(item: PendingUploadRecord): Promise<boolean> {
  try {
    if (item.stage === "like" && item.entryId && item.likeAction) {
      const supabase = getSupabaseClient();
      if (!supabase) return false;
      const rpcName =
        item.likeAction === "increment" ? "increment_like" : "decrement_like";
      const { error } = await supabase.rpc(rpcName, {
        entry_id: item.entryId,
      });
      return !error;
    }

    if (item.stage === "reply" && item.entryId && item.message) {
      const senderName = (item.senderName || item.guestName || "").trim();
      if (
        validateGuestbookContent({
          guestName: senderName,
          message: item.message,
        })
      ) {
        return true;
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
        return true;
      }
      return false;
    }

    if (
      item.stage === "original_only" &&
      item.entryId &&
      item.originalBlob
    ) {
      const url = await runStage2OriginalUpload(
        item.entryId,
        item.originalBlob,
        item.originalType || "image/jpeg",
        undefined,
        true,
        item.uploadToken
      );
      return Boolean(url);
    }

    if (item.stage === "full" && item.thumbBlob && item.originalBlob) {
      if (
        validateGuestbookContent({
          guestName: item.guestName,
          relationTag: item.relationTag,
          message: item.message,
        })
      ) {
        // Drop invalid profanity-blocked queued items instead of retrying forever
        return true;
      }

      const res = await executeTwoStageUpload(
        {
          guestName: item.guestName,
          relationTag: item.relationTag,
          message: item.message,
          thumbBlob: item.thumbBlob,
          thumbType: item.thumbType || "image/webp",
          originalBlob: item.originalBlob,
          originalType: item.originalType || "image/jpeg",
          clientFingerprint: item.clientFingerprint,
        },
        undefined,
        { skipQueueOnFail: true }
      );
      return Boolean(res.entry);
    }
    return false;
  } catch {
    return false;
  }
}
