"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  Share2,
  Sparkles,
  Camera,
  LayoutGrid,
  Loader2,
  Check,
} from "lucide-react";
import type { GuestbookEntry } from "@/types/database";
import { triggerDownload } from "@/lib/imageProcessor";
import { shareGuestbookEntry } from "@/lib/shareHelper";

interface CongratsPopupTemplateProps {
  entry: GuestbookEntry;
  localPreviewUrl: string;
  originalFile?: Blob | null;
  stage2Progress: number;
  stage2Done: boolean;
  onTakeAnother: () => void;
}

export function CongratsPopupTemplate({
  entry,
  localPreviewUrl,
  originalFile,
  stage2Progress,
  stage2Done,
  onTakeAnother,
}: CongratsPopupTemplateProps) {
  const [shareState, setShareState] = useState<"idle" | "copied">("idle");
  const graduateName =
    process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";

  const handleShare = async () => {
    const result = await shareGuestbookEntry(entry);
    if (result === "copied") {
      setShareState("copied");
      setTimeout(() => setShareState("idle"), 2500);
    }
  };

  const handleDownload = async () => {
    const safeName = entry.guest_name.replace(/[^a-zA-Z0-9ก-๙_-]/g, "_");
    if (originalFile) {
      await triggerDownload(originalFile, `congrats-${safeName}-HD.jpg`);
      return;
    }
    const targetUrl = entry.original_image_url || entry.thumb_image_url;
    await triggerDownload(targetUrl, `congrats-${safeName}.jpg`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border border-emerald-500/40 bg-[#0f1624] shadow-2xl shadow-emerald-500/10 overflow-hidden animate-slide-up my-auto">
        {/* Terminal Header Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#090d16] border-b border-slate-800">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
            <span className="ml-2 font-mono text-[11px] text-emerald-400">
              congrats_card.tsx
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
            <Sparkles className="w-3 h-3" />
            PUBLISHED
          </span>
        </div>

        {/* Celebratory Photo Frame */}
        <div className="p-4 space-y-4">
          <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-black aspect-[4/3]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={localPreviewUrl || entry.thumb_image_url}
              alt={`Congrats from ${entry.guest_name}`}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] text-emerald-400">
                    &gt; congrats(&quot;{graduateName}&quot;)
                  </p>
                  <p className="text-sm font-bold text-white">
                    {entry.guest_name}
                  </p>
                </div>
                {entry.relation_tag && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-900/90 text-cyan-300 border border-cyan-500/30">
                    {entry.relation_tag}
                  </span>
                )}
              </div>
            </div>
          </div>

          {entry.message && (
            <div className="rounded-xl bg-[#090d16] border border-slate-800 p-3">
              <p className="font-mono text-[11px] text-slate-500 mb-1">
                {"// message"}
              </p>
              <p className="text-sm text-slate-200 leading-relaxed">
                &ldquo;{entry.message}&rdquo;
              </p>
            </div>
          )}

          {/* Stage 2 HD Backup Progress */}
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 px-3 py-2 flex items-center justify-between text-xs">
            {stage2Done ? (
              <div className="flex items-center gap-2 text-emerald-400 font-mono">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>HD Original synced to Cloud ✓</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-cyan-300 font-mono w-full">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">
                  Syncing HD backup... {stage2Progress}%
                </span>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={handleDownload}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 hover:border-slate-500 bg-slate-900 text-slate-100 py-2.5 px-3 text-xs font-semibold transition"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              เซฟรูปลงเครื่อง
            </button>

            <button
              onClick={handleShare}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 hover:border-slate-500 bg-slate-900 text-slate-100 py-2.5 px-3 text-xs font-semibold transition"
            >
              {shareState === "copied" ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  คัดลอกลิงก์แล้ว!
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 text-cyan-400" />
                  แชร์รูปนี้
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              onClick={onTakeAnother}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 hover:bg-slate-800/60 text-slate-300 py-2.5 px-3 text-xs font-medium transition"
            >
              <Camera className="w-4 h-4" />
              ถ่ายเพิ่มอีก
            </button>
            <Link
              href="/"
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2.5 px-3 text-xs transition"
            >
              <LayoutGrid className="w-4 h-4" />
              ดูรูปคนอื่นๆ
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
