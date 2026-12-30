"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Camera,
  Heart,
  Share2,
  Download,
  Check,
  Loader2,
  RefreshCw,
  AlertTriangle,
  Maximize2,
  LayoutGrid,
  X,
  Search,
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
import { RELATION_TAGS, type GuestbookEntry } from "@/types/database";
import { PhotoModal } from "./PhotoModal";
import { LiveUploadToast } from "./LiveUploadToast";
import { SafeImage } from "@/components/ui/SafeImage";
import { formatSmartWrap } from "@/lib/smartWrap";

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
  const [gridSearch, setGridSearch] = useState("");
  const [gridTagFilter, setGridTagFilter] = useState<string>("ALL");
  const [liveToastEntry, setLiveToastEntry] = useState<GuestbookEntry | null>(
    null
  );

  const stripRef = useRef<HTMLDivElement>(null);
  const halfRef = useRef<HTMLDivElement>(null);
  const isStripPaused = useRef<boolean>(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRemainder = useRef<number>(0);
  const totalCountRef = useRef<number>(0);
  const handledInitialPhotoRef = useRef<string | null>(null);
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
          totalCountRef.current = payload.count;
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

  // Handle shared ?photo=<id> link (only once per initialPhotoId after initial load)
  useEffect(() => {
    if (!initialPhotoId || !configured || loading) return;
    if (handledInitialPhotoRef.current === initialPhotoId) return;
    handledInitialPhotoRef.current = initialPhotoId;

    const idx = entries.findIndex((e) => e.id === initialPhotoId);
    if (idx !== -1) {
      const t = setTimeout(() => {
        setHeroIndex(idx);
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
          setModalEntry(item);
        }
      })
      .catch(() => null);
  }, [initialPhotoId, entries, configured, loading]);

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
            totalCountRef.current = Math.max(totalCountRef.current + 1, next.length);
            onCountChange?.(totalCountRef.current);
            return next;
          });

          if (latestMine === newEntry.id) {
            setMyLatestId(newEntry.id);
            setHeroIndex(0);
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
            const exists = prev.some((e) => e.id === updated.id);
            if (!updated.is_visible) {
              if (!exists) return prev;
              const next = prev.filter((e) => e.id !== updated.id);
              totalCountRef.current = Math.max(0, totalCountRef.current - 1);
              onCountChange?.(totalCountRef.current);
              return next;
            }
            if (!exists) {
              const next = [updated, ...prev];
              totalCountRef.current = Math.max(totalCountRef.current + 1, next.length);
              onCountChange?.(totalCountRef.current);
              return next;
            }
            return prev.map((e) => (e.id === updated.id ? updated : e));
          });
          setModalEntry((cur) => {
            if (cur?.id !== updated.id) return cur;
            return updated.is_visible ? updated : null;
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "guestbook_entries",
        },
        (payload) => {
          const deletedId = (payload.old as { id?: string })?.id;
          if (!deletedId) return;
          setEntries((prev) => {
            if (!prev.some((e) => e.id === deletedId)) return prev;
            const next = prev.filter((e) => e.id !== deletedId);
            totalCountRef.current = Math.max(0, totalCountRef.current - 1);
            onCountChange?.(totalCountRef.current);
            return next;
          });
          setModalEntry((cur) => (cur?.id === deletedId ? null : cur));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [onCountChange]);

  // Ensure one loop cycle is wide enough even with 2-3 photos
  const loopCycle = useMemo(() => {
    if (entries.length <= 1) return entries;
    const minItems = 4;
    const repeats = Math.max(1, Math.ceil(minItems / entries.length));
    const list: { entry: GuestbookEntry; originalIndex: number }[] = [];
    for (let r = 0; r < repeats; r++) {
      entries.forEach((entry, idx) => {
        list.push({ entry, originalIndex: idx });
      });
    }
    return list;
  }, [entries]);

  const filteredGridEntries = useMemo(() => {
    const q = gridSearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (gridTagFilter !== "ALL") {
        if (gridTagFilter === "Other") {
          const isKnown = (RELATION_TAGS as readonly string[]).includes(
            entry.relation_tag || ""
          );
          if (entry.relation_tag !== "Other" && isKnown) return false;
          if (!entry.relation_tag) return false;
        } else if (entry.relation_tag !== gridTagFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        entry.guest_name.toLowerCase().includes(q) ||
        (entry.message || "").toLowerCase().includes(q) ||
        (entry.relation_tag || "").toLowerCase().includes(q)
      );
    });
  }, [entries, gridSearch, gridTagFilter]);

  // Seamless infinite loop auto-drift for bottom friendship strip ONLY
  useEffect(() => {
    if (entries.length <= 1 || modalEntry || showAllGrid) return;

    let rafId: number;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(50, now - lastTime);
      lastTime = now;

      const el = stripRef.current;
      const halfWidth = halfRef.current?.offsetWidth ?? 0;

      if (el && halfWidth > 0 && !isStripPaused.current) {
        scrollRemainder.current += (dt * 32) / 1000;
        const wholePx = Math.floor(scrollRemainder.current);
        if (wholePx >= 1) {
          scrollRemainder.current -= wholePx;
          el.scrollLeft += wholePx;
          if (el.scrollLeft >= halfWidth) {
            el.scrollLeft -= halfWidth;
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [entries.length, modalEntry, showAllGrid]);

  const pauseStripBriefly = (ms = 3000) => {
    isStripPaused.current = true;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = setTimeout(() => {
      isStripPaused.current = false;
    }, ms);
  };

  // Seamless manual wrap-around when scrolling manually
  const handleStripScroll = () => {
    const el = stripRef.current;
    const halfWidth = halfRef.current?.offsetWidth ?? 0;
    if (!el || halfWidth <= 0) return;

    if (el.scrollLeft >= halfWidth) {
      el.scrollLeft -= halfWidth;
    } else if (el.scrollLeft <= 1 && isStripPaused.current) {
      el.scrollLeft += halfWidth;
    }
  };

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

  const selectPhotoByIndex = (idx: number) => {
    pauseStripBriefly(3500);
    setHeroIndex(idx);
  };

  const handleStripWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!stripRef.current) return;
    pauseStripBriefly(3000);
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      stripRef.current.scrollLeft += e.deltaY;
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
      <div className="w-full max-w-xl mx-auto px-4 pt-3 pb-4 flex-1 flex flex-col gap-3">
        <div className="flex-1 min-h-[380px] rounded-3xl bg-slate-900/70 animate-pulse" />
        <div className="flex gap-3 overflow-hidden -mt-8 px-2">
          <div className="w-44 h-28 rounded-2xl bg-slate-800/90 shrink-0 animate-pulse" />
          <div className="w-44 h-28 rounded-2xl bg-slate-800/90 shrink-0 animate-pulse" />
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
          aria-label="ถ่ายรูป"
          title="ถ่ายรูป"
          className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 shadow-xl shadow-emerald-500/25 transition"
        >
          <Camera className="w-7 h-7" />
        </Link>
      </div>
    );
  }

  const safeHeroIndex = Math.min(heroIndex, entries.length - 1);
  const current = entries[safeHeroIndex];
  const isCurrentLiked = likedIds.has(current.id);
  const isCurrentMine = current.id === myLatestId;

  const renderFriendshipCard = (
    entry: GuestbookEntry,
    originalIndex: number,
    keyPrefix: string,
    indexInLoop: number
  ) => {
    const isHero = originalIndex === safeHeroIndex;
    const isMine = entry.id === myLatestId;
    const tiltClass = indexInLoop % 2 === 0 ? "-rotate-1" : "rotate-1";

    return (
      <button
        key={`${keyPrefix}-${entry.id}-${indexInLoop}`}
        type="button"
        onClick={() => selectPhotoByIndex(originalIndex)}
        aria-label={`View photo by ${entry.guest_name}`}
        className={`relative w-[43vw] max-w-[196px] h-[112px] sm:h-[128px] shrink-0 rounded-2xl overflow-hidden bg-slate-900 shadow-[0_12px_28px_rgba(0,0,0,0.85)] border-2 transition-all duration-200 ${tiltClass} hover:rotate-0 ${
          isHero
            ? "border-emerald-400 scale-[1.03] z-10"
            : "border-[#090d16] ring-1 ring-white/15 opacity-90 hover:opacity-100"
        }`}
      >
        <SafeImage
          src={entry.thumb_image_url}
          alt={entry.guest_name}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
        />
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-2 py-1.5 text-[11px] font-medium text-white truncate text-left">
          {isMine ? "ของคุณ" : entry.guest_name}
        </span>
      </button>
    );
  };

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-2.5 pb-4 flex-1 flex flex-col">
      {/* Tinder-style Floating Borderless Hero Card */}
      <section className="relative flex-1 min-h-[420px] rounded-3xl overflow-hidden bg-[#060910] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.95)] ring-1 ring-white/[0.05] select-none">
        <SafeImage
          key={current.id}
          src={current.thumb_image_url}
          alt={`Photo by ${current.guest_name}`}
          onClick={() => setModalEntry(current)}
          className="absolute inset-0 w-full h-full object-cover object-center cursor-pointer transition-opacity duration-300"
        />

        {isCurrentMine && (
          <div className="absolute top-3.5 left-3.5 z-10">
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-semibold shadow">
              รูปของคุณ
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setModalEntry(current)}
          aria-label="Expand full photo"
          className="absolute top-3.5 right-3.5 z-10 p-2 rounded-full bg-black/45 hover:bg-black/75 backdrop-blur-sm text-white/90 transition"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        {/* Bottom Black Gradient Fade + Large Name + Tinder-style Circular Action Buttons */}
        <div className="absolute inset-x-0 bottom-0 pt-32 pb-9 px-5 bg-gradient-to-t from-black/95 via-black/75 to-transparent pointer-events-none">
          <div className="space-y-3 pointer-events-auto">
            <div className="space-y-1.5 text-white min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="min-w-0 truncate text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight drop-shadow">
                  {current.guest_name}
                </h2>
                {current.relation_tag && (
                  <span className="shrink-0 font-mono text-xs px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-sm text-emerald-300">
                    {current.relation_tag}
                  </span>
                )}
              </div>
              {current.message && (
                <p className="text-sm sm:text-base text-white/95 line-clamp-2 [overflow-wrap:anywhere] text-pretty max-w-xl leading-relaxed drop-shadow">
                  {formatSmartWrap(current.message)}
                </p>
              )}
            </div>

            {/* Tinder-style Centered Circular Action Buttons */}
            <div className="flex items-center justify-center gap-5 pt-1">
              <button
                type="button"
                onClick={() => void handleShare(current)}
                aria-label="แชร์รูป"
                title="แชร์"
                className="w-14 h-14 rounded-full bg-black/60 hover:bg-black/80 active:scale-95 border border-cyan-400/35 backdrop-blur-md text-cyan-300 flex items-center justify-center shadow-lg transition"
              >
                {copiedId === current.id ? (
                  <Check className="w-6 h-6 text-emerald-400" />
                ) : (
                  <Share2 className="w-6 h-6" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleToggleLike(current.id)}
                aria-label="ถูกใจ"
                title="ถูกใจ"
                className={`relative w-16 h-16 rounded-full active:scale-95 backdrop-blur-md flex items-center justify-center shadow-xl transition ${
                  isCurrentLiked
                    ? "bg-rose-500 border border-rose-300/60 text-white shadow-rose-500/30"
                    : "bg-black/65 hover:bg-black/85 border border-rose-400/45 text-rose-400"
                }`}
              >
                <Heart
                  className={`w-7 h-7 ${
                    isCurrentLiked ? "fill-white" : ""
                  }`}
                />
                <span
                  className={`absolute -top-1 -right-1 min-w-[24px] h-[24px] px-1.5 rounded-full font-mono text-[11px] font-bold flex items-center justify-center shadow ${
                    isCurrentLiked
                      ? "bg-white text-rose-600"
                      : "bg-rose-500 text-white"
                  }`}
                >
                  {current.likes_count}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownload(current)}
                disabled={downloadingId === current.id}
                aria-label="ดาวน์โหลดรูป"
                title="ดาวน์โหลด"
                className="w-14 h-14 rounded-full bg-black/60 hover:bg-black/80 active:scale-95 border border-emerald-400/35 backdrop-blur-md text-emerald-400 disabled:opacity-50 flex items-center justify-center shadow-lg transition"
              >
                {downloadingId === current.id ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <Download className="w-6 h-6" />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping Friendship Collage Strip (Infinite Loop, ~2 large photos visible) */}
      <section className="relative z-20 -mt-5 shrink-0 space-y-2.5">
        {entries.length === 1 ? (
          <div className="flex justify-center py-1">
            {renderFriendshipCard(entries[0], 0, "single", 0)}
          </div>
        ) : (
          <div
            ref={stripRef}
            onScroll={handleStripScroll}
            onWheel={handleStripWheel}
            onTouchStart={() => pauseStripBriefly(4000)}
            onMouseEnter={() => pauseStripBriefly(10000)}
            onMouseLeave={() => pauseStripBriefly(800)}
            className="w-full flex items-center overflow-x-auto no-scrollbar py-2"
          >
            {/* First half (measured for seamless infinite wrap) */}
            <div ref={halfRef} className="flex items-center gap-3 pr-3 shrink-0">
              {(loopCycle as { entry: GuestbookEntry; originalIndex: number }[]).map(
                ({ entry, originalIndex }, idx) =>
                  renderFriendshipCard(entry, originalIndex, "a", idx)
              )}
            </div>

            {/* Identical second half for seamless infinite loop */}
            <div className="flex items-center gap-3 pr-3 shrink-0">
              {(loopCycle as { entry: GuestbookEntry; originalIndex: number }[]).map(
                ({ entry, originalIndex }, idx) =>
                  renderFriendshipCard(entry, originalIndex, "b", idx)
              )}
            </div>
          </div>
        )}

        {/* Bottom Action Bar: Large Icon-Only Camera Button overlapping bottom edge of strip without blocking strip taps */}
        <div className="relative z-30 -mt-7 flex items-end justify-between gap-2 text-[11px] font-mono text-slate-400 pointer-events-none">
          <div className="flex items-center gap-2 min-w-[76px] pb-1.5 pointer-events-auto">
            <span>
              [{safeHeroIndex + 1}/{entries.length}]
            </span>
            {hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void fetchPage(entries.length, true)}
                className="text-emerald-400 hover:text-emerald-300 disabled:opacity-50 transition"
              >
                {loadingMore ? "..." : "+ เพิ่ม"}
              </button>
            )}
          </div>

          <Link
            href="/upload"
            aria-label="ถ่ายรูป"
            title="ถ่ายรูป"
            className="pointer-events-auto inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 hover:from-emerald-300 hover:to-teal-400 hover:-translate-y-0.5 active:scale-95 text-slate-950 shadow-[0_14px_32px_rgba(0,0,0,0.9),0_6px_22px_rgba(16,185,129,0.45)] transition"
          >
            <Camera className="w-7 h-7" />
          </Link>

          <div className="min-w-[76px] flex justify-end pb-1 pointer-events-auto">
            <button
              type="button"
              onClick={() => setShowAllGrid(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0f1624] hover:bg-slate-800 px-3 py-1.5 text-[11px] text-slate-300 hover:text-emerald-300 transition"
            >
              <LayoutGrid className="w-3 h-3" />
              <span>ทั้งหมด</span>
            </button>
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
              <span className="text-xs font-semibold text-emerald-400">
                รูปภาพทั้งหมด ({filteredGridEntries.length}/{entries.length})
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

            <div className="px-4 py-3 border-b border-slate-800/60 bg-[#090d16]/70 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={gridSearch}
                  onChange={(e) => setGridSearch(e.target.value)}
                  placeholder="ค้นหาชื่อเพื่อน หรือคำอวยพร..."
                  className="w-full rounded-xl border border-slate-800 bg-[#0d131f] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {["ALL", ...RELATION_TAGS].map((tag) => {
                  const active = gridTagFilter === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setGridTagFilter(tag)}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-mono border transition ${
                        active
                          ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-300"
                          : "bg-[#0d131f] border-slate-800 text-slate-400 hover:border-slate-700"
                      }`}
                    >
                      {tag === "ALL" ? "ทั้งหมด" : tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {filteredGridEntries.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-12">
                  ไม่พบรูปที่ตรงกับการค้นหา
                </p>
              ) : null}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {filteredGridEntries.map((entry) => {
                  const idx = entries.findIndex((e) => e.id === entry.id);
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
                      className={`group relative aspect-[4/3] rounded-2xl overflow-hidden bg-slate-900 text-left transition ${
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
                        <span className="absolute top-2 left-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-slate-950">
                          ของคุณ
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
                    className="inline-flex items-center gap-2 rounded-full bg-[#0d131f] hover:bg-slate-800 px-4 py-2 text-xs font-mono text-slate-200 transition"
                  >
                    {loadingMore ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <span>โหลดรูปเพิ่มเติม</span>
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
