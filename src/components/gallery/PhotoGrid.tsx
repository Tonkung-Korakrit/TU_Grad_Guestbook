"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Camera,
  ImagePlus,
  Heart,
  Send,
  ImageDown,
  Check,
  Loader2,
  RefreshCw,
  AlertTriangle,
  SearchSparkles,
  LayoutGrid,
  X,
  Search,
  MessageSquareQuote,
  ChevronLeft,
  ChevronRight,
  Layers,
  GraduationCap,
  Clock,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  getClientFingerprint,
  getLikedEntryIds,
  getMyEntryIds,
  getMyLatestEntryId,
  removeMyEntryId,
  toggleLikedEntryId,
} from "@/lib/clientFingerprint";
import { enqueuePendingUpload, removePendingUpload } from "@/lib/offlineQueue";
import { retryFetch } from "@/lib/retryFetch";
import { shareGuestbookEntry } from "@/lib/shareHelper";
import { triggerDownload } from "@/lib/imageProcessor";
import {
  MAX_BATCH_PHOTOS,
  setPendingPickedFiles,
} from "@/lib/pendingFileStore";
import { getEntryMediaItems } from "@/lib/mediaHelpers";
import {
  formatRelationTagDisplay,
  getRelationBadgeColorClass,
} from "@/lib/relationHelpers";
import { RELATION_TAGS, type GuestbookEntry } from "@/types/database";
import { PhotoModal, formatThaiDateTime } from "./PhotoModal";
import { LiveUploadToast } from "./LiveUploadToast";
import { HomeGallerySkeleton } from "./HomeGallerySkeleton";
import { InAppCameraModal } from "@/components/camera/InAppCameraModal";
import { SafeImage } from "@/components/ui/SafeImage";
import { AnimalAvatar } from "@/components/ui/AnimalAvatar";
import { formatSmartWrap } from "@/lib/smartWrap";

const PAGE_SIZE = 12;
const FEED_CACHE_KEY = "grad_guestbook_feed_cache_v1";
const GRADUATE_DISPLAY_NAME =
  process.env.NEXT_PUBLIC_GRADUATE_NAME || "เจ้าตัว";

function isGraduateEntry(entry: GuestbookEntry): boolean {
  return Boolean(entry.is_graduate_post || entry.client_fingerprint === "admin");
}

function sortByCreatedAtDesc(list: GuestbookEntry[]): GuestbookEntry[] {
  return [...list].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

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
  initialEntries = null,
  initialCount,
  initialFilterTags,
  initialSharedEntry = null,
  onCountChange,
  refreshSignal = 0,
}: {
  initialEntries?: GuestbookEntry[] | null;
  initialCount?: number;
  initialFilterTags?: string[];
  initialSharedEntry?: GuestbookEntry | null;
  onCountChange?: (count: number) => void;
  refreshSignal?: number;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPhotoId = searchParams.get("photo");
  const quickCameraInputRef = useRef<HTMLInputElement>(null);
  const quickGalleryInputRef = useRef<HTMLInputElement>(null);
  const sheetTouchStartYRef = useRef<number | null>(null);
  const [showPickSheet, setShowPickSheet] = useState(false);
  const [sheetDragY, setSheetDragY] = useState(0);
  const [showCameraModal, setShowCameraModal] = useState(false);

  const handleQuickPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = Array.from(e.target.files || []).slice(0, MAX_BATCH_PHOTOS);
    if (rawFiles.length === 0) return;

    // Read file bytes into memory before resetting input / unmounting on navigation
    const materialized = await Promise.all(
      rawFiles.map(async (f) => {
        try {
          const buf = await f.arrayBuffer();
          return new File([buf], f.name, {
            type: f.type || "image/jpeg",
            lastModified: f.lastModified,
          });
        } catch {
          return f;
        }
      })
    );

    setPendingPickedFiles(materialized);
    e.target.value = "";
    router.push("/upload");
  };

  const [entries, setEntries] = useState<GuestbookEntry[]>(
    () => initialEntries ?? []
  );
  const [heroIndex, setHeroIndex] = useState(0);
  const [myLatestId, setMyLatestId] = useState<string | null>(null);
  const [myEntryIds, setMyEntryIds] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(initialEntries === null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(() =>
    initialEntries !== null
      ? initialEntries.length === PAGE_SIZE &&
        (typeof initialCount !== "number" ||
          initialEntries.length < initialCount)
      : true
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [modalEntry, setModalEntry] = useState<GuestbookEntry | null>(null);
  const [showAllGrid, setShowAllGrid] = useState(false);
  const [gridSearch, setGridSearch] = useState("");
  const [gridTagFilter, setGridTagFilter] = useState<string>("ALL");
  const [filterTags, setFilterTags] = useState<string[]>(() =>
    initialFilterTags && initialFilterTags.length > 0
      ? initialFilterTags
      : [...RELATION_TAGS]
  );
  const [searchResults, setSearchResults] = useState<GuestbookEntry[] | null>(null);
  const [searchTotalCount, setSearchTotalCount] = useState<number | null>(null);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchingDb, setSearchingDb] = useState(false);
  const [loadingMoreSearch, setLoadingMoreSearch] = useState(false);
  const [graduateEntries, setGraduateEntries] = useState<GuestbookEntry[]>([]);
  const [totalServerCount, setTotalServerCount] = useState<number | null>(() =>
    typeof initialCount === "number" ? initialCount : null
  );
  const [liveToastEntry, setLiveToastEntry] = useState<GuestbookEntry | null>(
    null
  );

  const stripRef = useRef<HTMLDivElement>(null);
  const halfRef = useRef<HTMLDivElement>(null);
  const isStripPaused = useRef<boolean>(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRemainder = useRef<number>(0);
  const totalCountRef = useRef<number>(initialCount ?? 0);
  const serverOffsetRef = useRef<number>(
    initialEntries ? initialEntries.length : 0
  );
  const loadingMoreRef = useRef<boolean>(false);
  const loadingMoreSearchRef = useRef<boolean>(false);
  const desktopGridRootRef = useRef<HTMLDivElement>(null);
  const desktopGridSentinelRef = useRef<HTMLDivElement>(null);
  const allGridRootRef = useRef<HTMLDivElement>(null);
  const allGridSentinelRef = useRef<HTMLDivElement>(null);
  const hasSsrEntriesRef = useRef<boolean>(initialEntries !== null);
  const hasSsrTagsRef = useRef<boolean>(
    Boolean(initialFilterTags && initialFilterTags.length > 0)
  );
  const heroIndexRef = useRef<number>(0);
  const entriesRef = useRef<GuestbookEntry[]>([]);
  const handledInitialPhotoRef = useRef<string | null>(null);
  const heroSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    heroIndexRef.current = heroIndex;
  }, [heroIndex]);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  useEffect(() => {
    if (!showPickSheet) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowPickSheet(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showPickSheet]);

  useEffect(() => {
    if (!showAllGrid) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAllGrid(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showAllGrid]);

  const isGridFiltered =
    gridSearch.trim().length > 0 || gridTagFilter !== "ALL";

  const fetchDbSearch = useCallback(
    async (
      offset: number,
      append: boolean,
      signal?: AbortSignal
    ): Promise<void> => {
      const q = gridSearch.trim();
      const tag = gridTagFilter;
      if (!q && tag === "ALL") {
        setSearchResults(null);
        setSearchTotalCount(null);
        setSearchHasMore(false);
        return;
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSearchResults(null);
        setSearchTotalCount(null);
        setSearchHasMore(false);
        return;
      }

      if (append) {
        if (loadingMoreSearchRef.current) return;
        loadingMoreSearchRef.current = true;
        setLoadingMoreSearch(true);
      } else {
        setSearchingDb(true);
      }

      try {
        if (tag === "MY_POSTS") {
          const ids = getMyEntryIds();
          if (ids.length === 0) {
            setSearchResults([]);
            setSearchTotalCount(0);
            setSearchHasMore(false);
            return;
          }
          const res = await fetch(
            `/api/entries?ids=${encodeURIComponent(ids.join(","))}`,
            { signal }
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const payload = (await res.json()) as { entries?: GuestbookEntry[] };
          const qLower = q.toLowerCase();
          const filtered = (payload.entries || []).filter((entry) => {
            if (!qLower) return true;
            return (
              entry.guest_name.toLowerCase().includes(qLower) ||
              (entry.message || "").toLowerCase().includes(qLower) ||
              (entry.relation_tag || "").toLowerCase().includes(qLower)
            );
          });
          setSearchResults(filtered);
          setSearchTotalCount(filtered.length);
          setSearchHasMore(false);
          return;
        }

        const params = new URLSearchParams({
          offset: String(offset),
          limit: "24",
        });
        if (q) params.set("q", q);
        if (tag && tag !== "ALL") params.set("tag", tag);

        const res = await fetch(`/api/entries?${params.toString()}`, {
          signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as {
          entries?: GuestbookEntry[];
          count?: number;
        };
        const rows = payload.entries || [];
        const total =
          typeof payload.count === "number" ? payload.count : undefined;

        setSearchResults((prev) => {
          if (!append || !prev) return rows;
          const seen = new Set(prev.map((e) => e.id));
          return [...prev, ...rows.filter((r) => !seen.has(r.id))];
        });

        if (typeof total === "number") {
          setSearchTotalCount(total);
          setSearchHasMore(offset + rows.length < total);
        } else {
          setSearchHasMore(rows.length === 24);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        // Fallback cleanly to local filtering if network fails
        setSearchResults(null);
        setSearchTotalCount(null);
        setSearchHasMore(false);
      } finally {
        if (!signal?.aborted) {
          setSearchingDb(false);
          if (append) {
            loadingMoreSearchRef.current = false;
            setLoadingMoreSearch(false);
          }
        }
      }
    },
    [gridSearch, gridTagFilter]
  );

  useEffect(() => {
    if (!showAllGrid || !isGridFiltered) {
      return;
    }

    const controller = new AbortController();
    const delay = gridSearch.trim().length > 0 ? 280 : 0;
    const timer = setTimeout(() => {
      void fetchDbSearch(0, false, controller.signal);
    }, delay);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [showAllGrid, isGridFiltered, gridSearch, gridTagFilter, fetchDbSearch]);

  useEffect(() => {
    if (!showAllGrid || !configured) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const controller = new AbortController();
    fetch("/api/entries?graduate=1&limit=24", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { entries?: GuestbookEntry[] } | null) => {
        if (payload?.entries) {
          setGraduateEntries(payload.entries);
        }
      })
      .catch(() => null);

    return () => controller.abort();
  }, [showAllGrid, configured]);

  useEffect(() => {
    const t = setTimeout(() => {
      getClientFingerprint();
      setLikedIds(getLikedEntryIds());
      const localLatestId = getMyLatestEntryId();
      setMyLatestId(localLatestId);
      setMyEntryIds(new Set(getMyEntryIds()));

      if (hasSsrEntriesRef.current) {
        const ssrRows = entriesRef.current;
        if (ssrRows.length > 0) {
          try {
            localStorage.setItem(FEED_CACHE_KEY, JSON.stringify(ssrRows));
          } catch {
            // ignore storage quota
          }
        }
        if (localLatestId) {
          if (ssrRows.some((r) => r.id === localLatestId)) {
            setEntries((prev) => prioritizeMyLatest(prev, localLatestId));
          } else {
            fetch(`/api/entries?id=${encodeURIComponent(localLatestId)}`)
              .then((res) => (res.ok ? res.json() : null))
              .then((data: { entry?: GuestbookEntry } | null) => {
                if (data?.entry) {
                  const mine = data.entry;
                  setEntries((prev) => {
                    if (prev.some((e) => e.id === mine.id)) {
                      return prioritizeMyLatest(prev, localLatestId);
                    }
                    return prioritizeMyLatest([mine, ...prev], localLatestId);
                  });
                }
              })
              .catch(() => null);
          }
        }
      }
    }, 0);

    if (!hasSsrTagsRef.current) {
      fetch("/api/relation-tags")
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { tags?: string[] } | null) => {
          if (data?.tags && data.tags.length > 0) {
            setFilterTags(data.tags);
          }
        })
        .catch(() => null);
    }
    return () => clearTimeout(t);
  }, []);

  const fetchPage = useCallback(
    async (offset: number, append: boolean, silent = false) => {
      if (!configured) {
        setLoading(false);
        return;
      }

      if (append) {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else if (!silent) {
        setLoading(true);
      }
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

        const serverRows = payload.entries || [];
        let rows = serverRows;
        const nextServerOffset = append
          ? serverOffsetRef.current + serverRows.length
          : serverRows.length;
        serverOffsetRef.current = nextServerOffset;

        if (typeof payload.count === "number") {
          totalCountRef.current = payload.count;
          setTotalServerCount(payload.count);
          onCountChange?.(payload.count);
        }

        const totalKnown = totalCountRef.current;
        const moreAvailable =
          serverRows.length === PAGE_SIZE &&
          (totalKnown <= 0 || nextServerOffset < totalKnown);
        setHasMore(moreAvailable);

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

        if (!append && !silent) {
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
        if (append) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [configured, onCountChange]
  );

  useEffect(() => {
    if (hasSsrEntriesRef.current) return;
    const t = setTimeout(() => {
      void fetchPage(0, false);
    }, 0);
    return () => clearTimeout(t);
  }, [fetchPage]);

  // Smart prefetch when user swipes/browses near the end of loaded posts
  useEffect(() => {
    if (
      !configured ||
      loading ||
      !hasMore ||
      entries.length === 0 ||
      loadingMoreRef.current ||
      (typeof navigator !== "undefined" && !navigator.onLine)
    ) {
      return;
    }
    if (heroIndex >= entries.length - 3) {
      void fetchPage(serverOffsetRef.current, true);
    }
  }, [heroIndex, entries.length, hasMore, loading, configured, fetchPage]);

  // Auto-load next page when scrolling near bottom of PC right-column grid
  useEffect(() => {
    if (!hasMore || loading) return;
    const root = desktopGridRootRef.current;
    const sentinel = desktopGridSentinelRef.current;
    if (!root || !sentinel || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (obsEntries) => {
        if (
          obsEntries.some((e) => e.isIntersecting) &&
          !loadingMoreRef.current &&
          (typeof navigator === "undefined" || navigator.onLine)
        ) {
          void fetchPage(serverOffsetRef.current, true);
        }
      },
      { root, rootMargin: "80px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, entries.length, fetchPage]);

  // Auto-load next page when scrolling near bottom of All Photos Masonry modal
  useEffect(() => {
    if (!showAllGrid) return;
    const activeHasMore =
      isGridFiltered && searchResults !== null ? searchHasMore : hasMore;
    if (!activeHasMore) return;

    const root = allGridRootRef.current;
    const sentinel = allGridSentinelRef.current;
    if (!root || !sentinel || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (obsEntries) => {
        if (!obsEntries.some((e) => e.isIntersecting)) return;
        if (typeof navigator !== "undefined" && !navigator.onLine) return;

        if (isGridFiltered && searchResults !== null) {
          if (!loadingMoreSearchRef.current) {
            void fetchDbSearch(searchResults.length, true);
          }
        } else if (!loadingMoreRef.current) {
          void fetchPage(serverOffsetRef.current, true);
        }
      },
      { root, rootMargin: "180px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    showAllGrid,
    isGridFiltered,
    searchResults,
    searchHasMore,
    hasMore,
    fetchDbSearch,
    fetchPage,
  ]);

  useEffect(() => {
    if (refreshSignal <= 0) return;
    const t = setTimeout(() => {
      void fetchPage(0, false, true);
    }, 0);
    return () => clearTimeout(t);
  }, [refreshSignal, fetchPage]);

  // Handle shared ?photo=<id> link (preferring SSR-loaded initialSharedEntry)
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

    if (initialSharedEntry && initialSharedEntry.id === initialPhotoId) {
      const t = setTimeout(() => {
        setEntries((prev) => {
          if (prev.some((e) => e.id === initialSharedEntry.id)) return prev;
          return [initialSharedEntry, ...prev];
        });
        setHeroIndex(0);
        setModalEntry(initialSharedEntry);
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
  }, [initialPhotoId, initialSharedEntry, entries, configured, loading]);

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
          const rawNew = payload.new as GuestbookEntry;
          if (!rawNew.is_visible) return;
          const newEntry: GuestbookEntry = {
            ...rawNew,
            is_graduate_post:
              rawNew.is_graduate_post ?? rawNew.client_fingerprint === "admin",
          };

          const latestMine = getMyLatestEntryId();
          const currentViewingId =
            entriesRef.current[
              Math.min(heroIndexRef.current, Math.max(0, entriesRef.current.length - 1))
            ]?.id;

          setEntries((prev) => {
            if (prev.some((e) => e.id === newEntry.id)) return prev;
            serverOffsetRef.current += 1;
            return prioritizeMyLatest([newEntry, ...prev], latestMine);
          });
          if (!entriesRef.current.some((e) => e.id === newEntry.id)) {
            totalCountRef.current = Math.max(
              totalCountRef.current + 1,
              entriesRef.current.length + 1
            );
            setTotalServerCount(totalCountRef.current);
            onCountChange?.(totalCountRef.current);
          }

          if (latestMine === newEntry.id) {
            setMyLatestId(newEntry.id);
            setMyEntryIds(new Set(getMyEntryIds()));
            setHeroIndex(0);
          } else {
            if (currentViewingId) {
              setHeroIndex((curIdx) => {
                // Keep viewer anchored on the same card when someone else posts ahead of it
                const hadMineAtZero = latestMine && entriesRef.current[0]?.id === latestMine;
                if (hadMineAtZero && curIdx === 0) return 0;
                return curIdx + 1;
              });
            }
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
          const rawUpdated = payload.new as GuestbookEntry;
          const updated: GuestbookEntry = {
            ...rawUpdated,
            is_graduate_post:
              rawUpdated.is_graduate_post ??
              rawUpdated.client_fingerprint === "admin",
          };
          const existedBefore = entriesRef.current.some(
            (e) => e.id === updated.id
          );
          if (!updated.is_visible && existedBefore) {
            totalCountRef.current = Math.max(0, totalCountRef.current - 1);
            setTotalServerCount(totalCountRef.current);
            onCountChange?.(totalCountRef.current);
          } else if (updated.is_visible && !existedBefore) {
            totalCountRef.current = Math.max(
              totalCountRef.current + 1,
              entriesRef.current.length + 1
            );
            setTotalServerCount(totalCountRef.current);
            onCountChange?.(totalCountRef.current);
          }
          setEntries((prev) => {
            const exists = prev.some((e) => e.id === updated.id);
            if (!updated.is_visible) {
              return exists ? prev.filter((e) => e.id !== updated.id) : prev;
            }
            if (!exists) {
              return [updated, ...prev];
            }
            return prev.map((e) => (e.id === updated.id ? updated : e));
          });
          setGraduateEntries((prev) => {
            const isGrad = isGraduateEntry(updated);
            const exists = prev.some((e) => e.id === updated.id);
            if (!updated.is_visible || !isGrad) {
              return exists ? prev.filter((e) => e.id !== updated.id) : prev;
            }
            return exists
              ? prev.map((e) => (e.id === updated.id ? updated : e))
              : [updated, ...prev];
          });
          setSearchResults((prev) => {
            if (!prev) return prev;
            if (!updated.is_visible) {
              return prev.filter((e) => e.id !== updated.id);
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
          const existed = entriesRef.current.some((e) => e.id === deletedId);
          if (existed) {
            totalCountRef.current = Math.max(0, totalCountRef.current - 1);
            setTotalServerCount(totalCountRef.current);
            onCountChange?.(totalCountRef.current);
          }
          setEntries((prev) =>
            prev.some((e) => e.id === deletedId)
              ? prev.filter((e) => e.id !== deletedId)
              : prev
          );
          setGraduateEntries((prev) =>
            prev.some((e) => e.id === deletedId)
              ? prev.filter((e) => e.id !== deletedId)
              : prev
          );
          setSearchResults((prev) =>
            prev ? prev.filter((e) => e.id !== deletedId) : prev
          );
          removeMyEntryId(deletedId);
          setMyEntryIds(new Set(getMyEntryIds()));
          setMyLatestId(getMyLatestEntryId());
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
    const knownFilterTags = filterTags.filter((t) => t !== "Other");
    return entries.filter((entry) => {
      if (gridTagFilter !== "ALL") {
        if (gridTagFilter === "MY_POSTS") {
          if (entry.id !== myLatestId && !myEntryIds.has(entry.id)) {
            return false;
          }
        } else if (gridTagFilter === "Other") {
          const isKnown = knownFilterTags.includes(entry.relation_tag || "");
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
  }, [entries, filterTags, gridSearch, gridTagFilter, myEntryIds, myLatestId]);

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

    const queueOfflineLike = async () => {
      await enqueuePendingUpload({
        id: `like-${entryId}`,
        stage: "like",
        entryId,
        likeAction: nextLiked ? "increment" : "decrement",
        guestName: "",
        relationTag: null,
        message: null,
        clientFingerprint: getClientFingerprint(),
        createdAt: Date.now(),
      });
    };

    const supabase = getSupabaseClient();
    if (
      !supabase ||
      (typeof navigator !== "undefined" && !navigator.onLine)
    ) {
      await queueOfflineLike();
      return;
    }

    const rpcName = nextLiked ? "increment_like" : "decrement_like";
    try {
      const { error } = await supabase.rpc(rpcName, { entry_id: entryId });
      if (error) {
        console.warn(`[PhotoGrid] ${rpcName} queued offline:`, error.message);
        await queueOfflineLike();
      } else {
        void removePendingUpload(`like-${entryId}`);
      }
    } catch {
      await queueOfflineLike();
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

  const handleHeroTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    heroSwipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleHeroTouchEnd = (e: React.TouchEvent) => {
    if (!heroSwipeStartRef.current || entries.length <= 1) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - heroSwipeStartRef.current.x;
    const dy = touch.clientY - heroSwipeStartRef.current.y;
    heroSwipeStartRef.current = null;

    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      const safeIdx = Math.min(heroIndex, entries.length - 1);
      const nextIdx =
        dx < 0
          ? (safeIdx + 1) % entries.length
          : (safeIdx - 1 + entries.length) % entries.length;
      selectPhotoByIndex(nextIdx);
    }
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
    return <HomeGallerySkeleton />;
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

  const renderPickSourceSheet = () => (
    <>
      <input
        ref={quickCameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        onChange={handleQuickPickFile}
        className="hidden"
      />
      <input
        ref={quickGalleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleQuickPickFile}
        className="hidden"
      />

      <div
        aria-hidden={!showPickSheet}
        onClick={() => {
          if (!showPickSheet) return;
          setSheetDragY(0);
          setShowPickSheet(false);
        }}
        className={`fixed inset-0 z-40 overscroll-none flex items-end justify-center px-3 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-6 transition-colors duration-300 ease-out ${
          showPickSheet
            ? "bg-black/25 pointer-events-auto"
            : "bg-black/0 pointer-events-none"
        }`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => {
            if (!showPickSheet || e.touches.length !== 1) return;
            sheetTouchStartYRef.current = e.touches[0].clientY;
          }}
          onTouchMove={(e) => {
            if (
              !showPickSheet ||
              sheetTouchStartYRef.current === null ||
              e.touches.length !== 1
            ) {
              return;
            }
            const dy = e.touches[0].clientY - sheetTouchStartYRef.current;
            if (dy > 0) setSheetDragY(dy);
          }}
          onTouchEnd={(e) => {
            if (!showPickSheet) return;
            const startY = sheetTouchStartYRef.current;
            const endY = e.changedTouches[0]?.clientY;
            const dy =
              startY !== null && endY !== undefined ? endY - startY : sheetDragY;
            if (dy > 28) {
              setShowPickSheet(false);
            }
            sheetTouchStartYRef.current = null;
            setSheetDragY(0);
          }}
          onTouchCancel={() => {
            sheetTouchStartYRef.current = null;
            setSheetDragY(0);
          }}
          style={
            showPickSheet && sheetDragY > 0
              ? { transform: `translateY(${sheetDragY}px)` }
              : undefined
          }
          className={`w-full max-w-sm touch-none select-none ${
            sheetDragY > 0
              ? ""
              : "transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          } ${
            showPickSheet
              ? "translate-y-0 opacity-100"
              : "translate-y-[calc(100%+6rem)] opacity-0"
          }`}
        >
          <div className="rounded-2xl bg-[#0d1422] ring-1 ring-white/15 border-t border-white/25 shadow-[0_14px_40px_rgba(0,0,0,0.85)] overflow-hidden">
            {/* Top drag handle + X close */}
            <div className="relative flex items-center justify-center pt-2 pb-1 px-3 touch-none">
              <div className="w-10 h-1 rounded-full bg-white/25" />
              <button
                type="button"
                tabIndex={showPickSheet ? 0 : -1}
                onClick={() => {
                  setSheetDragY(0);
                  setShowPickSheet(false);
                }}
                aria-label="ปิดเมนู"
                className="absolute right-2 top-1.5 p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Compact 2-column row: ถ่ายรูป | เลือกรูป */}
            <div className="grid grid-cols-2 divide-x divide-white/10 border-t border-white/[0.06]">
              <button
                type="button"
                tabIndex={showPickSheet ? 0 : -1}
                onClick={() => {
                  setSheetDragY(0);
                  setShowPickSheet(false);
                  setShowCameraModal(true);
                }}
                className="flex items-center justify-center gap-2 py-3.5 px-3 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/10 active:scale-[0.98] transition"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>ถ่ายรูป</span>
              </button>

              <button
                type="button"
                tabIndex={showPickSheet ? 0 : -1}
                onClick={() => {
                  setSheetDragY(0);
                  setShowPickSheet(false);
                  quickGalleryInputRef.current?.click();
                }}
                className="flex items-center justify-center gap-2 py-3.5 px-3 text-sm font-semibold text-cyan-300 hover:bg-cyan-500/10 active:scale-[0.98] transition"
              >
                <ImagePlus className="w-4 h-4 shrink-0" />
                <span>เลือกรูป</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {showCameraModal && (
        <InAppCameraModal
          onCapture={(file) => {
            setShowCameraModal(false);
            setPendingPickedFiles([file]);
            router.push("/upload");
          }}
          onClose={() => setShowCameraModal(false)}
          onFallbackNativeCamera={() => quickCameraInputRef.current?.click()}
        />
      )}
    </>
  );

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
        <button
          type="button"
          onClick={() => setShowPickSheet(true)}
          aria-label="ถ่ายรูป"
          title="ถ่ายรูป"
          className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 shadow-xl shadow-emerald-500/25 transition"
        >
          <Camera className="w-7 h-7" />
        </button>
        {renderPickSourceSheet()}
      </div>
    );
  }

  const safeHeroIndex = Math.min(heroIndex, entries.length - 1);
  const current = entries[safeHeroIndex];
  const currentMedia = getEntryMediaItems(current);
  const isCurrentLiked = likedIds.has(current.id);
  const isCurrentMine =
    current.id === myLatestId || myEntryIds.has(current.id);

  const renderFriendshipCard = (
    entry: GuestbookEntry,
    originalIndex: number,
    keyPrefix: string,
    indexInLoop: number
  ) => {
    const isHero = originalIndex === safeHeroIndex;
    const isMine = entry.id === myLatestId || myEntryIds.has(entry.id);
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

  const goToPrevHero = () => {
    if (entries.length <= 1) return;
    selectPhotoByIndex((safeHeroIndex - 1 + entries.length) % entries.length);
  };

  const goToNextHero = () => {
    if (entries.length <= 1) return;
    selectPhotoByIndex((safeHeroIndex + 1) % entries.length);
  };

  return (
    <div className="w-full max-w-lg md:max-w-xl lg:max-w-6xl mx-auto px-2.5 sm:px-4 lg:px-6 pt-2 sm:pt-3 lg:py-6 pb-24 lg:pb-6 flex-1 flex flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:gap-8 lg:items-start">
      {renderPickSourceSheet()}
      {/* Left Column (iPad Landscape / PC) / Main Card (Mobile & iPad Portrait) */}
      <div className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-8 -inset-y-5 rounded-[44px] bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.22)_0%,rgba(16,185,129,0.16)_38%,transparent_72%)] blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 -bottom-5 h-12 rounded-full bg-black/95 blur-xl"
        />

        <section className="relative rounded-2xl sm:rounded-3xl overflow-hidden bg-[#111928] ring-1 ring-white/[0.08] border-t border-white/25 shadow-[0_38px_85px_-8px_rgba(0,0,0,1),0_22px_48px_-10px_rgba(0,0,0,0.95),0_14px_38px_-12px_rgba(16,185,129,0.24)] select-none">
          {/* IG-style Post Header */}
          <div className="flex items-center justify-between gap-2.5 px-4 py-2.5 border-b border-white/[0.07] bg-[#0c121e]">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <AnimalAvatar
                seed={current.author_avatar_seed || current.id}
                alt={current.guest_name}
                className="w-8 h-8 sm:w-9 sm:h-9"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 min-w-0">
                  <h2 className="min-w-0 truncate font-bold text-sm sm:text-base text-white leading-snug">
                    {current.guest_name}
                  </h2>
                  {isCurrentMine && (
                    <span className="shrink-0 text-[10px] px-1.5 min-[360px]:px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-semibold">
                      ของคุณ
                    </span>
                  )}
                  {current.relation_tag && (
                    <span
                      className={`shrink-0 max-w-[110px] min-[380px]:max-w-[150px] truncate font-mono text-[10px] px-1.5 min-[360px]:px-2 py-0.5 rounded-full ${getRelationBadgeColorClass(
                        current.relation_tag
                      )}`}
                    >
                      {formatRelationTagDisplay(current.relation_tag)}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 leading-tight mt-0.5">
                  {formatThaiDateTime(current.created_at)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setModalEntry(current)}
              aria-label="Expand full photo"
              title="ดูภาพเต็มขนาด & ซูม"
              className="shrink-0 p-2 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition"
            >
              <SearchSparkles className="w-4 h-4" />
            </button>
          </div>

          {/* Full-width Uncropped Image + Desktop Prev/Next Arrows + Bottom-Right 1-Line Message Pill */}
          <div
            onTouchStart={handleHeroTouchStart}
            onTouchEnd={handleHeroTouchEnd}
            className="group/hero relative w-full bg-[#05070c] overflow-hidden"
          >
            <SafeImage
              key={current.id}
              src={current.thumb_image_url}
              alt={`Photo by ${current.guest_name}`}
              onClick={() => setModalEntry(current)}
              className="block w-full h-auto cursor-pointer transition-opacity duration-300"
            />

            {currentMedia.length > 1 && (
              <button
                type="button"
                onClick={() => setModalEntry(current)}
                title={`อัลบั้มนี้มี ${currentMedia.length} รูป — แตะเพื่อดูทั้งหมด`}
                className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md ring-1 ring-white/20 px-2.5 py-1 font-mono text-[11px] font-medium text-white shadow transition"
              >
                <Layers className="w-3.5 h-3.5 text-emerald-300" />
                <span>{currentMedia.length}</span>
              </button>
            )}

            {entries.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goToPrevHero();
                  }}
                  aria-label="โพสต์ก่อนหน้า"
                  className="hidden lg:flex absolute left-2 top-1/2 -translate-y-1/2 z-10 p-2 text-white/80 hover:text-white opacity-0 group-hover/hero:opacity-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] transition"
                >
                  <ChevronLeft className="w-7 h-7" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goToNextHero();
                  }}
                  aria-label="โพสต์ถัดไป"
                  className="hidden lg:flex absolute right-2 top-1/2 -translate-y-1/2 z-10 p-2 text-white/80 hover:text-white opacity-0 group-hover/hero:opacity-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] transition"
                >
                  <ChevronRight className="w-7 h-7" />
                </button>
              </>
            )}

            {current.message && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setModalEntry(current);
                }}
                title="แตะเพื่ออ่านคำอวยพรเต็ม"
                className="lg:hidden absolute bottom-9 min-[360px]:bottom-11 right-2 min-[360px]:right-2.5 sm:right-3 z-10 max-w-[78%] min-[360px]:max-w-[74%] inline-flex items-center gap-1.5 rounded-full bg-slate-950/55 hover:bg-slate-950/75 backdrop-blur-md ring-1 ring-white/20 px-2.5 py-1 min-[360px]:px-3 min-[360px]:py-1.5 text-left shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition"
              >
                <MessageSquareQuote className="w-3.5 h-3.5 shrink-0 text-amber-300 -scale-x-100" />
                <span className="truncate text-[11px] sm:text-xs font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  {formatSmartWrap(current.message)}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Larger Action Buttons floating across the curved bottom edge of the image */}
        <div className="relative z-20 -mt-7 min-[360px]:-mt-8 flex items-center justify-center gap-3.5 min-[360px]:gap-5 px-3 min-[360px]:px-4 pointer-events-none">
          <button
            type="button"
            onClick={() => void handleShare(current)}
            aria-label="แชร์รูป"
            title="แชร์"
            className="pointer-events-auto w-12 h-12 min-[360px]:w-14 min-[360px]:h-14 sm:w-15 sm:h-15 rounded-full bg-[#111928]/95 hover:bg-[#19243a] active:scale-95 border border-cyan-400/55 backdrop-blur-md text-cyan-300 flex items-center justify-center shadow-[0_14px_30px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.22)] transition"
          >
            {copiedId === current.id ? (
              <Check className="w-5 h-5 min-[360px]:w-6 min-[360px]:h-6 text-emerald-400" />
            ) : (
              <Send className="w-5 h-5 min-[360px]:w-6 min-[360px]:h-6" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleToggleLike(current.id)}
            aria-label="ถูกใจ"
            title="ถูกใจ"
            className={`pointer-events-auto relative w-[60px] h-[60px] min-[360px]:w-[68px] min-[360px]:h-[68px] sm:w-[72px] sm:h-[72px] rounded-full active:scale-95 backdrop-blur-md flex items-center justify-center shadow-[0_18px_36px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.26)] transition ${
              isCurrentLiked
                ? "bg-rose-500 border border-rose-300/80 text-white shadow-[0_16px_36px_rgba(244,63,94,0.45),inset_0_1px_0_rgba(255,255,255,0.3)]"
                : "bg-[#111928]/95 hover:bg-[#19243a] border border-rose-400/60 text-rose-400"
            }`}
          >
            <Heart
              className={`w-6 h-6 min-[360px]:w-7 min-[360px]:h-7 sm:w-8 sm:h-8 ${
                isCurrentLiked ? "fill-white" : ""
              }`}
            />
            <span
              className={`absolute -top-1 -right-1 min-w-[22px] min-[360px]:min-w-[24px] h-[22px] min-[360px]:h-[24px] px-1.5 rounded-full font-mono text-[11px] min-[360px]:text-xs font-bold flex items-center justify-center shadow ${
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
            className="pointer-events-auto w-12 h-12 min-[360px]:w-14 min-[360px]:h-14 sm:w-15 sm:h-15 rounded-full bg-[#111928]/95 hover:bg-[#19243a] active:scale-95 border border-emerald-400/55 backdrop-blur-md text-emerald-400 disabled:opacity-50 flex items-center justify-center shadow-[0_14px_30px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.22)] transition"
          >
            {downloadingId === current.id ? (
              <Loader2 className="w-5 h-5 min-[360px]:w-6 min-[360px]:h-6 animate-spin" />
            ) : (
              <ImageDown className="w-5 h-5 min-[360px]:w-6 min-[360px]:h-6" />
            )}
          </button>
        </div>
      </div>

      {/* Right Column (iPad Landscape & PC >= lg): Full Message + Quick Grid + Upload CTA */}
      <aside className="hidden lg:flex flex-col gap-4 sticky top-20 rounded-3xl bg-[#0d1422]/90 backdrop-blur-md ring-1 ring-white/[0.08] border-t border-white/15 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
        {/* Upload CTA */}
        <button
          type="button"
          onClick={() => setShowPickSheet(true)}
          className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 active:scale-[0.99] text-slate-950 font-bold py-3.5 px-5 text-sm shadow-lg shadow-emerald-500/25 transition"
        >
          <Camera className="w-5 h-5" />
          <span>ถ่ายรูป / ส่งคำอวยพร</span>
        </button>

        {/* Active Entry Full Message Preview */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
              <MessageSquareQuote className="w-4 h-4 -scale-x-100" />
              <span>คำอวยพรจาก {current.guest_name}</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              [{safeHeroIndex + 1}/{entries.length}]
            </span>
          </div>
          {current.message ? (
            <p className="text-sm text-slate-100 leading-[1.75] whitespace-pre-wrap [overflow-wrap:anywhere] text-pretty max-h-32 overflow-y-auto pr-1">
              {formatSmartWrap(current.message)}
            </p>
          ) : (
            <p className="text-xs text-slate-500 font-mono">
              &gt;_ ส่งภาพถ่ายร่วมแสดงความยินดี
            </p>
          )}
        </div>

        {/* Interactive Photo Switcher Grid */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">
              รูปภาพร่วมยินดี ({entries.length})
            </span>
            <button
              type="button"
              onClick={() => setShowAllGrid(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] px-3 py-1 text-[11px] text-slate-200 hover:text-emerald-300 transition"
            >
              <LayoutGrid className="w-3 h-3" />
              <span>ค้นหา / ดูทั้งหมด</span>
            </button>
          </div>

          <div
            ref={desktopGridRootRef}
            className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1"
          >
            {entries.map((entry, idx) => {
              const isHero = idx === safeHeroIndex;
              const isMine = entry.id === myLatestId || myEntryIds.has(entry.id);
              return (
                <button
                  key={`desktop-grid-${entry.id}`}
                  type="button"
                  onClick={() => selectPhotoByIndex(idx)}
                  className={`group relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-900 text-left transition ${
                    isHero
                      ? "ring-2 ring-emerald-400 shadow-lg shadow-emerald-500/20"
                      : "ring-1 ring-white/10 opacity-80 hover:opacity-100 hover:ring-white/30"
                  }`}
                >
                  <SafeImage
                    src={entry.thumb_image_url}
                    alt={entry.guest_name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-2 py-1 text-[10px] font-medium text-white truncate">
                    {isMine ? "ของคุณ" : entry.guest_name}
                  </span>
                </button>
              );
            })}
            {hasMore && (
              <div
                ref={desktopGridSentinelRef}
                aria-hidden="true"
                className="col-span-full h-1"
              />
            )}
          </div>

          {hasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchPage(serverOffsetRef.current, true)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 hover:border-emerald-500/40 bg-white/[0.03] hover:bg-white/[0.06] py-2 text-xs font-mono text-emerald-300 transition disabled:opacity-50"
            >
              {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{loadingMore ? "กำลังโหลด..." : "+ โหลดรูปเพิ่มเติม"}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile & iPad Portrait (< lg): Friendship Collage Strip */}
      <section className="lg:hidden relative z-20 mt-3.5 px-1 sm:px-0 shrink-0 space-y-2.5">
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

      </section>

      {/* Mobile & iPad Portrait (< lg): Fixed Bottom Bar with raised Camera CTA */}
      <nav
        aria-label="Gallery navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#090d16]/88 backdrop-blur-lg shadow-[0_-12px_36px_rgba(0,0,0,0.75)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-lg md:max-w-xl mx-auto px-3 min-[360px]:px-4 h-15 min-[360px]:h-16 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
          <div className="flex items-center gap-1.5 min-[360px]:gap-2 flex-1 min-w-0">
            <span className="truncate">
              [{safeHeroIndex + 1}/{entries.length}]
            </span>
            {hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void fetchPage(serverOffsetRef.current, true)}
                className="shrink-0 inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 disabled:opacity-50 transition"
              >
                {loadingMore ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <span>+ เพิ่ม</span>
                )}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowPickSheet(true)}
            aria-label="ถ่ายรูป"
            title="ถ่ายรูป"
            className="shrink-0 -mt-5 min-[360px]:-mt-6 inline-flex items-center justify-center w-14 h-14 min-[360px]:w-16 min-[360px]:h-16 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 hover:from-emerald-300 hover:to-teal-400 hover:-translate-y-0.5 active:scale-95 text-slate-950 ring-4 ring-[#090d16] shadow-[0_14px_32px_rgba(0,0,0,0.9),0_6px_22px_rgba(16,185,129,0.45)] transition"
          >
            <Camera className="w-6 h-6 min-[360px]:w-7 min-[360px]:h-7" />
          </button>

          <div className="flex-1 min-w-0 flex justify-end">
            <button
              type="button"
              onClick={() => setShowAllGrid(true)}
              aria-label="ดูรูปภาพทั้งหมด"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111928] hover:bg-slate-800 ring-1 ring-white/10 p-2 min-[360px]:px-3 min-[360px]:py-1.5 text-[11px] text-slate-200 hover:text-emerald-300 transition"
            >
              <LayoutGrid className="w-4 h-4 min-[360px]:w-3 min-[360px]:h-3 shrink-0" />
              <span className="hidden min-[360px]:inline">ทั้งหมด</span>
            </button>
          </div>
        </div>
      </nav>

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
              <span className="text-xs font-semibold text-emerald-400 inline-flex items-center gap-2">
                <span>
                  รูปภาพทั้งหมด (
                  {isGridFiltered
                    ? `${searchTotalCount ?? (searchResults ?? filteredGridEntries).length}`
                    : `${entries.length}${
                        totalServerCount !== null && totalServerCount > entries.length
                          ? `/${totalServerCount}`
                          : ""
                      }`}
                  )
                </span>
                {searchingDb && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
                )}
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
                {[
                  "ALL",
                  ...(myEntryIds.size > 0 ? ["MY_POSTS"] : []),
                  ...filterTags,
                ].map((tag) => {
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
                      {tag === "ALL"
                        ? "ทั้งหมด"
                        : tag === "MY_POSTS"
                        ? `ของฉัน (${myEntryIds.size})`
                        : tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              ref={allGridRootRef}
              className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-5 space-y-5"
            >
              {(() => {
                const displayGridEntries =
                  isGridFiltered && searchResults !== null
                    ? searchResults
                    : filteredGridEntries;
                const gridCanLoadMore =
                  isGridFiltered && searchResults !== null
                    ? searchHasMore
                    : hasMore;
                const gridLoadingMore =
                  isGridFiltered && searchResults !== null
                    ? loadingMoreSearch
                    : loadingMore;

                if (searchingDb && displayGridEntries.length === 0) {
                  return (
                    <div className="columns-2 sm:columns-3 md:columns-4 gap-3 sm:gap-4 p-0.5">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div
                          key={i}
                          className={`break-inside-avoid mb-3 sm:mb-4 rounded-2xl bg-[#111928] ring-1 ring-white/[0.08] overflow-hidden ${
                            i % 2 === 0 ? "h-52" : "h-40"
                          } animate-pulse`}
                        />
                      ))}
                    </div>
                  );
                }

                if (displayGridEntries.length === 0) {
                  return (
                    <p className="text-center text-xs text-slate-400 py-12">
                      ไม่พบรูปที่ตรงกับการค้นหา
                    </p>
                  );
                }

                const graduateMap = new Map<string, GuestbookEntry>();
                if (!isGridFiltered) {
                  for (const item of graduateEntries) {
                    graduateMap.set(item.id, item);
                  }
                }
                for (const item of displayGridEntries) {
                  if (isGraduateEntry(item)) {
                    graduateMap.set(item.id, item);
                  }
                }

                const graduateList = sortByCreatedAtDesc(
                  Array.from(graduateMap.values())
                );
                const otherList = sortByCreatedAtDesc(
                  displayGridEntries.filter((e) => !isGraduateEntry(e))
                );

                const renderGridCard = (entry: GuestbookEntry) => {
                  const existingIdx = entries.findIndex(
                    (e) => e.id === entry.id
                  );
                  const isActiveHero = existingIdx === safeHeroIndex;
                  const isMine =
                    entry.id === myLatestId || myEntryIds.has(entry.id);
                  const isLiked = likedIds.has(entry.id);
                  const mediaCount = getEntryMediaItems(entry).length;

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        if (existingIdx !== -1) {
                          selectPhotoByIndex(existingIdx);
                        } else {
                          setEntries((prev) => [entry, ...prev]);
                          selectPhotoByIndex(0);
                        }
                        setShowAllGrid(false);
                      }}
                      className={`group w-full break-inside-avoid mb-3 sm:mb-4 block text-left rounded-2xl overflow-hidden bg-[#111928] border-t border-white/15 shadow-[0_14px_34px_rgba(0,0,0,0.8)] transition-all duration-200 hover:-translate-y-0.5 ${
                        isActiveHero
                          ? "ring-2 ring-emerald-400 shadow-[0_14px_36px_rgba(16,185,129,0.22)]"
                          : "ring-1 ring-white/[0.08] hover:ring-white/25"
                      }`}
                    >
                      {/* Uncropped natural-aspect photo */}
                      <div className="relative w-full bg-[#05070c] overflow-hidden">
                        <SafeImage
                          src={entry.thumb_image_url}
                          alt={entry.guest_name}
                          loading="lazy"
                          decoding="async"
                          className="block w-full h-auto group-hover:scale-[1.03] transition-transform duration-300"
                        />

                        {isMine && (
                          <span className="absolute top-2 left-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-slate-950 shadow">
                            ของคุณ
                          </span>
                        )}

                        {mediaCount > 1 && (
                          <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/55 backdrop-blur-md ring-1 ring-white/20 px-2 py-0.5 font-mono text-[10px] font-medium text-white shadow">
                            <Layers className="w-3 h-3 text-emerald-300" />
                            <span>{mediaCount}</span>
                          </span>
                        )}
                      </div>

                      {/* Compact card footer below image (never covers faces) */}
                      <div className="px-2.5 py-2 space-y-1 bg-[#0d1422]">
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <AnimalAvatar
                              seed={entry.author_avatar_seed || entry.id}
                              alt={entry.guest_name}
                              className="w-5 h-5"
                            />
                            <span className="text-xs font-semibold text-white truncate">
                              {entry.guest_name}
                            </span>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 font-mono text-[10px] shrink-0 ${
                              isLiked ? "text-rose-400" : "text-slate-400"
                            }`}
                          >
                            <Heart
                              className={`w-3 h-3 ${
                                isLiked ? "fill-rose-400 text-rose-400" : ""
                              }`}
                            />
                            {entry.likes_count}
                          </span>
                        </div>

                        {(entry.relation_tag || entry.message) && (
                          <div className="flex items-center gap-1.5 min-w-0">
                            {entry.relation_tag && (
                              <span
                                className={`shrink-0 max-w-[100px] truncate rounded-full px-1.5 py-0.5 font-mono text-[9px] ${getRelationBadgeColorClass(
                                  entry.relation_tag
                                )}`}
                              >
                                {formatRelationTagDisplay(entry.relation_tag)}
                              </span>
                            )}
                            {entry.message && (
                              <span className="min-w-0 truncate text-[11px] text-slate-400">
                                {formatSmartWrap(entry.message)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                };

                return (
                  <>
                    {graduateList.length > 0 && (
                      <section className="space-y-3">
                        <div className="flex items-center justify-between px-0.5">
                          <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
                            <GraduationCap className="w-4 h-4 shrink-0" />
                            <span>ภาพจาก {GRADUATE_DISPLAY_NAME}</span>
                            <span className="rounded-full bg-amber-400/15 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                              {graduateList.length}
                            </span>
                          </div>
                        </div>
                        <div className="columns-2 sm:columns-3 md:columns-4 gap-3 sm:gap-4 p-0.5">
                          {graduateList.map(renderGridCard)}
                        </div>
                      </section>
                    )}

                    {otherList.length > 0 && (
                      <section className="space-y-3">
                        {graduateList.length > 0 && (
                          <div className="flex items-center justify-between px-0.5 pt-2 border-t border-slate-800/70">
                            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              <span>ภาพอวยพรล่าสุด</span>
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-200">
                                {otherList.length}
                              </span>
                            </div>
                          </div>
                        )}
                        <div className="columns-2 sm:columns-3 md:columns-4 gap-3 sm:gap-4 p-0.5">
                          {otherList.map(renderGridCard)}
                        </div>
                      </section>
                    )}

                    {gridCanLoadMore && (
                      <div
                        ref={allGridSentinelRef}
                        className="flex justify-center pb-4"
                      >
                        <button
                          type="button"
                          disabled={gridLoadingMore}
                          onClick={() => {
                            if (isGridFiltered && searchResults !== null) {
                              void fetchDbSearch(searchResults.length, true);
                            } else {
                              void fetchPage(serverOffsetRef.current, true);
                            }
                          }}
                          className="inline-flex items-center gap-2 rounded-full bg-[#0d131f] hover:bg-slate-800 px-4 py-2 text-xs font-mono text-slate-200 transition disabled:opacity-50"
                        >
                          {gridLoadingMore ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <span>โหลดรูปเพิ่มเติม</span>
                          )}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {modalEntry && (
        <PhotoModal
          key={modalEntry.id}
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
