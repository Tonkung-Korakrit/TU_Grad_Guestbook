"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  Heart,
  Share2,
  Download,
  Check,
  Loader2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  User,
} from "lucide-react";
import type { GuestbookEntry } from "@/types/database";
import { shareGuestbookEntry } from "@/lib/shareHelper";
import { triggerDownload } from "@/lib/imageProcessor";
import { SafeImage } from "@/components/ui/SafeImage";

interface PhotoModalProps {
  entry: GuestbookEntry;
  liked: boolean;
  onToggleLike: (id: string) => void;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

function formatThaiDateTime(isoString: string): string {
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
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isInteracting, setIsInteracting] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const mouseDragStart = useRef<{ x: number; y: number } | null>(null);
  const touchPanStart = useRef<{ x: number; y: number } | null>(null);
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartScale = useRef<number>(1);
  const lastTapTime = useRef<number>(0);

  const clampOffset = useCallback(
    (x: number, y: number, targetScale: number) => {
      if (targetScale <= 1) return { x: 0, y: 0 };
      const rect = viewportRef.current?.getBoundingClientRect();
      const maxX = rect ? ((targetScale - 1) * rect.width) / 2 : 240;
      const maxY = rect ? ((targetScale - 1) * rect.height) / 2 : 240;
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    []
  );

  const applyZoom = useCallback(
    (nextScale: number) => {
      const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
      setScale(clamped);
      setOffset((prev) => clampOffset(prev.x, prev.y, clamped));
    },
    [clampOffset]
  );

  const resetZoom = useCallback(() => {
    setIsInteracting(false);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const toggleDoubleTapZoom = useCallback(
    (clientX?: number, clientY?: number) => {
      setIsInteracting(false);
      if (scale > 1.2) {
        resetZoom();
        return;
      }

      const nextScale = 2.4;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect && clientX !== undefined && clientY !== undefined) {
        const dx = rect.left + rect.width / 2 - clientX;
        const dy = rect.top + rect.height / 2 - clientY;
        setScale(nextScale);
        setOffset(clampOffset(dx * 0.9, dy * 0.9, nextScale));
      } else {
        setScale(nextScale);
        setOffset({ x: 0, y: 0 });
      }
    },
    [clampOffset, resetZoom, scale]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Non-passive wheel listener for smooth desktop zoom without page scroll
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setScale((prev) => {
        const next = Math.min(
          MAX_SCALE,
          Math.max(MIN_SCALE, Number((prev + delta).toFixed(2)))
        );
        setOffset((cur) => clampOffset(cur.x, cur.y, next));
        return next;
      });
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [clampOffset]);

  // Desktop mouse drag panning
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!mouseDragStart.current) return;
      const rawX = e.clientX - mouseDragStart.current.x;
      const rawY = e.clientY - mouseDragStart.current.y;
      setOffset(clampOffset(rawX, rawY, scale));
    };

    const onMouseUp = () => {
      if (mouseDragStart.current) {
        mouseDragStart.current = null;
        setIsInteracting(false);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [clampOffset, scale]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale <= 1) return;
    e.preventDefault();
    setIsInteracting(true);
    mouseDragStart.current = {
      x: e.clientX - offset.x,
      y: e.clientY - offset.y,
    };
  };

  const getTouchDistance = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      setIsInteracting(true);
      touchPanStart.current = null;
      pinchStartDist.current = getTouchDistance(e.touches);
      pinchStartScale.current = scale;
      return;
    }

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const now = Date.now();
      if (now - lastTapTime.current < 280) {
        lastTapTime.current = 0;
        touchPanStart.current = null;
        toggleDoubleTapZoom(touch.clientX, touch.clientY);
        return;
      }
      lastTapTime.current = now;

      if (scale > 1) {
        setIsInteracting(true);
        touchPanStart.current = {
          x: touch.clientX - offset.x,
          y: touch.clientY - offset.y,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDist.current) {
      const currentDist = getTouchDistance(e.touches);
      const ratio = currentDist / pinchStartDist.current;
      const next = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, pinchStartScale.current * ratio)
      );
      setScale(next);
      setOffset((prev) => clampOffset(prev.x, prev.y, next));
      return;
    }

    if (e.touches.length === 1 && touchPanStart.current && scale > 1) {
      const touch = e.touches[0];
      const rawX = touch.clientX - touchPanStart.current.x;
      const rawY = touch.clientY - touchPanStart.current.y;
      setOffset(clampOffset(rawX, rawY, scale));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchStartDist.current = null;
    }
    if (e.touches.length === 0) {
      touchPanStart.current = null;
      setIsInteracting(false);
    } else if (e.touches.length === 1 && scale > 1) {
      const touch = e.touches[0];
      touchPanStart.current = {
        x: touch.clientX - offset.x,
        y: touch.clientY - offset.y,
      };
    }
  };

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
      const url = entry.original_image_url || entry.thumb_image_url;
      await triggerDownload(url, `congrats-${safeName}-HD.jpg`);
    } finally {
      setDownloading(false);
    }
  };

  const formattedTime = formatThaiDateTime(entry.created_at);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/90 backdrop-blur-md"
    >
      {/* Instagram-style Post Card */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[94dvh] rounded-3xl bg-[#0d131f] border border-white/10 shadow-[0_24px_70px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col animate-slide-up"
      >
        {/* IG-style Post Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#090d16]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-sm sm:text-base text-white truncate">
                  {entry.guest_name}
                </h2>
                {entry.relation_tag && (
                  <span className="shrink-0 font-mono text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-emerald-300">
                    {entry.relation_tag}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {formattedTime}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => applyZoom(scale - 0.5)}
              disabled={scale <= MIN_SCALE}
              aria-label="ซูมออก"
              className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-30 transition"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyZoom(scale + 0.5)}
              disabled={scale >= MAX_SCALE}
              aria-label="ซูมเข้า"
              className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-30 transition"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            {scale > 1 && (
              <button
                type="button"
                onClick={resetZoom}
                aria-label="รีเซ็ตการซูม"
                className="p-1.5 rounded-full text-emerald-400 hover:bg-white/10 transition"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* IG-style Photo Viewport with Smooth Pinch / Double-Tap / Pan Zoom */}
        <div
          ref={viewportRef}
          onMouseDown={handleMouseDown}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onDoubleClick={(e) => toggleDoubleTapZoom(e.clientX, e.clientY)}
          className={`relative flex-1 min-h-[260px] max-h-[54dvh] bg-black flex items-center justify-center overflow-hidden select-none touch-none ${
            scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
          }`}
        >
          <div
            className={
              isInteracting
                ? "will-change-transform"
                : "transition-transform duration-200 ease-out will-change-transform"
            }
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            }}
          >
            <SafeImage
              src={entry.original_image_url || entry.thumb_image_url}
              alt={`รูปภาพจาก ${entry.guest_name}`}
              draggable={false}
              className="max-h-[54dvh] max-w-full w-auto object-contain"
            />
          </div>

          <span className="pointer-events-none absolute bottom-2.5 right-3 rounded-full bg-black/60 px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
            {scale > 1
              ? `${Math.round(scale * 100)}%`
              : "จีบนิ้ว / แตะ 2 ครั้งเพื่อซูม"}
          </span>
        </div>

        {/* IG-style Caption + Large Icon-Only Tinder-style Circular Buttons */}
        <div className="px-5 py-4 space-y-4 bg-[#0d131f] border-t border-white/10">
          {entry.message && (
            <p className="text-sm text-slate-100 leading-relaxed text-center">
              {entry.message}
            </p>
          )}

          {/* Large Icon-Only Circular Action Buttons */}
          <div className="flex items-center justify-center gap-6 py-1">
            <button
              type="button"
              onClick={handleShare}
              aria-label="แชร์รูป"
              title={copied ? "คัดลอกแล้ว" : "แชร์"}
              className="w-16 h-16 rounded-full bg-white/5 hover:bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 flex items-center justify-center shadow-lg active:scale-95 transition"
            >
              {copied ? (
                <Check className="w-7 h-7 text-emerald-400" />
              ) : (
                <Share2 className="w-7 h-7" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onToggleLike(entry.id)}
              aria-label="ถูกใจ"
              title="ถูกใจ"
              className={`relative w-[72px] h-[72px] rounded-full flex items-center justify-center shadow-xl active:scale-95 transition ${
                liked
                  ? "bg-rose-500 border border-rose-300/60 text-white shadow-rose-500/30"
                  : "bg-white/5 hover:bg-rose-500/15 border border-rose-400/50 text-rose-400"
              }`}
            >
              <Heart className={`w-8 h-8 ${liked ? "fill-white" : ""}`} />
              <span
                className={`absolute -top-1 -right-1 min-w-[26px] h-[26px] px-1.5 rounded-full font-mono text-xs font-bold flex items-center justify-center shadow ${
                  liked
                    ? "bg-white text-rose-600"
                    : "bg-rose-500 text-white"
                }`}
              >
                {entry.likes_count}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadHD}
              disabled={downloading}
              aria-label="ดาวน์โหลดรูป"
              title="ดาวน์โหลด"
              className="w-16 h-16 rounded-full bg-white/5 hover:bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 flex items-center justify-center shadow-lg active:scale-95 disabled:opacity-60 transition"
            >
              {downloading ? (
                <Loader2 className="w-7 h-7 animate-spin" />
              ) : (
                <Download className="w-7 h-7" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
