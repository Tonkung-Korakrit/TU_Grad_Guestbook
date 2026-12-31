"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  ImagePlus,
  ImageDown,
  Loader2,
  Check,
  AlertCircle,
  WifiOff,
  RotateCcw,
  SearchSparkles,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  SquareDashed,
} from "lucide-react";
import { FullscreenImageModal } from "@/components/ui/ZoomableImageViewer";
import { RelationDropdown } from "@/components/ui/RelationDropdown";
import {
  LimitedInput,
  LimitedTextarea,
} from "@/components/ui/LimitedFields";
import {
  DualProcessedImages,
  flipDualImagesHorizontally,
  formatBytes,
  processDualImage,
  triggerDownload,
} from "@/lib/imageProcessor";
import {
  PHOTO_FRAME_OPTIONS,
  type PhotoFrameId,
} from "@/lib/photoFrame";
import {
  getClientFingerprint,
  getRemainingCooldownSeconds,
  getSavedGuestName,
  recordUploadTimestamp,
  setMyLatestEntryId,
  setSavedGuestName,
} from "@/lib/clientFingerprint";
import { validateGuestbookContent } from "@/lib/profanityFilter";
import {
  executeTwoStageUpload,
  saveOfflineFullUpload,
} from "@/lib/uploadPipeline";
import {
  consumePendingPickedFiles,
  MAX_BATCH_PHOTOS,
} from "@/lib/pendingFileStore";
import {
  GuestbookEntry,
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_RELATION_TAG_LENGTH,
  RELATION_TAGS,
} from "@/types/database";
import { CongratsPopupTemplate } from "./CongratsPopupTemplate";
import { InAppCameraModal } from "./InAppCameraModal";

interface QueuedPhotoItem {
  id: string;
  rawFile: File;
  previewUrl: string;
  processed: DualProcessedImages | null;
  compressing: boolean;
  savedLocally: boolean;
  isFlipped?: boolean;
  error?: string;
}

export function PhotoUploader() {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const uploadSeqRef = useRef(0);
  const photosRef = useRef<QueuedPhotoItem[]>([]);
  const selectedFrameRef = useRef<PhotoFrameId>("none");
  const frameApplySeqRef = useRef(0);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const uploadPayloadRef = useRef<Parameters<typeof saveOfflineFullUpload>[0] | null>(null);
  const carouselSwipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [photos, setPhotos] = useState<QueuedPhotoItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedFrame, setSelectedFrame] = useState<PhotoFrameId>("none");

  const [guestName, setGuestName] = useState("");
  const [nameHydrated, setNameHydrated] = useState(false);
  const [relationOptions, setRelationOptions] = useState<string[]>([
    ...RELATION_TAGS,
  ]);
  const [relationTag, setRelationTag] = useState<string>(RELATION_TAGS[0]);
  const [customRelationTag, setCustomRelationTag] = useState("");
  const [message, setMessage] = useState("");

  const [uploading, setUploading] = useState(false);
  const [stage1Progress, setStage1Progress] = useState(0);
  const [stage2Progress, setStage2Progress] = useState(0);
  const [stage2Done, setStage2Done] = useState(false);
  const [stage2Notice, setStage2Notice] = useState<string | null>(null);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  const [publishedEntry, setPublishedEntry] = useState<GuestbookEntry | null>(
    null
  );
  const [publishedPreviewUrl, setPublishedPreviewUrl] = useState("");
  const [publishedOriginalBlob, setPublishedOriginalBlob] =
    useState<Blob | null>(null);
  const [queuedOfflineNotice, setQueuedOfflineNotice] = useState(false);
  const [showFullPreview, setShowFullPreview] = useState(false);
  const [flippingId, setFlippingId] = useState<string | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [showSlowUploadActions, setShowSlowUploadActions] = useState(false);

  const graduateName =
    process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";

  const showUploadModal =
    uploading && !publishedEntry && !queuedOfflineNotice;

  useEffect(() => {
    if (!showUploadModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showUploadModal]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    return () => {
      for (const item of photosRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const appendAndProcessFiles = useCallback(async (incomingFiles: File[]) => {
    if (incomingFiles.length === 0) return;

    setErrorMsg(null);
    setQueuedOfflineNotice(false);

    const remainingSlots = Math.max(
      0,
      MAX_BATCH_PHOTOS - photosRef.current.length
    );
    if (remainingSlots === 0) {
      setErrorMsg(`เลือกได้สูงสุด ${MAX_BATCH_PHOTOS} รูปต่อครั้ง`);
      return;
    }

    const accepted = incomingFiles.slice(0, remainingSlots);
    if (incomingFiles.length > remainingSlots) {
      setErrorMsg(
        `รับเพิ่มได้สูงสุด ${MAX_BATCH_PHOTOS} รูปต่อครั้ง (ตัดส่วนเกินออกแล้ว)`
      );
    }

    const newItems: QueuedPhotoItem[] = accepted.map((file, i) => ({
      id: `photo-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      rawFile: file,
      previewUrl: URL.createObjectURL(file),
      processed: null,
      compressing: true,
      savedLocally: false,
    }));

    const firstNewIdx = photosRef.current.length;
    const mergedList = [...photosRef.current, ...newItems];
    photosRef.current = mergedList;
    setPhotos(mergedList);
    setActiveIndex(firstNewIdx);

    // Compress sequentially to avoid memory spikes on mobile browsers
    for (const item of newItems) {
      const seqAtStart = frameApplySeqRef.current;
      const frameAtStart = selectedFrameRef.current;
      try {
        const dual = await processDualImage(item.rawFile, {
          frame: frameAtStart,
          flipped: item.isFlipped,
        });
        // If user switched frame while this photo was compressing, handleSelectFrame took over all items
        if (frameApplySeqRef.current !== seqAtStart) {
          return;
        }
        const nextPreviewUrl =
          frameAtStart !== "none"
            ? URL.createObjectURL(dual.original)
            : null;
        setPhotos((prev) =>
          prev.map((p) => {
            if (p.id !== item.id) return p;
            if (nextPreviewUrl) URL.revokeObjectURL(p.previewUrl);
            return {
              ...p,
              previewUrl: nextPreviewUrl || p.previewUrl,
              processed: dual,
              compressing: false,
            };
          })
        );
      } catch (err) {
        if (frameApplySeqRef.current !== seqAtStart) {
          return;
        }
        console.error("[PhotoUploader] compression error:", err);
        const detail =
          err instanceof Error && err.message
            ? err.message
            : "ไม่สามารถประมวลผลรูปนี้ได้";
        const friendlyMsg = detail.includes("HEIC")
          ? detail
          : `ไม่สามารถประมวลผลรูปนี้ได้ (${detail.slice(0, 48)})`;
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === item.id
              ? {
                  ...p,
                  compressing: false,
                  error: friendlyMsg,
                }
              : p
          )
        );
      }
    }
  }, []);

  useEffect(() => {
    const initTimer = setTimeout(() => {
      setCooldownSec(getRemainingCooldownSeconds());
      const saved = getSavedGuestName();
      if (saved) {
        setGuestName((cur) => cur || saved);
        setNameHydrated(true);
      }
      try {
        const cached = localStorage.getItem("grad_guestbook_relation_tags_v1");
        if (cached) {
          const parsed = JSON.parse(cached) as string[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setRelationOptions(parsed);
          }
        }
      } catch {
        // ignore
      }

      const picked = consumePendingPickedFiles();
      if (picked.length > 0) {
        void appendAndProcessFiles(picked);
      }
    }, 0);

    fetch("/api/relation-tags")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tags?: string[] } | null) => {
        if (data?.tags && data.tags.length > 0) {
          setRelationOptions(data.tags);
          setRelationTag((cur) =>
            data.tags!.includes(cur) ? cur : data.tags![0]
          );
          try {
            localStorage.setItem(
              "grad_guestbook_relation_tags_v1",
              JSON.stringify(data.tags)
            );
          } catch {
            // ignore
          }
        }
      })
      .catch(() => null);

    const timer = setInterval(() => {
      setCooldownSec(getRemainingCooldownSeconds());
    }, 1000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [appendAndProcessFiles]);

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    await appendAndProcessFiles(files);
  };

  const handleRemovePhoto = (id: string) => {
    setQueuedOfflineNotice(false);
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((p) => p.id !== id);
      setActiveIndex((cur) => Math.min(cur, Math.max(0, next.length - 1)));
      return next;
    });
  };

  const handleCarouselTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    carouselSwipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleCarouselTouchEnd = (e: React.TouchEvent) => {
    if (!carouselSwipeStartRef.current || photos.length <= 1) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - carouselSwipeStartRef.current.x;
    const dy = touch.clientY - carouselSwipeStartRef.current.y;
    carouselSwipeStartRef.current = null;

    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      setActiveIndex((cur) =>
        dx < 0
          ? (cur + 1) % photos.length
          : (cur - 1 + photos.length) % photos.length
      );
    }
  };

  const handleSaveOriginalLocally = async (item: QueuedPhotoItem) => {
    const ext = item.rawFile.name.split(".").pop() || "jpg";
    const fileToSave = item.processed?.original || item.rawFile;
    await triggerDownload(fileToSave, `grad-congrats-${Date.now()}.${ext}`);
    setPhotos((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, savedLocally: true } : p))
    );
  };

  const handleSelectFrame = async (nextFrame: PhotoFrameId) => {
    if (uploading) return;
    const currentItems = [...photosRef.current];
    const hasUnprocessed = currentItems.some((p) => !p.processed || p.error);
    if (nextFrame === selectedFrameRef.current && !hasUnprocessed) return;

    selectedFrameRef.current = nextFrame;
    setSelectedFrame(nextFrame);

    const seq = ++frameApplySeqRef.current;
    if (currentItems.length === 0) return;

    setPhotos((prev) =>
      prev.map((p) => ({ ...p, compressing: true, error: undefined }))
    );

    for (const item of currentItems) {
      if (frameApplySeqRef.current !== seq) return;
      try {
        const dual = await processDualImage(item.rawFile, {
          frame: nextFrame,
          flipped: item.isFlipped,
        });
        if (frameApplySeqRef.current !== seq) return;
        const nextPreviewUrl = URL.createObjectURL(
          nextFrame !== "none" || item.isFlipped ? dual.original : item.rawFile
        );
        setPhotos((prev) =>
          prev.map((p) => {
            if (p.id !== item.id) return p;
            URL.revokeObjectURL(p.previewUrl);
            return {
              ...p,
              previewUrl: nextPreviewUrl,
              processed: dual,
              compressing: false,
              savedLocally: false,
              error: undefined,
            };
          })
        );
      } catch (err) {
        if (frameApplySeqRef.current !== seq) return;
        const detail =
          err instanceof Error && err.message
            ? err.message
            : "ไม่สามารถใส่กรอบรูปนี้ได้";
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === item.id
              ? { ...p, compressing: false, error: detail.slice(0, 48) }
              : p
          )
        );
      }
    }
  };

  const handleFlipPhoto = async (item: QueuedPhotoItem) => {
    if (!item.processed || flippingId || uploading) return;
    setFlippingId(item.id);
    try {
      const nextFlipped = !item.isFlipped;
      const currentFrame = selectedFrameRef.current;
      const flippedDual =
        currentFrame === "none"
          ? await flipDualImagesHorizontally(item.processed)
          : await processDualImage(item.rawFile, {
              frame: currentFrame,
              flipped: nextFlipped,
            });
      const nextPreviewUrl = URL.createObjectURL(flippedDual.original);
      setPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== item.id) return p;
          URL.revokeObjectURL(p.previewUrl);
          return {
            ...p,
            previewUrl: nextPreviewUrl,
            processed: flippedDual,
            isFlipped: nextFlipped,
            savedLocally: false,
          };
        })
      );
    } finally {
      setFlippingId(null);
    }
  };

  const resetForm = () => {
    uploadSeqRef.current += 1;
    for (const item of photosRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setPhotos([]);
    setActiveIndex(0);
    setPublishedEntry(null);
    setPublishedPreviewUrl("");
    setPublishedOriginalBlob(null);
    setQueuedOfflineNotice(false);
    setStage1Progress(0);
    setStage2Progress(0);
    setStage2Done(false);
    setStage2Notice(null);
    setStatusText("");
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const readyPhotos = photos.filter((p) => p.processed);
    if (readyPhotos.length === 0) {
      setErrorMsg("กรุณาถ่ายรูปหรือเลือกรูปภาพก่อนอัปโหลด");
      return;
    }

    if (photos.some((p) => p.compressing)) {
      setErrorMsg("กรุณารอให้ระบบย่อภาพครบทุกรูปสักครู่");
      return;
    }

    if (!guestName.trim() || guestName.trim().length > MAX_GUEST_NAME_LENGTH) {
      setErrorMsg(
        `กรุณาใส่ชื่อหรือชื่อเล่น (ไม่เกิน ${MAX_GUEST_NAME_LENGTH} ตัวอักษร)`
      );
      return;
    }

    const normalizedMessage = message.replace(/\n{3,}/g, "\n\n").trim();
    if (normalizedMessage.length > MAX_MESSAGE_LENGTH) {
      setErrorMsg(`คำอวยพรต้องไม่เกิน ${MAX_MESSAGE_LENGTH} ตัวอักษร`);
      return;
    }

    const finalRelationTag =
      relationTag === "Other" && customRelationTag.trim()
        ? customRelationTag.trim().slice(0, MAX_RELATION_TAG_LENGTH)
        : relationTag;

    const profanityError = validateGuestbookContent({
      guestName: guestName.trim(),
      relationTag: finalRelationTag,
      message: normalizedMessage,
    });
    if (profanityError) {
      setErrorMsg(profanityError);
      return;
    }

    const remaining = getRemainingCooldownSeconds();
    if (remaining > 0) {
      setErrorMsg(`กรุณารอสักครู่ (${remaining} วินาที) ก่อนอัปโหลดรูปถัดไป`);
      return;
    }

    const currentUploadSeq = ++uploadSeqRef.current;
    const fp = getClientFingerprint();
    const safeGuestName = guestName.trim().slice(0, MAX_GUEST_NAME_LENGTH);
    setSavedGuestName(safeGuestName);

    const first = readyPhotos[0];
    const extras = readyPhotos.slice(1);

    const payload: Parameters<typeof saveOfflineFullUpload>[0] = {
      guestName: safeGuestName,
      relationTag: finalRelationTag,
      message: normalizedMessage || null,
      thumbBlob: first.processed!.thumbnail,
      thumbType: first.processed!.thumbnail.type || "image/webp",
      originalBlob: first.processed!.original,
      originalType: first.processed!.original.type || "image/jpeg",
      extraPhotos: extras.map((extra) => ({
        thumbBlob: extra.processed!.thumbnail,
        thumbType: extra.processed!.thumbnail.type || "image/webp",
        originalBlob: extra.processed!.original,
        originalType: extra.processed!.original.type || "image/jpeg",
      })),
      clientFingerprint: fp,
    };

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    uploadPayloadRef.current = payload;

    setUploading(true);
    setShowSlowUploadActions(false);
    setStage1Progress(5);
    setStage2Progress(0);
    setStage2Done(false);
    setStage2Notice(null);
    setStatusText(
      extras.length > 0
        ? `กำลังส่งอัลบั้ม (${readyPhotos.length} รูป)...`
        : "กำลังเตรียมอัปโหลด..."
    );

    const slowTimer = setTimeout(() => {
      if (uploadSeqRef.current === currentUploadSeq) {
        setShowSlowUploadActions(true);
      }
    }, 5_000);

    try {
      const result = await executeTwoStageUpload(
        payload,
        {
          onStage1Progress: (pct) => {
            if (uploadSeqRef.current === currentUploadSeq) {
              setStage1Progress(pct);
            }
          },
          onStage1Complete: (entry) => {
            recordUploadTimestamp();
            setMyLatestEntryId(entry.id);
            setCooldownSec(10);
            if (uploadSeqRef.current === currentUploadSeq) {
              setPublishedPreviewUrl(first.previewUrl);
              setPublishedOriginalBlob(first.processed!.original);
              setPublishedEntry(entry);
            }
          },
          onStage2Progress: (pct) => {
            if (uploadSeqRef.current === currentUploadSeq) {
              setStage2Progress(pct);
            }
          },
          onStage2Complete: (originalUrl) => {
            if (uploadSeqRef.current !== currentUploadSeq) return;
            setStage2Done(true);
            setStage2Notice(null);
            setPublishedEntry((prev) =>
              prev ? { ...prev, original_image_url: originalUrl } : prev
            );
          },
          onStage2Partial: (uploaded, total) => {
            if (uploadSeqRef.current !== currentUploadSeq) return;
            setStage2Notice(
              `สำรอง HD แล้ว ${uploaded}/${total} รูป (ที่เหลือรอซิงค์อัตโนมัติ)`
            );
          },
          onStatusText: (txt) => {
            if (uploadSeqRef.current !== currentUploadSeq) return;
            setStatusText(txt);
            if (txt.includes("กำลังลองใหม่")) {
              setShowSlowUploadActions(true);
            }
          },
        },
        { signal: controller.signal }
      );

      if (result.queuedOffline) {
        setQueuedOfflineNotice(true);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        return;
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "เกิดข้อผิดพลาดในการอัปโหลด กรุณาลองใหม่"
      );
    } finally {
      clearTimeout(slowTimer);
      if (uploadAbortRef.current === controller) {
        uploadAbortRef.current = null;
      }
      setUploading(false);
      setShowSlowUploadActions(false);
    }
  };

  const handleSaveToOfflineQueueNow = async () => {
    uploadSeqRef.current += 1;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    const payload = uploadPayloadRef.current;
    setUploading(false);
    setShowSlowUploadActions(false);
    if (payload) {
      await saveOfflineFullUpload(payload);
      uploadPayloadRef.current = null;
      setQueuedOfflineNotice(true);
    }
  };

  const handleCancelUploading = () => {
    uploadSeqRef.current += 1;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setUploading(false);
    setShowSlowUploadActions(false);
    setStatusText("");
  };

  const safeActiveIdx = Math.min(activeIndex, Math.max(0, photos.length - 1));
  const activePhoto = photos[safeActiveIdx] || null;
  const anyCompressing = photos.some((p) => p.compressing);
  const readyCount = photos.filter((p) => p.processed).length;

  return (
    <div className="w-full max-w-md mx-auto flex-1 flex flex-col px-4 py-3 sm:py-4 overflow-x-hidden">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        onChange={handleFilesSelected}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFilesSelected}
        className="hidden"
      />

      {photos.length === 0 ? (
        /* Camera Viewfinder / Terminal Capture Screen */
        <div className="flex-1 flex items-center justify-center overflow-y-auto overflow-x-hidden py-2">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFiles(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsDraggingFiles(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFiles(false);
              const dropped = Array.from(e.dataTransfer.files || []).filter(
                (f) => f.type.startsWith("image/")
              );
              if (dropped.length > 0) {
                void appendAndProcessFiles(dropped);
              }
            }}
            className="relative w-full max-w-full"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-4 rounded-3xl bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.18)_0%,transparent_72%)] blur-2xl"
            />

            <div
              className={`relative rounded-3xl border bg-[#070b13]/95 backdrop-blur-md p-5 sm:p-6 shadow-[0_24px_70px_rgba(0,0,0,0.92)] space-y-6 transition ${
                isDraggingFiles
                  ? "border-emerald-400 ring-2 ring-emerald-400/50 bg-emerald-950/25"
                  : "border-emerald-500/25"
              }`}
            >
              {/* Viewfinder 4 Corner Brackets */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-emerald-400/80 rounded-tl-md"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-emerald-400/80 rounded-tr-md"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-emerald-400/80 rounded-bl-md"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-emerald-400/80 rounded-br-md"
              />

              {/* Top Viewfinder HUD */}
              <div className="flex items-center justify-between px-2 pt-0.5 font-mono text-[10px] sm:text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>READY // GRAD_CAM</span>
                </span>
                <span className="rounded-md bg-white/[0.04] border border-white/10 px-2 py-0.5 text-slate-300">
                  MAX {MAX_BATCH_PHOTOS} PHOTOS
                </span>
              </div>

              {/* Center Shutter + Focus Ring */}
              <div className="relative py-3 flex flex-col items-center text-center space-y-4">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-10 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-emerald-500/15 to-transparent"
                />

                <button
                  type="button"
                  onClick={() => setShowCameraModal(true)}
                  aria-label="เปิดกล้องถ่ายรูป"
                  className="group relative rounded-full p-1.5 ring-2 ring-emerald-400/60 hover:ring-emerald-300 bg-[#070b13] shadow-[0_0_40px_rgba(16,185,129,0.28)] transition"
                >
                  <span className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden block bg-slate-900 group-active:scale-95 transition-transform">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/graduate-avatar.jpg"
                      alt={graduateName}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    />
                  </span>
                </button>

                <div className="space-y-1.5">
                  <p className="font-mono text-[11px] text-emerald-400">
                    &gt;_ ready_to_capture.sh
                  </p>
                  <h1 className="text-lg sm:text-2xl font-bold text-white tracking-tight">
                    ถ่ายรูปร่วมยินดีกับ {graduateName}
                  </h1>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isDraggingFiles
                      ? "ปล่อยรูปภาพที่นี่เพื่อเพิ่มลงในอัลบั้ม..."
                      : "แตะชัตเตอร์ด้านบนเพื่อเปิดกล้อง หรือเลือกจากคลังด้านล่าง"}
                  </p>
                </div>
              </div>

              {/* Bottom Camera Dock */}
              <div className="rounded-2xl border border-white/10 bg-[#0b1220]/90 p-2 flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => setShowCameraModal(true)}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 py-3 px-4 text-xs sm:text-sm font-semibold text-emerald-200 active:scale-[0.98] transition"
                >
                  <Camera className="w-4 h-4 shrink-0 text-emerald-300" />
                  <span>เปิดกล้องถ่ายรูป</span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-cyan-400/40 py-3 px-4 text-xs sm:text-sm font-medium text-slate-200 active:scale-[0.98] transition"
                >
                  <ImagePlus className="w-4 h-4 shrink-0 text-cyan-300" />
                  <span>เลือกจากคลัง ({MAX_BATCH_PHOTOS})</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Photo Preview + Details Form */
        <form
          onSubmit={handleSubmit}
          className="flex-1 flex flex-col gap-4 pb-6"
        >
          {/* Swipeable Story Carousel Preview Card (single clean box, floating corner pills) */}
          {activePhoto && (
            <div
              onTouchStart={handleCarouselTouchStart}
              onTouchEnd={handleCarouselTouchEnd}
              className="group/carousel shrink-0 relative rounded-2xl sm:rounded-3xl ring-1 ring-white/10 border-t border-white/20 bg-[#05070c] shadow-[0_8px_22px_rgba(0,0,0,0.45)] overflow-hidden h-[26dvh] min-h-[180px] max-h-[250px] flex items-center justify-center select-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePhoto.previewUrl}
                alt={`ภาพที่ ${safeActiveIdx + 1}`}
                onClick={() => setShowFullPreview(true)}
                className="w-full h-full object-contain cursor-zoom-in"
              />

              {/* Subtle bottom gradient only for pill legibility */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/55 to-transparent"
              />

              {/* Top-left Compression & Index Pill */}
              <div className="absolute top-2.5 left-2.5 z-10">
                {activePhoto.compressing ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 backdrop-blur-md ring-1 ring-white/15 px-2.5 py-1 text-[11px] text-slate-200">
                    <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
                    กำลังย่อ{photos.length > 1 ? ` ${safeActiveIdx + 1}/${photos.length}` : "..."}
                  </span>
                ) : activePhoto.processed ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 backdrop-blur-md ring-1 ring-emerald-500/35 px-2.5 py-1 text-[11px] text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    {photos.length > 1
                      ? `${safeActiveIdx + 1}/${photos.length} · `
                      : "พร้อมส่ง · "}
                    {formatBytes(activePhoto.processed.thumbSize)}
                  </span>
                ) : activePhoto.error ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-950/85 ring-1 ring-rose-500/40 px-2.5 py-1 text-[11px] text-rose-200">
                    {activePhoto.error}
                  </span>
                ) : null}
              </div>

              {/* Top-right Floating Actions (+ Add / Camera / Delete or Retake) */}
              <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
                {photos.length < MAX_BATCH_PHOTOS && !uploading && (
                  <>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      title="เพิ่มรูปจากอัลบั้ม"
                      className="inline-flex items-center gap-1 rounded-full bg-black/65 hover:bg-black/90 backdrop-blur-md ring-1 ring-white/15 text-slate-100 hover:text-emerald-300 px-2.5 py-1.5 text-[11px] font-medium transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>เพิ่ม</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCameraModal(true)}
                      aria-label="ถ่ายรูปเพิ่ม"
                      title="ถ่ายรูปเพิ่ม"
                      className="p-1.5 rounded-full bg-black/65 hover:bg-black/90 backdrop-blur-md ring-1 ring-white/15 text-emerald-400 transition"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {photos.length > 1 ? (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => handleRemovePhoto(activePhoto.id)}
                    aria-label="ลบรูปนี้"
                    title="ลบรูปนี้"
                    className="p-1.5 rounded-full bg-black/65 hover:bg-rose-500/90 backdrop-blur-md ring-1 ring-white/15 text-slate-200 hover:text-white transition disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resetForm}
                    disabled={uploading}
                    className="inline-flex items-center gap-1 rounded-full bg-black/65 hover:bg-black/90 backdrop-blur-md ring-1 ring-white/15 text-white text-[11px] px-2.5 py-1.5 transition disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>เปลี่ยนรูป</span>
                  </button>
                )}
              </div>

              {/* Left / Right Prev-Next Arrows for multi-photo */}
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveIndex(
                        (safeActiveIdx - 1 + photos.length) % photos.length
                      );
                    }}
                    aria-label="รูปก่อนหน้า"
                    className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/55 hover:bg-black/85 backdrop-blur-md ring-1 ring-white/15 text-white flex items-center justify-center sm:opacity-0 sm:group-hover/carousel:opacity-100 transition"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveIndex((safeActiveIdx + 1) % photos.length);
                    }}
                    aria-label="รูปถัดไป"
                    className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/55 hover:bg-black/85 backdrop-blur-md ring-1 ring-white/15 text-white flex items-center justify-center sm:opacity-0 sm:group-hover/carousel:opacity-100 transition"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}

              {/* Bottom-left Compact Save & Flip Pills */}
              <div className="absolute bottom-2.5 left-2.5 z-10 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleSaveOriginalLocally(activePhoto)}
                  title={`บันทึกรูปต้นฉบับ (${formatBytes(activePhoto.rawFile.size)})`}
                  className={`inline-flex items-center gap-1.5 rounded-full backdrop-blur-md px-2.5 py-1.5 text-[11px] font-medium transition ${
                    activePhoto.savedLocally
                      ? "bg-emerald-500/25 ring-1 ring-emerald-400/60 text-emerald-200"
                      : "bg-black/65 hover:bg-black/90 ring-1 ring-white/15 text-slate-200"
                  }`}
                >
                  {activePhoto.savedLocally ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>เซฟแล้ว</span>
                    </>
                  ) : (
                    <>
                      <ImageDown className="w-3.5 h-3.5 text-emerald-400" />
                      <span>เซฟต้นฉบับ</span>
                    </>
                  )}
                </button>

                {activePhoto.processed && (
                  <button
                    type="button"
                    disabled={flippingId === activePhoto.id || uploading}
                    onClick={() => void handleFlipPhoto(activePhoto)}
                    title="กลับด้านภาพซ้าย-ขวา"
                    className="inline-flex items-center gap-1 rounded-full bg-black/65 hover:bg-black/90 backdrop-blur-md ring-1 ring-white/15 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:text-cyan-300 disabled:opacity-50 transition"
                  >
                    {flippingId === activePhoto.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                    ) : (
                      <FlipHorizontal2 className="w-3.5 h-3.5 text-cyan-300" />
                    )}
                    <span>กลับด้าน</span>
                  </button>
                )}
              </div>

              {/* Bottom-center Pagination Dots */}
              {photos.length > 1 && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 rounded-full bg-black/55 backdrop-blur-md ring-1 ring-white/10 px-2 py-1 flex items-center gap-1.5">
                  {photos.map((item, idx) => (
                    <button
                      key={`dot-${item.id}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`ดูรูปที่ ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === safeActiveIdx
                          ? "w-4 bg-emerald-400"
                          : "w-1.5 bg-white/45 hover:bg-white/75"
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* Bottom-right Fullscreen 100% Preview Button */}
              <button
                type="button"
                onClick={() => setShowFullPreview(true)}
                aria-label="ดูภาพเต็มขนาด"
                title="ดูภาพเต็มขนาด 100%"
                className="absolute bottom-2.5 right-2.5 z-10 p-2 rounded-full bg-black/65 hover:bg-black/90 backdrop-blur-md ring-1 ring-white/15 text-white/90 transition"
              >
                <SearchSparkles className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Frame / Stamp Preset Picker */}
          {photos.length > 0 && (
            <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 pr-1">
                <SquareDashed className="w-3.5 h-3.5 text-emerald-400" />
                <span>กรอบ:</span>
              </span>
              {PHOTO_FRAME_OPTIONS.map((opt) => {
                const active = selectedFrame === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={uploading}
                    onClick={() => void handleSelectFrame(opt.id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium border transition disabled:opacity-50 ${
                      active
                        ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-200 shadow-sm shadow-emerald-500/15"
                        : "bg-[#0d1422] border-white/10 text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {opt.badge && (
                      <span className="font-mono text-[10px] text-emerald-400">
                        {opt.badge}
                      </span>
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Form Details Box */}
          <div className="relative z-10 space-y-4 rounded-2xl sm:rounded-3xl ring-1 ring-white/10 border-t border-white/15 bg-[#0d1422] p-4 sm:p-5 shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-200">
                  ชื่อ / ชื่อเล่น <span className="text-rose-400">*</span>
                </label>
                <span
                  className={`font-mono text-[10px] ${
                    guestName.length >= MAX_GUEST_NAME_LENGTH
                      ? "text-amber-400"
                      : "text-slate-500"
                  }`}
                >
                  {guestName.length}/{MAX_GUEST_NAME_LENGTH}
                </span>
              </div>
              <LimitedInput
                key={nameHydrated ? "hydrated" : "init"}
                type="text"
                required
                disabled={uploading}
                maxLength={MAX_GUEST_NAME_LENGTH}
                defaultValue={guestName}
                onValueChange={setGuestName}
                placeholder="เช่น ต้นคุง CSTU ..."
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                ความสัมพันธ์
              </label>
              <RelationDropdown
                options={relationOptions}
                value={relationTag}
                onChange={setRelationTag}
                disabled={uploading}
              />
              {relationTag === "Other" && (
                <LimitedInput
                  type="text"
                  disabled={uploading}
                  maxLength={MAX_RELATION_TAG_LENGTH}
                  defaultValue={customRelationTag}
                  onValueChange={setCustomRelationTag}
                  placeholder="ระบุความสัมพันธ์เพิ่มเติม (ไม่บังคับ)"
                  className="mt-2.5 w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50 transition"
                />
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-200">
                  คำอวยพร
                </label>
                <span
                  className={`font-mono text-[10px] ${
                    message.length >= MAX_MESSAGE_LENGTH
                      ? "text-amber-400"
                      : "text-slate-500"
                  }`}
                >
                  {message.length}/{MAX_MESSAGE_LENGTH}
                </span>
              </div>
              <LimitedTextarea
                rows={3}
                disabled={uploading}
                maxLength={MAX_MESSAGE_LENGTH}
                defaultValue={message}
                onValueChange={setMessage}
                placeholder="เขียนคำอวยพรสั้นๆ ให้บัณฑิต TonKung ..."
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50 transition resize-none"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {queuedOfflineNotice && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-3">
                <div className="flex items-start gap-2.5 text-amber-200 text-xs">
                  <WifiOff className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      บันทึกเข้าคิวออฟไลน์เรียบร้อย ({readyCount} รูป)
                    </p>
                    <p className="text-amber-200/80">
                      ระบบจะอัปโหลดขึ้นบอร์ดให้อัตโนมัติทันทีที่มีสัญญาณ
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="flex-1 rounded-xl border border-amber-500/40 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 transition"
                  >
                    ถ่ายรูปเพิ่ม
                  </button>
                  <Link
                    href="/"
                    className="flex-1 text-center rounded-xl bg-amber-400 text-slate-950 py-2 text-xs font-semibold hover:bg-amber-300 transition"
                  >
                    กลับแกลเลอรี
                  </Link>
                </div>
              </div>
            )}

          </div>

          {!queuedOfflineNotice && (
            <button
              type="submit"
              disabled={
                uploading ||
                anyCompressing ||
                readyCount === 0 ||
                cooldownSec > 0
              }
              className="shrink-0 w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] text-slate-950 font-bold py-3.5 px-5 text-sm sm:text-base shadow-lg shadow-emerald-500/25 transition"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  กำลังอัปโหลด...
                </>
              ) : cooldownSec > 0 ? (
                <span>รอ {cooldownSec} วินาที</span>
              ) : readyCount > 1 ? (
                <span>ส่งคำอวยพร ({readyCount} รูป)</span>
              ) : (
                <span>ส่งคำอวยพร</span>
              )}
            </button>
          )}
        </form>
      )}

      {showUploadModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="กำลังอัปโหลดรูปภาพและคำอวยพร"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/82 backdrop-blur-md"
        >
          <div className="w-full max-w-xs sm:max-w-sm rounded-3xl ring-1 ring-white/15 border-t border-white/25 bg-[#0d1422] p-6 text-center shadow-[0_24px_70px_rgba(0,0,0,0.92)] space-y-4 animate-slide-up">
            <div className="mx-auto w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
            </div>

            <div className="space-y-1">
              <h2 className="text-sm sm:text-base font-bold text-white">
                กำลังส่งความทรงจำขึ้นบอร์ด
              </h2>
              <p className="text-xs text-emerald-300 min-h-[1rem]">
                {statusText || "กำลังอัปโหลด..."}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-200"
                  style={{ width: `${stage1Progress}%` }}
                />
              </div>
              <p className="font-mono text-[11px] text-slate-400">
                {stage1Progress}% • กรุณารอสักครู่ อย่าเพิ่งปิดหน้านี้
              </p>
            </div>

            {showSlowUploadActions && (
              <div className="pt-2 border-t border-white/10 space-y-2">
                <p className="text-[11px] text-amber-300">
                  สัญญาณอินเทอร์เน็ตช้า สามารถเก็บเข้าคิวออฟไลน์แล้วค่อยซิงค์อัตโนมัติได้
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCancelUploading}
                    className="flex-1 rounded-xl border border-white/10 py-2 text-xs text-slate-300 hover:bg-white/[0.06] transition"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveToOfflineQueueNow()}
                    className="flex-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold py-2 text-xs transition"
                  >
                    เก็บเข้าคิวออฟไลน์
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showFullPreview && activePhoto && (
        <FullscreenImageModal
          src={activePhoto.previewUrl}
          alt="ภาพตัวอย่างขนาดเต็ม"
          title="ดูภาพก่อนอัปโหลด (100%)"
          onClose={() => setShowFullPreview(false)}
        />
      )}

      {publishedEntry && (
        <CongratsPopupTemplate
          entry={publishedEntry}
          localPreviewUrl={publishedPreviewUrl}
          originalFile={publishedOriginalBlob}
          stage2Progress={stage2Progress}
          stage2Done={stage2Done}
          stage2Notice={stage2Notice}
          onTakeAnother={resetForm}
        />
      )}
      {showCameraModal && (
        <InAppCameraModal
          onCapture={(file) => {
            setShowCameraModal(false);
            void appendAndProcessFiles([file]);
          }}
          onClose={() => setShowCameraModal(false)}
          onFallbackNativeCamera={() => cameraInputRef.current?.click()}
        />
      )}
    </div>
  );
}
