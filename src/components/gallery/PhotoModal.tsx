"use client";

import { useCallback, useEffect, useState } from "react";
import {
  X,
  Heart,
  Send,
  ImageDown,
  Check,
  Loader2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  MessageSquareQuote,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { GuestbookEntry } from "@/types/database";
import { shareGuestbookEntry } from "@/lib/shareHelper";
import { triggerDownload } from "@/lib/imageProcessor";
import { retryFetch } from "@/lib/retryFetch";
import { getClientFingerprint } from "@/lib/clientFingerprint";
import { getPendingUploads } from "@/lib/offlineQueue";
import { getEntryMediaItems } from "@/lib/mediaHelpers";
import {
  formatRelationTagDisplay,
  getRelationBadgeColorClass,
} from "@/lib/relationHelpers";
import { ZoomableImageViewport } from "@/components/ui/ZoomableImageViewer";
import { AnimalAvatar } from "@/components/ui/AnimalAvatar";
import { FloatingGlassChat } from "./FloatingGlassChat";
import { formatSmartWrap } from "@/lib/smartWrap";

interface PhotoModalProps {
  entry: GuestbookEntry;
  liked: boolean;
  onToggleLike: (id: string) => void;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

export function formatThaiDateTime(isoString: string): string {
  const date = new Date(isoString);
  const datePart = date.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "2-digit",
  });
  const timePart = date.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${datePart} · ${timePart} น.`;
}

export function PhotoModal({
  entry,
  liked,
  onToggleLike,
  onClose,
}: PhotoModalProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [scale, setScale] = useState(1);
  const [mediaIndex, setMediaIndex] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [replyCount, setReplyCount] = useState<number>(0);

  const mediaItems = getEntryMediaItems(entry);
  const safeMediaIndex = Math.min(mediaIndex, Math.max(0, mediaItems.length - 1));
  const activeMedia = mediaItems[safeMediaIndex];

  const goToMedia = useCallback(
    (nextIdx: number) => {
      if (mediaItems.length <= 1) return;
      setScale(1);
      setMediaIndex((nextIdx + mediaItems.length) % mediaItems.length);
    },
    [mediaItems.length]
  );

  useEffect(() => {
    let active = true;
    const fp = getClientFingerprint();

    const loadInitialCount = async () => {
      const pending = (await getPendingUploads()).filter(
        (p) => p.stage === "reply" && p.entryId === entry.id
      ).length;

      let serverCount = 0;
      try {
        if (typeof navigator === "undefined" || navigator.onLine) {
          const res = await retryFetch(
            `/api/entries/${encodeURIComponent(entry.id)}/replies`,
            { headers: { "x-client-fingerprint": fp } },
            { maxRetries: 2, baseDelayMs: 700, timeoutMs: 10_000 }
          );
          if (res.ok) {
            const data = (await res.json()) as { replies?: unknown[] };
            if (Array.isArray(data?.replies)) {
              serverCount = data.replies.length;
            }
          }
        }
      } catch {
        // fallback to cached count
      }

      if (serverCount === 0) {
        try {
          const raw = localStorage.getItem(
            `grad_guestbook_replies_cache_${entry.id}`
          );
          if (raw) {
            const parsed = JSON.parse(raw) as unknown[];
            if (Array.isArray(parsed)) serverCount = parsed.length;
          }
        } catch {
          // ignore
        }
      }

      if (active) {
        setReplyCount(serverCount + pending);
      }
    };

    void loadInitialCount();
    return () => {
      active = false;
    };
  }, [entry.id]);

  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overscrollBehavior = "none";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (mediaItems.length > 1) {
        if (e.key === "ArrowLeft") goToMedia(safeMediaIndex - 1);
        else if (e.key === "ArrowRight") goToMedia(safeMediaIndex + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, goToMedia, mediaItems.length, safeMediaIndex]);

  const handleShare = async () => {
    const res = await shareGuestbookEntry(entry);
    if (res === "copied") {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadHD = async () => {
    setDownloading(true);
    try {
      const safeName = entry.guest_name.replace(/[^a-zA-Z0-9ก-๙_-]/g, "_");
      const url = activeMedia.original_image_url || activeMedia.thumb_image_url;
      const suffix =
        mediaItems.length > 1 ? `-p${safeMediaIndex + 1}-HD` : "-HD";
      await triggerDownload(url, `congrats-${safeName}${suffix}.jpg`);
    } finally {
      setDownloading(false);
    }
  };

  const formattedTime = formatThaiDateTime(entry.created_at);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/90 backdrop-blur-md overflow-hidden overscroll-none touch-none"
    >
      {/* Minimal IG-style Post Modal */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg md:max-w-xl max-h-[92dvh] rounded-2xl sm:rounded-3xl bg-[#0b101b] ring-1 ring-white/10 shadow-[0_28px_80px_rgba(0,0,0,0.95)] overflow-hidden overscroll-none flex flex-col animate-slide-up"
      >
        {/* IG-style Header (matches home page card) */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.07] bg-[#090d16] touch-none">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <AnimalAvatar
              seed={entry.author_avatar_seed || entry.id}
              alt={entry.guest_name}
              className="w-8 h-8 sm:w-9 sm:h-9"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                <h2 className="min-w-0 truncate font-bold text-sm sm:text-base text-white leading-snug">
                  {entry.guest_name}
                </h2>
                {entry.relation_tag && (
                  <span
                    className={`shrink-0 max-w-[125px] sm:max-w-[175px] truncate font-mono text-[10px] px-2 py-0.5 rounded-full ${getRelationBadgeColorClass(
                      entry.relation_tag
                    )}`}
                  >
                    {formatRelationTagDisplay(entry.relation_tag)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 leading-tight mt-0.5">
                {formattedTime}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(MIN_SCALE, s - 0.5))}
              disabled={scale <= MIN_SCALE}
              aria-label="ซูมออก"
              title="ซูมออก"
              className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(MAX_SCALE, s + 0.5))}
              disabled={scale >= MAX_SCALE}
              aria-label="ซูมเข้า"
              title="ซูมเข้า"
              className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            {scale > 1 && (
              <button
                type="button"
                onClick={() => setScale(1)}
                aria-label="รีเซ็ตการซูม"
                title="รีเซ็ตการซูม"
                className="p-1.5 rounded-full text-slate-200 hover:text-white hover:bg-white/10 transition"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              title="ปิด (Esc)"
              className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition ml-0.5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Zoomable HD Album Area + Swipe + Transparent PC Arrows + Optional Floating Glass Memory Chat */}
        <div className="group/modalimg relative flex-1 min-h-0 flex flex-col overflow-hidden bg-black">
          <ZoomableImageViewport
            key={`${entry.id}-${safeMediaIndex}`}
            src={activeMedia.original_image_url || activeMedia.thumb_image_url}
            alt={`รูปภาพจาก ${entry.guest_name} (${safeMediaIndex + 1}/${mediaItems.length})`}
            scale={scale}
            onScaleChange={setScale}
            maxHeightClass="max-h-[58dvh]"
            onSwipeLeft={() => goToMedia(safeMediaIndex + 1)}
            onSwipeRight={() => goToMedia(safeMediaIndex - 1)}
          />

          {/* Album counter badge & transparent hover arrows (PC only) + pagination dots */}
          {mediaItems.length > 1 && !chatOpen && (
            <>
              <span className="pointer-events-none absolute top-2.5 right-3 z-10 rounded-full bg-black/50 backdrop-blur-md ring-1 ring-white/15 px-2.5 py-0.5 font-mono text-[11px] text-white">
                {safeMediaIndex + 1}/{mediaItems.length}
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToMedia(safeMediaIndex - 1);
                }}
                aria-label="รูปก่อนหน้าในอัลบั้ม"
                className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 z-10 p-2 text-white/80 hover:text-white opacity-0 group-hover/modalimg:opacity-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] transition"
              >
                <ChevronLeft className="w-7 h-7" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToMedia(safeMediaIndex + 1);
                }}
                aria-label="รูปถัดไปในอัลบั้ม"
                className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 z-10 p-2 text-white/80 hover:text-white opacity-0 group-hover/modalimg:opacity-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] transition"
              >
                <ChevronRight className="w-7 h-7" />
              </button>

              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 rounded-full bg-black/45 backdrop-blur-md px-2 py-1 flex items-center gap-1.5">
                {mediaItems.map((_, idx) => (
                  <button
                    key={`modal-dot-${idx}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goToMedia(idx);
                    }}
                    aria-label={`ดูรูปที่ ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === safeMediaIndex
                        ? "w-4 bg-white"
                        : "w-1.5 bg-white/45 hover:bg-white/75"
                    }`}
                  />
                ))}
              </div>
            </>
          )}

          {chatOpen && (
            <FloatingGlassChat
              entry={entry}
              onReplyCountChange={setReplyCount}
              onClose={() => setChatOpen(false)}
            />
          )}
        </div>

        {/* Minimal IG Footer: Monochrome Icon Actions + Description Caption */}
        <div className="shrink-0 bg-[#0b101b] border-t border-white/[0.07] px-4 py-3 space-y-2">
          {/* Minimal Monochrome Icon Row (Like · Chat · Share · Download) */}
          <div className="flex items-center gap-4 touch-none">
            <button
              type="button"
              onClick={() => onToggleLike(entry.id)}
              aria-label="ถูกใจ"
              title="ถูกใจ"
              className="inline-flex items-center gap-1.5 py-1 text-slate-200 hover:text-white active:scale-95 transition"
            >
              <Heart
                className={`w-[22px] h-[22px] transition ${
                  liked ? "fill-white text-white" : "text-slate-200"
                }`}
              />
              {entry.likes_count > 0 && (
                <span className="font-mono text-xs font-medium text-slate-300">
                  {entry.likes_count}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setChatOpen((open) => {
                  const next = !open;
                  if (next) setScale(1);
                  return next;
                });
              }}
              aria-label="เปิด/ปิดแชทคำอวยพร"
              title={chatOpen ? "ซ่อนแชท" : "เปิดแชท / ตอบกลับ"}
              className={`inline-flex items-center gap-1.5 py-1 active:scale-95 transition ${
                chatOpen
                  ? "text-amber-300"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <MessageSquareQuote className="w-[22px] h-[22px]" />
              {replyCount > 0 && (
                <span className="font-mono text-xs font-medium">
                  {replyCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label="แชร์รูป"
              title={copied ? "คัดลอกแล้ว" : "แชร์"}
              className="inline-flex items-center gap-1.5 py-1 text-slate-200 hover:text-white active:scale-95 transition"
            >
              {copied ? (
                <>
                  <Check className="w-[22px] h-[22px] text-white" />
                  <span className="text-[11px] text-slate-300">คัดลอกแล้ว</span>
                </>
              ) : (
                <Send className="w-[21px] h-[21px]" />
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadHD}
              disabled={downloading}
              aria-label="ดาวน์โหลดรูป HD"
              title="ดาวน์โหลดรูป HD"
              className="inline-flex items-center py-1 text-slate-200 hover:text-white active:scale-95 disabled:opacity-40 transition"
            >
              {downloading ? (
                <Loader2 className="w-[22px] h-[22px] animate-spin" />
              ) : (
                <ImageDown className="w-[22px] h-[22px]" />
              )}
            </button>
          </div>

          {/* IG-style Description Caption (hidden while Floating Chat is open so text doesn't duplicate) */}
          {!chatOpen && entry.message && (
            <div className="max-h-[18dvh] overflow-y-auto overscroll-contain touch-pan-y pr-1">
              <p className="text-sm text-slate-200 leading-[1.7] whitespace-pre-wrap [overflow-wrap:anywhere] text-pretty">
                <span className="font-semibold text-white">
                  {entry.guest_name}
                </span>{" "}
                <span className="text-slate-400 font-mono text-xs mr-1">
                  Said:
                </span>
                <span>{formatSmartWrap(entry.message)}</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
