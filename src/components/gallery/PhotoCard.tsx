"use client";

import { useState } from "react";
import { Heart, Share2, Download, Check } from "lucide-react";
import type { GuestbookEntry } from "@/types/database";
import { shareGuestbookEntry } from "@/lib/shareHelper";
import { triggerDownload } from "@/lib/imageProcessor";
import { SafeImage } from "@/components/ui/SafeImage";

interface PhotoCardProps {
  entry: GuestbookEntry;
  liked: boolean;
  onLike: (id: string) => void;
  onSelect: (entry: GuestbookEntry) => void;
}

export function PhotoCard({
  entry,
  liked,
  onLike,
  onSelect,
}: PhotoCardProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await shareGuestbookEntry(entry);
    if (res === "copied") {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const safeName = entry.guest_name.replace(/[^a-zA-Z0-9ก-๙_-]/g, "_");
    await triggerDownload(
      entry.original_image_url || entry.thumb_image_url,
      `congrats-${safeName}.jpg`
    );
  };

  return (
    <article
      onClick={() => onSelect(entry)}
      className="group cursor-pointer rounded-xl border border-slate-800/90 bg-[#0d131f] hover:border-emerald-500/40 transition-all overflow-hidden flex flex-col"
    >
      <div className="relative aspect-[4/3] bg-slate-950 overflow-hidden">
        <SafeImage
          src={entry.thumb_image_url}
          alt={`Photo by ${entry.guest_name}`}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />

        {entry.original_image_url && (
          <span className="absolute top-2 right-2 rounded bg-black/75 border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
            HD
          </span>
        )}
      </div>

      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-sm text-slate-100 truncate">
              {entry.guest_name}
            </h3>
            {entry.relation_tag && (
              <span className="shrink-0 font-mono text-[10px] px-2 py-0.5 rounded bg-[#090d16] text-slate-400 border border-slate-800">
                {entry.relation_tag}
              </span>
            )}
          </div>

          {entry.message && (
            <p className="text-xs text-slate-300/90 line-clamp-2 leading-relaxed">
              {entry.message}
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onLike(entry.id);
            }}
            aria-label="Toggle like"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-mono transition ${
              liked
                ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                : "bg-[#090d16] text-slate-400 hover:text-rose-400 border border-slate-800"
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 ${liked ? "fill-rose-400" : ""}`}
            />
            <span>{entry.likes_count}</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleShare}
              title="แชร์"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 transition"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              title="ดาวน์โหลด"
              className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 transition"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
