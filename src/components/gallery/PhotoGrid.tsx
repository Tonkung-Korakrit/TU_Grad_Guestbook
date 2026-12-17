"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Heart,
  Share2,
  Download,
  Check,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Loader2,
  RefreshCw,
  AlertTriangle,
  Maximize2,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  getLikedEntryIds,
  getMyLatestEntryId,
  toggleLikedEntryId,
} from "@/lib/clientFingerprint";
import { shareGuestbookEntry } from "@/lib/shareHelper";
import { triggerDownload } from "@/lib/imageProcessor";
import type { GuestbookEntry } from "@/types/database";
import { PhotoModal } from "./PhotoModal";
import { LiveUploadToast } from "./LiveUploadToast";
import { SafeImage } from "@/components/ui/SafeImage";

const PAGE_SIZE = 12;
const AUTO_SLIDE_MS = 6000;

function prioritizeMyLatest(
  list: GuestbookEntry[],
  myId: string | null
): GuestbookEntry[] {
  if (!myId) return list;
  const idx = list.findIndex((e) => e.id === myId);
  if (idx <= 0) return list;
  const target = list[idx];
  return [target, ...list.slice(0, idx), ...list.slice(idx + 1)];
}

export function PhotoGrid({
  onCountChange,
}: {
  onCountChange?: (count: number) => void;
}) {
  const searchParams = useSearchParams();
  const initialPhotoId = searchParams.get("photo");

  const [entries, setEntries] = useState<GuestbookEntry[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [myLatestId, setMyLatestId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [modalEntry, setModalEntry] = useState<GuestbookEntry | null>(null);
  const [liveToastEntry, setLiveToastEntry] = useState<GuestbookEntry | null>(
    null
  );

  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const touchStartX = useRef<number | null>(null);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    const t = setTimeout(() => {
      setLikedIds(getLikedEntryIds());
      setMyLatestId(getMyLatestEntryId());
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setLoading(false);
        return;
      }

      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg(null);

      try {
        const { data, error, count } = await supabase
          .from("guestbook_entries")
          .select("*", { count: "exact" })
          .eq("is_visible", true)
          .order("created_at", { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);

        if (error) throw error;

        let rows = (data as GuestbookEntry[]) || [];
        setHasMore(rows.length === PAGE_SIZE);
        if (typeof count === "number") {
          onCountChange?.(count);
        }

        const localLatestId = getMyLatestEntryId();
        if (!append && localLatestId) {
          const existsInPage = rows.some((r) => r.id === localLatestId);
          if (!existsInPage) {
            const { data: myEntry } = await supabase
              .from("guestbook_entries")
              .select("*")
              .eq("id", localLatestId)
              .eq("is_visible", true)
              .single();
            if (myEntry) {
              rows = [myEntry as GuestbookEntry, ...rows];
            }
          }
          rows = prioritizeMyLatest(rows, localLatestId);
        }

        setEntries((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((e) => e.id));
          const merged = [...prev];
          for (const row of rows) {
            if (!seen.has(row.id)) merged.push(row);
          }
          return merged;
        });

        if (!append) {
          setActiveIndex(0);
        }
      } catch (err) {
        console.error("[PhotoGrid] fetch error:", err);
        setErrorMsg("ไม่สามารถโหลดแกลเลอรีได้ สัญญาณอาจไม่เสถียร");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [onCountChange]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchPage(0, false);
    }, 0);
    return () => clearTimeout(t);
  }, [fetchPage]);

  // Handle shared ?photo=<id> link
  useEffect(() => {
    if (!initialPhotoId || !configured) return;
    const idx = entries.findIndex((e) => e.id === initialPhotoId);
    if (idx !== -1) {
      const t = setTimeout(() => {
        setActiveIndex(idx);
        setModalEntry(entries[idx]);
      }, 0);
      return () => clearTimeout(t);
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;
    supabase
      .from("guestbook_entries")
      .select("*")
      .eq("id", initialPhotoId)
      .eq("is_visible", true)
      .single()
      .then(({ data }) => {
        if (data) {
          const item = data as GuestbookEntry;
          setEntries((prev) => {
            if (prev.some((e) => e.id === item.id)) return prev;
            return [item, ...prev];
          });
          setActiveIndex(0);
          setModalEntry(item);
        }
      });
  }, [initialPhotoId, entries, configured]);

  // Supabase Realtime updates
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel("guestbook-live-feed")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "guestbook_entries",
        },
        (payload) => {
          const newEntry = payload.new as GuestbookEntry;
          if (!newEntry.is_visible) return;

          const latestMine = getMyLatestEntryId();
          setEntries((prev) => {
            if (prev.some((e) => e.id === newEntry.id)) return prev;
            const next = prioritizeMyLatest([newEntry, ...prev], latestMine);
            onCountChange?.(next.length);
            return next;
          });

          if (latestMine === newEntry.id) {
            setMyLatestId(newEntry.id);
            setActiveIndex(0);
          } else {
            setLiveToastEntry(newEntry);
            setTimeout(() => {
              setLiveToastEntry((cur) =>
                cur?.id === newEntry.id ? null : cur
              );
            }, 7000);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "guestbook_entries",
        },
        (payload) => {
          const updated = payload.new as GuestbookEntry;
          setEntries((prev) => {
            if (!updated.is_visible) {
              return prev.filter((e) => e.id !== updated.id);
            }
            return prev.map((e) => (e.id === updated.id ? updated : e));
          });
          setModalEntry((cur) =>
            cur?.id === updated.id ? updated : cur
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [onCountChange]);

  // Auto-advance spotlight carousel
  useEffect(() => {
    if (!isAutoPlaying || entries.length <= 1 || modalEntry) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % entries.length);
    }, AUTO_SLIDE_MS);
    return () => clearInterval(timer);
  }, [isAutoPlaying, entries.length, modalEntry]);

  // Keep active thumbnail visible in horizontal strip
  useEffect(() => {
    const el = thumbRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [activeIndex]);

  const handleToggleLike = async (entryId: string) => {
    const nextLiked = toggleLikedEntryId(entryId);
    const delta = nextLiked ? 1 : -1;

    setLikedIds((prev) => {
      const copy = new Set(prev);
      if (nextLiked) copy.add(entryId);
      else copy.delete(entryId);
      return copy;
    });

    setEntries((prev) =>
      prev.map((e) =>
        e.id === entryId
          ? { ...e, likes_count: Math.max(0, e.likes_count + delta) }
          : e
      )
    );
    setModalEntry((cur) =>
      cur?.id === entryId
        ? { ...cur, likes_count: Math.max(0, cur.likes_count + delta) }
        : cur
    );

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const rpcName = nextLiked ? "increment_like" : "decrement_like";
    const { error } = await supabase.rpc(rpcName, { entry_id: entryId });
    if (error) {
      console.error(`[PhotoGrid] ${rpcName} error:`, error);
    }
  };

  const handleShare = async (entry: GuestbookEntry) => {
    const res = await shareGuestbookEntry(entry);
    if (res === "copied") {
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const handleDownload = async (entry: GuestbookEntry) => {
    setDownloadingId(entry.id);
    try {
      const safeName = entry.guest_name.replace(/[^a-zA-Z0-9ก-๙_-]/g, "_");
      await triggerDownload(
        entry.original_image_url || entry.thumb_image_url,
        `congrats-${safeName}-HD.jpg`
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const goPrev = () => {
    if (entries.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
  };

  const goNext = () => {
    if (entries.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % entries.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const diff = touchStartX.current - endX;
    touchStartX.current = null;
    if (Math.abs(diff) > 45) {
      if (diff > 0) goNext();
      else goPrev();
    }
  };

  if (!configured) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
        <div className="rounded-xl border border-amber-500/30 bg-[#0d131f] p-6 space-y-3">
          <div className="flex items-center gap-2 text-amber-400 font-mono text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>&gt;_ setup_required: env_not_configured</span>
          </div>
          <h2 className="text-base font-semibold text-slate-100">
            ยังไม่ได้ตั้งค่า Supabase และ Cloudflare R2
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            ตรวจสอบไฟล์ <code className="text-emerald-300">.env.local</code>{" "}
            หรือ Environment Variables บน Vercel และรัน SQL ใน{" "}
            <code className="text-emerald-300">supabase/schema.sql</code>
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-5 space-y-3">
        <div className="rounded-xl border border-slate-800 bg-[#0d131f] overflow-hidden animate-pulse">
          <div className="h-[46vh] max-h-[460px] bg-slate-900" />
          <div className="p-4 space-y-2">
            <div className="h-4 bg-slate-800 rounded w-1/3" />
            <div className="h-3 bg-slate-800/70 rounded w-2/3" />
          </div>
        </div>
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="w-20 h-20 rounded-lg bg-slate-900 border border-slate-800 shrink-0 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (errorMsg && entries.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-14 text-center space-y-4">
        <p className="text-xs text-rose-300">{errorMsg}</p>
        <button
          onClick={() => void fetchPage(0, false)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0d131f] hover:border-slate-700 text-slate-200 px-4 py-2 text-xs font-medium transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          ลองโหลดใหม่
        </button>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center space-y-2">
        <p className="font-mono text-xs text-emerald-400">
          &gt;_ entries.length === 0
        </p>
        <h2 className="text-base font-semibold text-slate-100">
          ยังไม่มีรูปอวยพรในบอร์ด
        </h2>
        <p className="text-xs text-slate-400">
          กดปุ่ม &ldquo;ถ่ายรูปอวยพร&rdquo; ด้านบนขวาเพื่อเริ่มต้นเป็นคนแรก
        </p>
      </div>
    );
  }

  const safeIndex = Math.min(activeIndex, entries.length - 1);
  const current = entries[safeIndex];
  const isCurrentLiked = likedIds.has(current.id);
  const isCurrentMine = current.id === myLatestId;

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      {/* Hero Spotlight (Largest featured photo) */}
      <section className="rounded-xl border border-slate-800 bg-[#0d131f] overflow-hidden shadow-2xl">
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative bg-[#05070c] h-[48vh] min-h-[280px] max-h-[520px] flex items-center justify-center overflow-hidden select-none"
        >
          <SafeImage
            key={current.id}
            src={current.original_image_url || current.thumb_image_url}
            alt={`Photo by ${current.guest_name}`}
            onClick={() => setModalEntry(current)}
            className="w-full h-full object-contain cursor-pointer transition-opacity duration-300"
          />

          {/* Top-left minimal tag */}
          <div className="absolute top-3 left-3 flex items-center gap-1.5">
            {isCurrentMine && (
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-semibold">
                YOUR PHOTO
              </span>
            )}
            {current.original_image_url && (
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-black/75 border border-slate-700 text-slate-300">
                HD
              </span>
            )}
          </div>

          {/* Fullscreen expand button */}
          <button
            type="button"
            onClick={() => setModalEntry(current)}
            aria-label="Expand photo"
            className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/70 hover:bg-black border border-slate-800 text-slate-300 hover:text-white transition"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          {/* Left / Right Slide Arrows */}
          {entries.length > 1 && (
            <>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous photo"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 hover:bg-black/85 border border-slate-800 text-slate-200 transition"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next photo"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 hover:bg-black/85 border border-slate-800 text-slate-200 transition"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {/* Info & Minimal Action Bar */}
        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
                  {current.guest_name}
                </h2>
                {current.relation_tag && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#090d16] text-slate-400 border border-slate-800">
                    {current.relation_tag}
                  </span>
                )}
              </div>
              {current.message && (
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {current.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleLike(current.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-mono border transition ${
                  isCurrentLiked
                    ? "bg-rose-500/15 text-rose-400 border-rose-500/40"
                    : "bg-[#090d16] text-slate-300 hover:border-slate-700 border-slate-800"
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${
                    isCurrentLiked ? "fill-rose-400" : ""
                  }`}
                />
                <span>{current.likes_count}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleShare(current)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs border border-slate-800 bg-[#090d16] text-slate-300 hover:border-slate-700 transition"
              >
                {copiedId === current.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>คัดลอกแล้ว</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span>แชร์</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleDownload(current)}
              disabled={downloadingId === current.id}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border border-slate-800 bg-[#090d16] text-emerald-400 hover:border-emerald-500/40 disabled:opacity-50 transition"
            >
              {downloadingId === current.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>ดาวน์โหลด</span>
            </button>
          </div>
        </div>
      </section>

      {/* Selectable Thumbnail Strip Below */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="font-mono text-[11px] text-slate-400">
            &gt;_ feed [{safeIndex + 1}/{entries.length}]
          </span>

          {entries.length > 1 && (
            <button
              type="button"
              onClick={() => setIsAutoPlaying((p) => !p)}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 hover:text-emerald-400 transition"
            >
              {isAutoPlaying ? (
                <>
                  <Pause className="w-3 h-3" />
                  <span>auto</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" />
                  <span>paused</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-2 snap-x">
          {entries.map((entry, idx) => {
            const isSelected = idx === safeIndex;
            const isMine = entry.id === myLatestId;
            return (
              <button
                key={entry.id}
                ref={(el) => {
                  thumbRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-lg overflow-hidden border transition snap-center ${
                  isSelected
                    ? "border-emerald-400 ring-2 ring-emerald-500/30 opacity-100"
                    : "border-slate-800 opacity-60 hover:opacity-95"
                }`}
              >
                <SafeImage
                  src={entry.thumb_image_url}
                  alt={entry.guest_name}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
                {isMine && (
                  <span className="absolute top-1 left-1 rounded bg-emerald-500 px-1 py-0.2 font-mono text-[9px] font-bold text-slate-950">
                    YOU
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/75 px-1.5 py-0.5 text-[10px] text-slate-200 truncate text-left">
                  {entry.guest_name}
                </span>
              </button>
            );
          })}

          {hasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchPage(entries.length, true)}
              className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-lg border border-dashed border-slate-700 hover:border-emerald-500/50 bg-[#0d131f] flex flex-col items-center justify-center gap-1 text-[11px] font-mono text-slate-400 hover:text-emerald-400 transition"
            >
              {loadingMore ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span>+ more</span>
              )}
            </button>
          )}
        </div>
      </section>

      {modalEntry && (
        <PhotoModal
          entry={modalEntry}
          liked={likedIds.has(modalEntry.id)}
          onToggleLike={(id) => void handleToggleLike(id)}
          onClose={() => setModalEntry(null)}
        />
      )}

      {liveToastEntry && (
        <LiveUploadToast
          entry={liveToastEntry}
          onView={(entry) => {
            const idx = entries.findIndex((e) => e.id === entry.id);
            if (idx !== -1) setActiveIndex(idx);
            setLiveToastEntry(null);
          }}
          onDismiss={() => setLiveToastEntry(null)}
        />
      )}
    </div>
  );
}
