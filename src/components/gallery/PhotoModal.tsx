"use client";

import { useEffect, useState } from "react";
import {
  X,
  Heart,
  Share2,
  Download,
  Check,
  Sparkles,
  Clock,
  Loader2,
} from "lucide-react";
import type { GuestbookEntry } from "@/types/database";
import { shareGuestbookEntry } from "@/lib/shareHelper";
import { triggerDownload } from "@/lib/imageProcessor";

interface PhotoModalProps {
  entry: GuestbookEntry;
  liked: boolean;
  onLike: (id: string) => void;
  onClose: () => void;
}

export function PhotoModal({
  entry,
  liked,
  onLike,
  onClose,
}: PhotoModalProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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

  const formattedTime = new Date(entry.created_at).toLocaleString("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl border border-slate-700/80 bg-[#0f1624] shadow-2xl overflow-hidden animate-slide-up my-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#090d16]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-xs text-emerald-400">&gt;</span>
            <h2 className="font-bold text-sm sm:text-base text-slate-100 truncate">
              {entry.guest_name}
            </h2>
            {entry.relation_tag && (
              <span className="shrink-0 font-mono text-[11px] px-2 py-0.5 rounded-md bg-slate-900 text-cyan-300 border border-slate-800">
                {entry.relation_tag}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Image */}
        <div className="relative bg-black max-h-[62vh] flex items-center justify-center overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={entry.original_image_url || entry.thumb_image_url}
            alt={`Photo by ${entry.guest_name}`}
            className="max-h-[62vh] w-auto object-contain"
          />
          {!entry.original_image_url && (
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-black/75 border border-amber-500/30 px-2.5 py-1 font-mono text-[11px] text-amber-300">
              <Clock className="w-3 h-3" />
              HD backup syncing... (showing fast preview)
            </span>
          )}
        </div>

        {/* Body & Actions */}
        <div className="p-4 space-y-4">
          {entry.message && (
            <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
              &ldquo;{entry.message}&rdquo;
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onLike(entry.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-mono font-semibold border transition ${
                  liked
                    ? "bg-rose-500/15 text-rose-400 border-rose-500/40"
                    : "bg-slate-900 text-slate-200 hover:border-rose-500/40 border-slate-700"
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${liked ? "fill-rose-400" : ""}`}
                />
                <span>{entry.likes_count}</span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-slate-200 px-3.5 py-2 text-xs font-semibold transition"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    คัดลอกลิงก์แล้ว
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4 text-cyan-400" />
                    แชร์
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadHD}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold px-4 py-2 text-xs transition shadow-lg shadow-emerald-500/20"
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : entry.original_image_url ? (
                <Sparkles className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {entry.original_image_url
                ? "Download HD Photo"
                : "Download Photo"}
            </button>
          </div>

          <p className="font-mono text-[11px] text-slate-500">
            timestamp: {formattedTime}
          </p>
        </div>
      </div>
    </div>
  );
}
