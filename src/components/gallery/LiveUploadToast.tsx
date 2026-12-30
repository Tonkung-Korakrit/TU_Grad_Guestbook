"use client";

import { X } from "lucide-react";
import type { GuestbookEntry } from "@/types/database";
import { SafeImage } from "@/components/ui/SafeImage";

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
    <div className="fixed bottom-24 left-4 right-4 lg:bottom-6 lg:left-auto lg:right-6 lg:w-80 z-40 animate-slide-up">
      <div
        onClick={() => onView(entry)}
        className="cursor-pointer rounded-xl border border-emerald-500/40 bg-[#0d131f]/95 backdrop-blur-md p-2.5 shadow-2xl flex items-center gap-3"
      >
        <SafeImage
          src={entry.thumb_image_url}
          alt={entry.guest_name}
          className="w-11 h-11 rounded-lg object-cover border border-slate-800 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-medium text-emerald-400">
            มีรูปอวยพรใหม่
          </p>
          <p className="text-xs font-semibold text-slate-100 truncate">
            {entry.guest_name}
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            {entry.message || "แตะเพื่อดูรูปใหม่"}
          </p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="Dismiss"
          className="p-1 rounded-md text-slate-400 hover:text-white transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
