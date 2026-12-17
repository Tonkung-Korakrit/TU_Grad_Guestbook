"use client";

import { useEffect, useRef, useState } from "react";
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
  const [isDragging, setIsDragging] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const applyZoom = (nextScale: number) => {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
    setScale(clamped);
    if (clamped <= 1) {
      setOffset({ x: 0, y: 0 });
    }
  };

  const toggleDoubleTapZoom = () => {
    if (scale > 1.2) {
      resetZoom();
    } else {
      setScale(2.2);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.3 : -0.3;
    applyZoom(Number((scale + delta).toFixed(2)));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (scale <= 1) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX - offset.x,
      y: e.clientY - offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || !dragStartRef.current || scale <= 1) return;
    const maxPan = (scale - 1) * 180;
    const nextX = Math.max(
      -maxPan,
      Math.min(maxPan, e.clientX - dragStartRef.current.x)
    );
    const nextY = Math.max(
      -maxPan,
      Math.min(maxPan, e.clientY - dragStartRef.current.y)
    );
    setOffset({ x: nextX, y: nextY });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const getTouchDistance = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDistance(e.touches);
      pinchStartScaleRef.current = scale;
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        toggleDoubleTapZoom();
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const currentDist = getTouchDistance(e.touches);
      const ratio = currentDist / pinchStartDistRef.current;
      applyZoom(Number((pinchStartScaleRef.current * ratio).toFixed(2)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchStartDistRef.current = null;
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

        {/* IG-style Photo Viewport with Pinch / Double-Tap / Pan Zoom */}
        <div
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onDoubleClick={toggleDoubleTapZoom}
          className={`relative flex-1 min-h-[260px] max-h-[54dvh] bg-black flex items-center justify-center overflow-hidden select-none ${
            scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
          }`}
          style={{ touchAction: scale > 1 ? "none" : "pinch-zoom" }}
        >
          <div
            className={
              isDragging ? "" : "transition-transform duration-200 ease-out"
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
