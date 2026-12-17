"use client";

import { useEffect, useState } from "react";
import { X, Heart, Share2, Download, Check, Loader2 } from "lucide-react";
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

export function PhotoModal({
  entry,
  liked,
  onToggleLike,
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-sm overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-slate-800 bg-[#0d131f] shadow-2xl overflow-hidden animate-slide-up my-auto"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#090d16]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-xs text-emerald-400">&gt;_</span>
            <h2 className="font-semibold text-sm text-slate-100 truncate">
              {entry.guest_name}
            </h2>
            {entry.relation_tag && (
              <span className="shrink-0 font-mono text-[10px] px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                {entry.relation_tag}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-md text-slate-400 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative bg-[#05070c] max-h-[65vh] flex items-center justify-center overflow-hidden">
          <SafeImage
            src={entry.original_image_url || entry.thumb_image_url}
            alt={`Photo by ${entry.guest_name}`}
            className="max-h-[65vh] w-auto object-contain"
          />
          {!entry.original_image_url && (
            <span className="absolute bottom-3 left-3 rounded bg-black/75 border border-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
              syncing HD...
            </span>
          )}
        </div>

        <div className="p-4 space-y-3">
          {entry.message && (
            <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap border-l-2 border-emerald-500/40 pl-3">
              {entry.message}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleLike(entry.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-mono border transition ${
                  liked
                    ? "bg-rose-500/15 text-rose-400 border-rose-500/40"
                    : "bg-[#090d16] text-slate-300 hover:border-slate-700 border-slate-800"
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${liked ? "fill-rose-400" : ""}`}
                />
                <span>{entry.likes_count}</span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#090d16] border border-slate-800 hover:border-slate-700 text-slate-200 px-3 py-2 text-xs font-medium transition"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    คัดลอกแล้ว
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 text-slate-300" />
                    แชร์
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadHD}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold px-3.5 py-2 text-xs transition"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {entry.original_image_url ? "Download HD" : "Download"}
            </button>
          </div>

          <p className="font-mono text-[10px] text-slate-500">
            {formattedTime}
          </p>
        </div>
      </div>
    </div>
  );
}
