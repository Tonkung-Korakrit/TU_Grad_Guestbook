"use client";

import { X, Sparkles } from "lucide-react";
import type { GuestbookEntry } from "@/types/database";

interface LiveUploadToastProps {
  entry: GuestbookEntry;
  onView: (entry: GuestbookEntry) => void;
  onDismiss: () => void;
}

export function LiveUploadToast({
  entry,
  onView,
  onDismiss,
}: LiveUploadToastProps) {
  return (
    <div className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 sm:w-80 z-40 animate-slide-up">
      <div
        onClick={() => onView(entry)}
        className="cursor-pointer rounded-2xl border border-emerald-500/50 bg-[#0f1624]/95 backdrop-blur-md p-3 shadow-2xl shadow-emerald-500/15 flex items-center gap-3"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={entry.thumb_image_url}
          alt={entry.guest_name}
          className="w-12 h-12 rounded-xl object-cover border border-slate-700 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-[10px] font-mono text-emerald-400">
            <Sparkles className="w-3 h-3" />
            <span>NEW_CONGRATS</span>
          </div>
          <p className="text-xs font-bold text-slate-100 truncate">
            {entry.guest_name}
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            {entry.message || "เพิ่งถ่ายรูปอวยพร! แตะเพื่อดู"}
          </p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="Dismiss"
          className="p-1 rounded-lg text-slate-400 hover:text-white transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
