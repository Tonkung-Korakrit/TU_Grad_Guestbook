import { getSupabaseClient } from "./supabase";
import { retryFetch, uploadWithProgress } from "./retryFetch";
import { setMyLatestEntryId } from "./clientFingerprint";
import { validateGuestbookContent } from "./profanityFilter";
import {
  enqueuePendingUpload,
  getPendingUploads,
  PendingUploadRecord,
  removePendingUpload,
} from "./offlineQueue";
import type { GuestbookEntry } from "@/types/database";

export interface StageProgressCallbacks {
  onStage1Progress?: (pct: number) => void;
  onStage1Complete?: (entry: GuestbookEntry) => void;
  onStage2Progress?: (pct: number) => void;
  onStage2Complete?: (originalUrl: string) => void;
  onStatusText?: (text: string) => void;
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
    throw new Error(data.error || "Failed to get upload URL");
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
  >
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
        body: JSON.stringify({ entryId, originalStorageKey: storageKey }),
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
    await enqueuePendingUpload({
      id: `orig-${entryId}`,
      stage: "original_only",
      entryId,
      guestName: "",
      relationTag: null,
      message: null,
      originalBlob,
      originalType: originalType || "image/jpeg",
      clientFingerprint: "",
      createdAt: Date.now(),
    });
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
  callbacks?: StageProgressCallbacks
): Promise<{ entry: GuestbookEntry | null; queuedOffline: boolean }> {
  const profanityError = validateGuestbookContent({
    guestName: input.guestName,
    relationTag: input.relationTag,
    message: input.message,
  });
  if (profanityError) {
    throw new Error(profanityError);
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  // If browser reports offline, queue immediately without waiting for timeout
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueuePendingUpload({
      id: `full-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      stage: "full",
      ...input,
      createdAt: Date.now(),
    });
    return { entry: null, queuedOffline: true };
  }

  try {
    // Stage 1: Upload fast thumbnail (~200-300 KB) & insert into Supabase
    callbacks?.onStatusText?.("กำลังขอสิทธิ์อัปโหลด...");
    const thumbPresign = await requestPresignedUrl({
      stage: "thumb",
      contentType: input.thumbType || "image/webp",
      fileSize: input.thumbBlob.size,
      guestName: input.guestName,
      relationTag: input.relationTag,
      message: input.message,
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
    const { data, error } = await supabase
      .from("guestbook_entries")
      .insert({
        guest_name: input.guestName.trim(),
        relation_tag: input.relationTag || null,
        message: input.message?.trim() || null,
        thumb_image_url: thumbPresign.publicUrl,
        thumb_storage_key: thumbPresign.storageKey,
        client_fingerprint: input.clientFingerprint,
        is_visible: true,
      })
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || "Failed to save guestbook entry");
    }

    const entry = data as GuestbookEntry;
    setMyLatestEntryId(entry.id);
    callbacks?.onStage1Complete?.(entry);

    // Stage 2: Fire-and-forget / background HD upload (non-blocking for user celebration)
    void runStage2OriginalUpload(
      entry.id,
      input.originalBlob,
      input.originalType,
      callbacks
    );

    return { entry, queuedOffline: false };
  } catch (err) {
    console.warn("[uploadPipeline] Stage 1 failed, queueing offline:", err);
    await enqueuePendingUpload({
      id: `full-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      stage: "full",
      ...input,
      createdAt: Date.now(),
    });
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

  for (const item of items) {
    const ok = await processQueuedItem(item);
    if (ok) {
      await removePendingUpload(item.id);
      synced++;
    }
  }

  const remaining = (await getPendingUploads()).length;
  return { synced, remaining };
}

async function processQueuedItem(item: PendingUploadRecord): Promise<boolean> {
  try {
    if (item.stage === "original_only" && item.entryId) {
      const url = await runStage2OriginalUpload(
        item.entryId,
        item.originalBlob,
        item.originalType
      );
      return Boolean(url);
    }

    if (item.stage === "full" && item.thumbBlob) {
      const res = await executeTwoStageUpload({
        guestName: item.guestName,
        relationTag: item.relationTag,
        message: item.message,
        thumbBlob: item.thumbBlob,
        thumbType: item.thumbType || "image/webp",
        originalBlob: item.originalBlob,
        originalType: item.originalType || "image/jpeg",
        clientFingerprint: item.clientFingerprint,
      });
      return Boolean(res.entry);
    }
    return false;
  } catch {
    return false;
  }
}
