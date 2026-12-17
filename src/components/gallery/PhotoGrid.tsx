"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Camera,
  Heart,
  Share2,
  Download,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  AlertTriangle,
  Maximize2,
  LayoutGrid,
  X,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  getLikedEntryIds,
  getMyLatestEntryId,
  toggleLikedEntryId,
} from "@/lib/clientFingerprint";
import { retryFetch } from "@/lib/retryFetch";
import { shareGuestbookEntry } from "@/lib/shareHelper";
import { triggerDownload } from "@/lib/imageProcessor";
import type { GuestbookEntry } from "@/types/database";
import { PhotoModal } from "./PhotoModal";
import { LiveUploadToast } from "./LiveUploadToast";
import { SafeImage } from "@/components/ui/SafeImage";

const PAGE_SIZE = 12;
const FEED_CACHE_KEY = "grad_guestbook_feed_cache_v1";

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
  const [heroIndex, setHeroIndex] = useState(0);
  const [dockIndex, setDockIndex] = useState(0);
  const [myLatestId, setMyLatestId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [modalEntry, setModalEntry] = useState<GuestbookEntry | null>(null);
  const [showAllGrid, setShowAllGrid] = useState(false);
  const [liveToastEntry, setLiveToastEntry] = useState<GuestbookEntry | null>(
    null
  );

  const dockTouchStartX = useRef<number | null>(null);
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
      if (!configured) {
        setLoading(false);
        return;
      }

      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg(null);

      try {
        const res = await retryFetch(
          `/api/entries?offset=${offset}&limit=${PAGE_SIZE}`,
          {},
          { maxRetries: 2, baseDelayMs: 900, timeoutMs: 12_000 }
        );

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const payload = (await res.json()) as {
          entries?: GuestbookEntry[];
          count?: number;
        };

        let rows = payload.entries || [];
        setHasMore(rows.length === PAGE_SIZE);
        if (typeof payload.count === "number") {
          onCountChange?.(payload.count);
        }

        const localLatestId = getMyLatestEntryId();
        if (!append && localLatestId) {
          const existsInPage = rows.some((r) => r.id === localLatestId);
          if (!existsInPage) {
            const singleRes = await fetch(
              `/api/entries?id=${encodeURIComponent(localLatestId)}`
            ).catch(() => null);
            if (singleRes?.ok) {
              const singleData = (await singleRes.json()) as {
                entry?: GuestbookEntry;
              };
              if (singleData.entry) {
                rows = [singleData.entry, ...rows];
              }
            }
          }
          rows = prioritizeMyLatest(rows, localLatestId);
        }

        if (!append && rows.length > 0) {
          try {
            localStorage.setItem(FEED_CACHE_KEY, JSON.stringify(rows));
          } catch {
            // ignore storage quota
          }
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
          setHeroIndex(0);
          setDockIndex(0);
        }
      } catch (err) {
        console.error("[PhotoGrid] fetch error:", err);
        if (!append) {
          try {
            const cachedRaw = localStorage.getItem(FEED_CACHE_KEY);
            if (cachedRaw) {
              const cachedRows = JSON.parse(cachedRaw) as GuestbookEntry[];
              if (cachedRows.length > 0) {
                setEntries(
                  prioritizeMyLatest(cachedRows, getMyLatestEntryId())
                );
                setHeroIndex(0);
                setDockIndex(0);
                setLoading(false);
                return;
              }
            }
          } catch {
            // ignore cache parse error
          }
        }
        setErrorMsg("ไม่สามารถโหลดแกลเลอรีได้ สัญญาณอาจไม่เสถียร");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [configured, onCountChange]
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
        setHeroIndex(idx);
        setDockIndex(idx);
        setModalEntry(entries[idx]);
      }, 0);
      return () => clearTimeout(t);
    }

    fetch(`/api/entries?id=${encodeURIComponent(initialPhotoId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { entry?: GuestbookEntry } | null) => {
        if (data?.entry) {
          const item = data.entry;
          setEntries((prev) => {
            if (prev.some((e) => e.id === item.id)) return prev;
            return [item, ...prev];
          });
          setHeroIndex(0);
          setDockIndex(0);
          setModalEntry(item);
        }
      })
      .catch(() => null);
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
            setHeroIndex(0);
            setDockIndex(0);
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

  // Scroll only the bottom dock without changing the main Hero photo
  const scrollDockPrev = () => {
    if (entries.length <= 1) return;
    setDockIndex((prev) => (prev - 1 + entries.length) % entries.length);
  };

  const scrollDockNext = () => {
    if (entries.length <= 1) return;
    setDockIndex((prev) => (prev + 1) % entries.length);
  };

  const handleDockTouchStart = (e: React.TouchEvent) => {
    dockTouchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleDockTouchEnd = (e: React.TouchEvent) => {
    if (dockTouchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? dockTouchStartX.current;
    const diff = dockTouchStartX.current - endX;
    dockTouchStartX.current = null;
    if (Math.abs(diff) > 35) {
      if (diff > 0) scrollDockNext();
      else scrollDockPrev();
    }
  };

  // Only change the main Hero photo when user explicitly clicks a thumbnail
  const selectPhotoByIndex = (idx: number) => {
    setHeroIndex(idx);
    setDockIndex(idx);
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
      <div className="w-full max-w-4xl mx-auto">
        <div className="h-[62dvh] min-h-[360px] bg-slate-900/70 animate-pulse" />
        <div className="flex items-end justify-center gap-3 -mt-10 pb-6">
          <div className="w-12 h-14 rounded-t-full bg-slate-800/80 translate-y-3 animate-pulse" />
          <div className="w-20 h-24 rounded-t-full bg-slate-800 animate-pulse" />
          <div className="w-12 h-14 rounded-t-full bg-slate-800/80 translate-y-3 animate-pulse" />
        </div>
      </div>
    );
  }

  if (errorMsg && entries.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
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
      <div className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
        <p className="font-mono text-xs text-emerald-400">
          &gt;_ entries.length === 0
        </p>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-100">
            ยังไม่มีรูปอวยพรในบอร์ด
          </h2>
          <p className="text-xs text-slate-400">
            กดปุ่มด้านล่างเพื่อถ่ายรูปอวยพรเป็นคนแรก
          </p>
        </div>
        <Link
          href="/upload"
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-semibold text-xs sm:text-sm px-5 py-2.5 transition"
        >
          <Camera className="w-4 h-4" />
          <span>ถ่ายรูป</span>
        </Link>
      </div>
    );
  }

  const safeHeroIndex = Math.min(heroIndex, entries.length - 1);
  const safeDockIndex = Math.min(dockIndex, entries.length - 1);
  const current = entries[safeHeroIndex];
  const isCurrentLiked = likedIds.has(current.id);
  const isCurrentMine = current.id === myLatestId;

  const arcOffsets: number[] =
    entries.length >= 5
      ? [-2, -1, 0, 1, 2]
      : entries.length >= 3
      ? [-1, 0, 1]
      : entries.length === 2
      ? [0, 1]
      : [0];

  return (
    <div className="w-full max-w-4xl mx-auto pb-8">
      {/* Frameless Edge-to-Edge Hero Photo (changes ONLY when user clicks a thumbnail) */}
      <section className="relative w-full h-[64dvh] min-h-[380px] max-h-[660px] bg-black overflow-hidden select-none">
        <SafeImage
          key={current.id}
          src={current.thumb_image_url}
          alt={`Photo by ${current.guest_name}`}
          onClick={() => setModalEntry(current)}
          className="w-full h-full object-cover cursor-pointer transition-opacity duration-300"
        />

        {/* Top subtle badge */}
        {isCurrentMine && (
          <div className="absolute top-3 left-3 z-10">
            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-semibold shadow">
              YOUR PHOTO
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setModalEntry(current)}
          aria-label="Expand full photo"
          className="absolute top-3 right-3 z-10 p-2 rounded-full bg-black/50 hover:bg-black/80 backdrop-blur-sm text-white/90 transition"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        {/* Bottom Black Gradient Fade + Crisp White Text & Minimal Actions */}
        <div className="absolute inset-x-0 bottom-0 pt-24 pb-12 px-4 sm:px-6 bg-gradient-to-t from-[#090d16] via-black/75 to-transparent pointer-events-none">
          <div className="flex items-end justify-between gap-3 pointer-events-auto">
            <div className="min-w-0 space-y-1 text-white">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-xl font-bold text-white tracking-tight drop-shadow">
                  {current.guest_name}
                </h2>
                {current.relation_tag && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/15 backdrop-blur-sm text-emerald-300">
                    {current.relation_tag}
                  </span>
                )}
              </div>
              {current.message && (
                <p className="text-xs sm:text-sm text-white/90 line-clamp-2 max-w-xl leading-relaxed drop-shadow">
                  {current.message}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleToggleLike(current.id)}
                aria-label="Toggle like"
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-mono backdrop-blur-sm transition ${
                  isCurrentLiked
                    ? "bg-rose-500/85 text-white"
                    : "bg-black/50 hover:bg-black/75 text-white"
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${
                    isCurrentLiked ? "fill-white" : ""
                  }`}
                />
                <span>{current.likes_count}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleShare(current)}
                aria-label="Share photo"
                className="p-2 rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-sm text-white transition"
              >
                {copiedId === current.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleDownload(current)}
                disabled={downloadingId === current.id}
                aria-label="Download photo"
                className="p-2 rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-sm text-emerald-400 disabled:opacity-50 transition"
              >
                {downloadingId === current.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Semicircle n-Arch Dock (Swipe/Scroll independently; Click to update Hero) */}
      <section
        onTouchStart={handleDockTouchStart}
        onTouchEnd={handleDockTouchEnd}
        className="relative -mt-8 z-20 px-4"
      >
        <div className="relative mx-auto max-w-lg rounded-t-[140px] bg-gradient-to-b from-[#0f1624]/95 via-[#090d16]/95 to-[#090d16] border-t border-emerald-500/25 pt-4 pb-3 px-4 shadow-[0_-12px_40px_rgba(0,0,0,0.85)]">
          <div className="relative flex items-end justify-center gap-2.5 sm:gap-4 min-h-[112px] sm:min-h-[128px]">
            {entries.length > 1 && (
              <button
                type="button"
                onClick={scrollDockPrev}
                aria-label="Scroll thumbnails left"
                className="absolute left-0 top-1/2 -translate-y-1/2 z-30 p-1.5 rounded-full bg-black/60 hover:bg-black border border-slate-800 text-slate-300 transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            )}

            {arcOffsets.map((offset) => {
              const targetIdx =
                (safeDockIndex + offset + entries.length) % entries.length;
              const entry = entries[targetIdx];
              const absOffset = Math.abs(offset);
              const isCenter = offset === 0;
              const isHero = targetIdx === safeHeroIndex;
              const isMine = entry.id === myLatestId;

              const sizeAndCurve = isCenter
                ? "w-20 h-24 sm:w-24 sm:h-28 -translate-y-2 z-20 shadow-lg opacity-100"
                : absOffset === 1
                ? "w-14 h-16 sm:w-16 sm:h-20 translate-y-1 z-10 opacity-80 hover:opacity-100"
                : "w-11 h-14 sm:w-12 sm:h-16 translate-y-4 z-0 opacity-45 hover:opacity-85";

              const borderStyle = isHero
                ? "ring-2 ring-emerald-400 shadow-emerald-500/25"
                : "border border-slate-700/80";

              return (
                <button
                  key={`${entry.id}-${offset}`}
                  type="button"
                  onClick={() => selectPhotoByIndex(targetIdx)}
                  aria-label={`View photo by ${entry.guest_name}`}
                  className={`relative shrink-0 rounded-t-full rounded-b-xl overflow-hidden bg-slate-900 transition-all duration-300 ease-out ${sizeAndCurve} ${borderStyle}`}
                >
                  <SafeImage
                    src={entry.thumb_image_url}
                    alt={entry.guest_name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  {isCenter && (
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-1 py-1 text-[10px] font-medium text-white truncate text-center">
                      {isMine ? "YOU" : entry.guest_name}
                    </span>
                  )}
                </button>
              );
            })}

            {entries.length > 1 && (
              <button
                type="button"
                onClick={scrollDockNext}
                aria-label="Scroll thumbnails right"
                className="absolute right-0 top-1/2 -translate-y-1/2 z-30 p-1.5 rounded-full bg-black/60 hover:bg-black border border-slate-800 text-slate-300 transition"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Queue Bar: Counter + Center Camera Button + Right All Grid Button */}
          <div className="mt-4 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400 px-1">
            <div className="flex items-center gap-2.5 min-w-[76px]">
              <span>
                [{safeHeroIndex + 1}/{entries.length}]
              </span>
              {hasMore && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void fetchPage(entries.length, true)}
                  className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 disabled:opacity-50 transition"
                >
                  {loadingMore ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <span>+more</span>
                  )}
                </button>
              )}
            </div>

            <Link
              href="/upload"
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-[0.97] text-slate-950 font-sans font-semibold text-xs px-4 py-1.5 shadow-lg shadow-emerald-500/20 transition"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>ถ่ายรูป</span>
            </Link>

            <div className="min-w-[76px] flex justify-end">
              <button
                type="button"
                onClick={() => setShowAllGrid(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 hover:border-emerald-500/40 bg-[#0d131f] px-2.5 py-1 text-[11px] text-slate-300 hover:text-emerald-300 transition"
              >
                <LayoutGrid className="w-3 h-3" />
                <span>grid</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Full Grid View Modal */}
      {showAllGrid && (
        <div
          onClick={() => setShowAllGrid(false)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full mx-auto flex-1 flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800/80 bg-[#090d16]/90">
              <span className="font-mono text-xs text-emerald-400">
                &gt;_ gallery.grid ({entries.length})
              </span>
              <button
                type="button"
                onClick={() => setShowAllGrid(false)}
                aria-label="Close grid"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {entries.map((entry, idx) => {
                  const isActiveHero = idx === safeHeroIndex;
                  const isMine = entry.id === myLatestId;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        selectPhotoByIndex(idx);
                        setShowAllGrid(false);
                      }}
                      className={`group relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-900 text-left transition ${
                        isActiveHero
                          ? "ring-2 ring-emerald-400"
                          : "hover:ring-1 hover:ring-slate-600"
                      }`}
                    >
                      <SafeImage
                        src={entry.thumb_image_url}
                        alt={entry.guest_name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {isMine && (
                        <span className="absolute top-2 left-2 rounded bg-emerald-500 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-950">
                          YOU
                        </span>
                      )}
                      <div className="absolute inset-x-0 bottom-0 pt-8 pb-2 px-2.5 bg-gradient-to-t from-black/90 via-black/50 to-transparent flex items-end justify-between gap-2">
                        <span className="text-xs font-medium text-white truncate">
                          {entry.guest_name}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-white/80 shrink-0">
                          <Heart className="w-2.5 h-2.5" />
                          {entry.likes_count}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {hasMore && (
                <div className="flex justify-center pb-4">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void fetchPage(entries.length, true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 hover:border-emerald-500/50 bg-[#0d131f] px-4 py-2 text-xs font-mono text-slate-200 transition"
                  >
                    {loadingMore ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <span>+ load more photos</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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
            if (idx !== -1) selectPhotoByIndex(idx);
            setLiveToastEntry(null);
          }}
          onDismiss={() => setLiveToastEntry(null)}
        />
      )}
    </div>
  );
}
