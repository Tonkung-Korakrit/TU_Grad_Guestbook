"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Camera,
  Check,
  GraduationCap,
  GraduationCapIcon,
  Heart,
  Images,
  MessageCircle,
  Printer,
  Send,
  Trophy,
  Users,
} from "lucide-react";
import type { GraduationRecapData } from "@/lib/guestbookQueries";
import { SafeImage } from "@/components/ui/SafeImage";
import {
  formatRelationTagDisplay,
  getRelationBadgeColorClass,
} from "@/lib/relationHelpers";
import { formatSmartWrap } from "@/lib/smartWrap";

export function RecapClient({ data }: { data: GraduationRecapData | null }) {
  const [copied, setCopied] = useState(false);
  const graduateName =
    process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";
  const eventTitle =
    process.env.NEXT_PUBLIC_EVENT_TITLE || "Graduation Interactive Guestbook";

  const handleShareRecap = async () => {
    const shareUrl =
      typeof window !== "undefined" ? `${window.location.origin}/recap` : "";
    if (!shareUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Graduation Recap | ${graduateName}`,
          text: `สรุปความทรงจำงานรับปริญญา ${graduateName} (${data?.totalPhotos ?? 0} รูป, ${data?.totalEntries ?? 0} คำอวยพร)`,
          url: shareUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-dvh bg-[#090d16] text-slate-100 print:bg-white print:text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/90 backdrop-blur-md print:hidden">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-300 hover:text-emerald-300 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>กลับหน้าหลัก</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleShareRecap()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0d1422] hover:border-cyan-400/50 px-3 py-1.5 text-xs text-cyan-300 transition"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>คัดลอกลิงก์แล้ว</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>แชร์</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์ / PDF</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 sm:py-8 space-y-6">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-[#0d1826] via-[#0d1422] to-[#0a1d20] p-6 sm:p-8 shadow-[0_24px_70px_rgba(0,0,0,0.75)] print:border-slate-300 print:bg-slate-50 print:shadow-none">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-3 py-1 text-xs font-mono text-emerald-300 mb-3 print:text-emerald-700 print:border-emerald-300">
            <GraduationCapIcon className="w-3.5 h-3.5" />
            <span>GRADUATION RECAP</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight print:text-slate-900">
            สรุปความทรงจำของ {graduateName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1.5 print:text-slate-600">
            {eventTitle}
          </p>
        </section>

        {!data || data.totalEntries === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-[#0d1422] p-10 text-center space-y-4">
            <p className="text-sm text-slate-300">
              ยังไม่มีภาพความทรงจำในระบบตอนนี้
            </p>
            <Link
              href="/upload"
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950"
            >
              <Camera className="w-4 h-4" />
              ถ่ายรูปแรกเลย
            </Link>
          </div>
        ) : (
          <>
            {/* Key Stats Grid */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-white/10 bg-[#0d1422] p-4 space-y-1 print:border-slate-300 print:bg-white">
                <div className="inline-flex items-center gap-1.5 text-xs text-emerald-300 print:text-emerald-700">
                  <Images className="w-4 h-4" />
                  <span>รูปภาพทั้งหมด</span>
                </div>
                <p className="text-2xl sm:text-3xl font-bold font-mono text-white print:text-slate-900">
                  {data.totalPhotos}
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0d1422] p-4 space-y-1 print:border-slate-300 print:bg-white">
                <div className="inline-flex items-center gap-1.5 text-xs text-cyan-300 print:text-cyan-700">
                  <Users className="w-4 h-4" />
                  <span>คำอวยพร / โพสต์</span>
                </div>
                <p className="text-2xl sm:text-3xl font-bold font-mono text-white print:text-slate-900">
                  {data.totalEntries}
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0d1422] p-4 space-y-1 print:border-slate-300 print:bg-white">
                <div className="inline-flex items-center gap-1.5 text-xs text-rose-300 print:text-rose-700">
                  <Heart className="w-4 h-4" />
                  <span>ยอดถูกใจรวม</span>
                </div>
                <p className="text-2xl sm:text-3xl font-bold font-mono text-white print:text-slate-900">
                  {data.totalLikes}
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0d1422] p-4 space-y-1 print:border-slate-300 print:bg-white">
                <div className="inline-flex items-center gap-1.5 text-xs text-amber-300 print:text-amber-700">
                  <MessageCircle className="w-4 h-4" />
                  <span>แชทคอมเมนต์</span>
                </div>
                <p className="text-2xl sm:text-3xl font-bold font-mono text-white print:text-slate-900">
                  {data.totalReplies}
                </p>
              </div>
            </section>

            {/* Relation Tag Breakdown */}
            {data.tagBreakdown.length > 0 && (
              <section className="rounded-3xl border border-white/10 bg-[#0d1422] p-5 sm:p-6 space-y-4 print:border-slate-300 print:bg-white">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white inline-flex items-center gap-2 print:text-slate-900">
                    <GraduationCap className="w-4 h-4 text-emerald-400" />
                    <span>กลุ่มเพื่อนและครอบครัวที่มาร่วมยินดี</span>
                  </h2>
                  {data.graduatePostsCount > 0 && (
                    <span className="font-mono text-[11px] text-amber-300 print:text-amber-700">
                      ภาพจากเจ้าตัว {data.graduatePostsCount} โพสต์
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {data.tagBreakdown.map((item) => (
                    <div key={item.tag} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200 print:text-slate-800">
                          {formatRelationTagDisplay(item.tag)}
                        </span>
                        <span className="font-mono text-slate-400 print:text-slate-600">
                          {item.count} โพสต์ ({item.percent}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden print:bg-slate-200">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                          style={{ width: `${Math.max(4, item.percent)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Top Liked Highlights */}
            {data.topLikedEntries.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-sm font-bold text-white inline-flex items-center gap-2 px-1 print:text-slate-900">
                  <Trophy className="w-4 h-4 text-amber-400" />
                  <span>ความทรงจำยอดนิยม (Top Highlights)</span>
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {data.topLikedEntries.map((entry, idx) => (
                    <Link
                      key={entry.id}
                      href={`/?photo=${entry.id}`}
                      className="group rounded-2xl overflow-hidden border border-white/10 bg-[#0d1422] hover:border-emerald-400/50 transition flex flex-col print:border-slate-300 print:bg-white break-inside-avoid"
                    >
                      <div className="relative aspect-[4/3] bg-[#05070c] overflow-hidden">
                        <SafeImage
                          src={entry.thumb_image_url}
                          alt={entry.guest_name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute top-2 left-2 rounded-full bg-black/70 backdrop-blur-md px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          #{idx + 1}
                        </span>
                        <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/70 backdrop-blur-md px-2 py-0.5 font-mono text-[10px] text-rose-300">
                          <Heart className="w-3 h-3 fill-rose-400 text-rose-400" />
                          {entry.likes_count}
                        </span>
                      </div>
                      <div className="p-3 space-y-1.5 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-white truncate print:text-slate-900">
                            {entry.guest_name}
                          </span>
                          {entry.relation_tag && (
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9px] ${getRelationBadgeColorClass(
                                entry.relation_tag
                              )}`}
                            >
                              {formatRelationTagDisplay(entry.relation_tag)}
                            </span>
                          )}
                        </div>
                        {entry.message && (
                          <p className="text-[11px] text-slate-300 line-clamp-2 print:text-slate-700">
                            {formatSmartWrap(entry.message)}
                          </p>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
