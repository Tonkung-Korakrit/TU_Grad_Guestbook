"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Check,
  ImageDown,
  Send,
  ArrowRight,
  Loader2,
  RotateCcw,
} from "lucide-react";
import type { GuestbookEntry } from "@/types/database";
import { triggerDownload } from "@/lib/imageProcessor";
import { shareGuestbookEntry } from "@/lib/shareHelper";
import { SafeImage } from "@/components/ui/SafeImage";
import { formatSmartWrap } from "@/lib/smartWrap";
import { getEntryMediaItems } from "@/lib/mediaHelpers";
import {
  formatRelationTagDisplay,
  isSpecialPinkTag,
} from "@/lib/relationHelpers";

interface CongratsPopupTemplateProps {
  entry: GuestbookEntry;
  localPreviewUrl: string;
  originalFile?: Blob | null;
  stage2Progress: number;
  stage2Done: boolean;
  stage2Notice?: string | null;
  onTakeAnother: () => void;
}

export function CongratsPopupTemplate({
  entry,
  localPreviewUrl,
  originalFile,
  stage2Progress,
  stage2Done,
  stage2Notice = null,
  onTakeAnother,
}: CongratsPopupTemplateProps) {
  const [shareState, setShareState] = useState<"idle" | "copied">("idle");
  const [downloading, setDownloading] = useState(false);
  const graduateName =
    process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";
  const albumCount = getEntryMediaItems(entry).length;

  const handleShare = async () => {
    const result = await shareGuestbookEntry(entry);
    if (result === "copied") {
      setShareState("copied");
      setTimeout(() => setShareState("idle"), 2500);
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const safeName = entry.guest_name.replace(/[^a-zA-Z0-9ก-๙_-]/g, "_");
      if (originalFile) {
        await triggerDownload(originalFile, `congrats-${safeName}-HD.jpg`);
        return;
      }
      const targetUrl = entry.original_image_url || entry.thumb_image_url;
      await triggerDownload(targetUrl, `congrats-${safeName}.jpg`);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0d131f] shadow-2xl overflow-hidden animate-slide-up my-auto">
        {/* Minimal CS Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/80 bg-[#090d16]">
          <span className="text-xs font-semibold text-emerald-400">
            {albumCount > 1
              ? `ส่งอัลบั้มสำเร็จ (${albumCount} รูป)`
              : "ส่งคำอวยพรสำเร็จ"}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
            <Check className="w-3.5 h-3.5" />
            เรียบร้อย
          </span>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-black aspect-[4/3]">
            <SafeImage
              src={localPreviewUrl || entry.thumb_image_url}
              alt={`Congrats from ${entry.guest_name}`}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-3">
              <p className="font-mono text-[11px] text-emerald-400">
                &gt; congrats(&quot;{graduateName}&quot;)
              </p>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <p className="text-sm font-semibold text-white truncate">
                  {entry.guest_name}
                </p>
                {entry.relation_tag && (
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 ${
                      isSpecialPinkTag(entry.relation_tag)
                        ? "bg-pink-500/20 text-pink-300 border-pink-400/45"
                        : "bg-slate-900/90 text-slate-300 border-slate-700/80"
                    }`}
                  >
                    {formatRelationTagDisplay(entry.relation_tag)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {entry.message && (
            <p className="text-sm text-slate-200 leading-relaxed border-l-2 border-emerald-500/50 pl-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-pretty">
              {formatSmartWrap(entry.message)}
            </p>
          )}

          {/* Stage 2 HD Backup Status */}
          <div className="flex items-center justify-between text-xs text-slate-400 border border-slate-800/80 rounded-lg px-3 py-2 bg-[#090d16]">
            {stage2Done ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                สำรองไฟล์ความชัดสูงขึ้น Cloud แล้ว
              </span>
            ) : stage2Notice ? (
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{stage2Notice}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                กำลังสำรองไฟล์ความชัดสูง... {stage2Progress}%
              </span>
            )}
          </div>

          {/* Minimal Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 hover:border-slate-700 bg-[#090d16] text-slate-200 py-2.5 px-3 text-xs font-medium disabled:opacity-50 transition"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              ) : (
                <ImageDown className="w-3.5 h-3.5 text-emerald-400" />
              )}
              {downloading ? "กำลังเซฟ..." : "เซฟรูป"}
            </button>

            <button
              onClick={handleShare}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 hover:border-slate-700 bg-[#090d16] text-slate-200 py-2.5 px-3 text-xs font-medium transition"
            >
              {shareState === "copied" ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  คัดลอกแล้ว
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5 text-slate-300" />
                  แชร์
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onTakeAnother}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 hover:bg-slate-800/50 text-slate-400 hover:text-slate-200 py-2.5 px-3 text-xs transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              ถ่ายเพิ่ม
            </button>
            <Link
              href="/"
              className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2.5 px-3 text-xs transition"
            >
              <span>ดูแกลเลอรี</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
