"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut, RotateCcw, X, Loader2 } from "lucide-react";
import { SafeImage } from "./SafeImage";

const MIN_SCALE = 1;
const MAX_SCALE = 4;

interface ZoomableImageViewportProps {
  src: string;
  alt: string;
  scale: number;
  onScaleChange: (next: number) => void;
  maxHeightClass?: string;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
}

export function ZoomableImageViewport({
  src,
  alt,
  scale,
  onScaleChange,
  maxHeightClass = "max-h-[54dvh]",
  onSwipeLeft,
  onSwipeRight,
}: ZoomableImageViewportProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isInteracting, setIsInteracting] = useState(false);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const mouseDragStart = useRef<{ x: number; y: number } | null>(null);
  const touchPanStart = useRef<{ x: number; y: number } | null>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartScale = useRef<number>(1);
  const lastTapTime = useRef<number>(0);
  const scaleRef = useRef(scale);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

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

  // Reset pan offset when external controls reset scale to 1
  useEffect(() => {
    if (scale <= 1) {
      const t = setTimeout(() => setOffset({ x: 0, y: 0 }), 0);
      return () => clearTimeout(t);
    }
  }, [scale]);

  const toggleDoubleTapZoom = useCallback(
    (clientX?: number, clientY?: number) => {
      setIsInteracting(false);
      if (scaleRef.current > 1.2) {
        onScaleChange(1);
        setOffset({ x: 0, y: 0 });
        return;
      }

      const nextScale = 2.4;
      const rect = viewportRef.current?.getBoundingClientRect();
      onScaleChange(nextScale);
      if (rect && clientX !== undefined && clientY !== undefined) {
        const dx = rect.left + rect.width / 2 - clientX;
        const dy = rect.top + rect.height / 2 - clientY;
        setOffset(clampOffset(dx * 0.9, dy * 0.9, nextScale));
      } else {
        setOffset({ x: 0, y: 0 });
      }
    },
    [clampOffset, onScaleChange]
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      const next = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, Number((scaleRef.current + delta).toFixed(2)))
      );
      onScaleChange(next);
      setOffset((cur) => clampOffset(cur.x, cur.y, next));
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [clampOffset, onScaleChange]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!mouseDragStart.current) return;
      const rawX = e.clientX - mouseDragStart.current.x;
      const rawY = e.clientY - mouseDragStart.current.y;
      setOffset(clampOffset(rawX, rawY, scaleRef.current));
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
  }, [clampOffset]);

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
      swipeStart.current = null;
      pinchStartDist.current = getTouchDistance(e.touches);
      pinchStartScale.current = scaleRef.current;
      return;
    }

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const now = Date.now();
      if (now - lastTapTime.current < 280) {
        lastTapTime.current = 0;
        touchPanStart.current = null;
        swipeStart.current = null;
        toggleDoubleTapZoom(touch.clientX, touch.clientY);
        return;
      }
      lastTapTime.current = now;

      if (scaleRef.current > 1) {
        setIsInteracting(true);
        swipeStart.current = null;
        touchPanStart.current = {
          x: touch.clientX - offset.x,
          y: touch.clientY - offset.y,
        };
      } else {
        swipeStart.current = { x: touch.clientX, y: touch.clientY };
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
      onScaleChange(next);
      setOffset((prev) => clampOffset(prev.x, prev.y, next));
      return;
    }

    if (e.touches.length === 1 && touchPanStart.current && scaleRef.current > 1) {
      const touch = e.touches[0];
      const rawX = touch.clientX - touchPanStart.current.x;
      const rawY = touch.clientY - touchPanStart.current.y;
      setOffset(clampOffset(rawX, rawY, scaleRef.current));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchStartDist.current = null;
    }
    if (e.touches.length === 0) {
      if (
        swipeStart.current &&
        scaleRef.current <= 1 &&
        e.changedTouches.length === 1
      ) {
        const t = e.changedTouches[0];
        const dx = t.clientX - swipeStart.current.x;
        const dy = t.clientY - swipeStart.current.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0) onSwipeLeft?.();
          else onSwipeRight?.();
        }
      }
      swipeStart.current = null;
      touchPanStart.current = null;
      setIsInteracting(false);
    } else if (e.touches.length === 1 && scaleRef.current > 1) {
      const touch = e.touches[0];
      touchPanStart.current = {
        x: touch.clientX - offset.x,
        y: touch.clientY - offset.y,
      };
    }
  };

  return (
    <div
      ref={viewportRef}
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onDoubleClick={(e) => toggleDoubleTapZoom(e.clientX, e.clientY)}
      className={`relative flex-1 min-h-[260px] bg-black flex items-center justify-center overflow-hidden select-none touch-none ${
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
          src={src}
          alt={alt}
          draggable={false}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setLoadedSrc(src)}
          className={`${maxHeightClass} max-w-full w-auto object-contain`}
        />
      </div>

      {loadedSrc !== src && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-black/70 backdrop-blur-md ring-1 ring-white/15 px-3.5 py-2 text-xs text-slate-200 shadow-lg">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            <span>กำลังโหลดภาพ...</span>
          </div>
        </div>
      )}

      <span className="pointer-events-none absolute bottom-2.5 right-3 rounded-full bg-black/60 px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
        {scale > 1
          ? `${Math.round(scale * 100)}%`
          : "จีบนิ้วเพื่อซูมเข้า - ออก"}
      </span>
    </div>
  );
}

export function FullscreenImageModal({
  src,
  alt,
  title = "ดูภาพเต็มขนาด",
  onClose,
}: {
  src: string;
  alt: string;
  title?: string;
  onClose: () => void;
}) {
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#090d16]/90"
      >
        <span className="text-sm font-semibold text-white truncate">
          {title}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(MIN_SCALE, s - 0.5))}
            disabled={scale <= MIN_SCALE}
            aria-label="ซูมออก"
            className="p-2 rounded-full text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-30 transition"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(MAX_SCALE, s + 0.5))}
            disabled={scale >= MAX_SCALE}
            aria-label="ซูมเข้า"
            className="p-2 rounded-full text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-30 transition"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          {scale > 1 && (
            <button
              type="button"
              onClick={() => setScale(1)}
              aria-label="รีเซ็ตการซูม"
              className="p-2 rounded-full text-emerald-400 hover:bg-white/10 transition"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="p-2 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition ml-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className="flex-1 flex flex-col min-h-0"
      >
        <ZoomableImageViewport
          src={src}
          alt={alt}
          scale={scale}
          onScaleChange={setScale}
          maxHeightClass="max-h-[85dvh]"
        />
      </div>
    </div>
  );
}
