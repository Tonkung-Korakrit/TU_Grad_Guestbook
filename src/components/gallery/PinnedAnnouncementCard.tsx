"use client";

import { useState } from "react";
import { Clock, MapPin, Megaphone, X } from "lucide-react";
import type { EventAnnouncement } from "@/types/database";

export function PinnedAnnouncementCard({
  announcement,
}: {
  announcement: EventAnnouncement | null;
}) {
  const [dismissed, setDismissed] = useState(false);

  if (
    !announcement ||
    !announcement.is_active ||
    (!announcement.title && !announcement.message) ||
    dismissed
  ) {
    return null;
  }

  return (
    <div className="w-full max-w-lg md:max-w-xl lg:max-w-6xl mx-auto px-2.5 sm:px-4 lg:px-6 pt-2.5 sm:pt-3">
      <div className="relative rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-[#0d1826]/95 via-[#0d1422]/95 to-[#0b1b20]/95 backdrop-blur-md px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-2.5">
          <Megaphone className="w-3.5 h-3.5 text-emerald-300 shrink-0" />

          <div className="min-w-0 flex-1 space-y-1">
            {announcement.title && (
              <p className="text-xs sm:text-sm font-semibold text-emerald-200 leading-snug pr-6">
                {announcement.title}
              </p>
            )}
            {announcement.message && (
              <p className="text-[11px] sm:text-xs text-slate-200/90 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                {announcement.message}
              </p>
            )}
            {(announcement.location || announcement.time_label) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] font-mono text-slate-300">
                {announcement.location && (
                  <span className="inline-flex items-center gap-1 text-cyan-300">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>{announcement.location}</span>
                  </span>
                )}
                {announcement.time_label && (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{announcement.time_label}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="ซ่อนประกาศ"
            title="ซ่อนประกาศ"
            className="shrink-0 self-start p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
