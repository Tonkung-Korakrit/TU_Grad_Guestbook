"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Camera, Loader2, RefreshCw, Terminal, AlertTriangle } from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { getLikedEntryIds, markEntryAsLiked } from "@/lib/clientFingerprint";
import type { GuestbookEntry } from "@/types/database";
import { PhotoCard } from "./PhotoCard";
import { PhotoModal } from "./PhotoModal";
import { LiveUploadToast } from "./LiveUploadToast";

const PAGE_SIZE = 12;

export function PhotoGrid({
  onCountChange,
}: {
  onCountChange?: (count: number) => void;
}) {
  const searchParams = useSearchParams();
  const initialPhotoId = searchParams.get("photo");

  const [entries, setEntries] = useState<GuestbookEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [selectedEntry, setSelectedEntry] = useState<GuestbookEntry | null>(
    null
  );
  const [liveToastEntry, setLiveToastEntry] = useState<GuestbookEntry | null>(
    null
  );

  const sentinelRef = useRef<HTMLDivElement>(null);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    const t = setTimeout(() => {
      setLikedIds(getLikedEntryIds());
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

        const rows = (data as GuestbookEntry[]) || [];
        setHasMore(rows.length === PAGE_SIZE);
        if (typeof count === "number") {
          onCountChange?.(count);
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

  // Open shared ?photo=<id> modal if present
  useEffect(() => {
    if (!initialPhotoId || !configured) return;
    const existing = entries.find((e) => e.id === initialPhotoId);
    if (existing) {
      const t = setTimeout(() => setSelectedEntry(existing), 0);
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
        if (data) setSelectedEntry(data as GuestbookEntry);
      });
  }, [initialPhotoId, entries, configured]);

  // Supabase Realtime listener for new uploads & HD sync updates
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
          setEntries((prev) => {
            if (prev.some((e) => e.id === newEntry.id)) return prev;
            const updated = [newEntry, ...prev];
            onCountChange?.(updated.length);
            return updated;
          });
          setLiveToastEntry(newEntry);
          setTimeout(() => {
            setLiveToastEntry((cur) =>
              cur?.id === newEntry.id ? null : cur
            );
          }, 7500);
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
          setSelectedEntry((cur) =>
            cur?.id === updated.id ? updated : cur
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [onCountChange]);

  // Infinite scroll observer
  useEffect(() => {
    if (!hasMore || loading || loadingMore) return;
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (items) => {
        if (items[0]?.isIntersecting) {
          void fetchPage(entries.length, true);
        }
      },
      { rootMargin: "250px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [entries.length, fetchPage, hasMore, loading, loadingMore]);

  const handleLike = async (entryId: string) => {
    if (likedIds.has(entryId)) return;

    // Optimistic UI update
    const nextLiked = new Set(likedIds);
    nextLiked.add(entryId);
    setLikedIds(nextLiked);
    markEntryAsLiked(entryId);

    setEntries((prev) =>
      prev.map((e) =>
        e.id === entryId ? { ...e, likes_count: e.likes_count + 1 } : e
      )
    );
    setSelectedEntry((cur) =>
      cur?.id === entryId
        ? { ...cur, likes_count: cur.likes_count + 1 }
        : cur
    );

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { error } = await supabase.rpc("increment_like", {
      entry_id: entryId,
    });
    if (error) {
      console.error("[PhotoGrid] increment_like error:", error);
    }
  };

  if (!configured) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
        <div className="rounded-2xl border border-amber-500/30 bg-[#0f1624] p-6 space-y-4">
          <div className="flex items-center gap-2 text-amber-400 font-mono text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>&gt; setup_required: env_not_configured</span>
          </div>
          <h2 className="text-lg font-bold text-slate-100">
            ยังไม่ได้ตั้งค่า Supabase และ Cloudflare R2
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            กรุณาคัดลอกไฟล์ <code className="text-emerald-300">.env.example</code>{" "}
            เป็น <code className="text-emerald-300">.env.local</code> แล้วใส่ค่า
            Supabase + Cloudflare R2 และรัน SQL ใน{" "}
            <code className="text-emerald-300">supabase/schema.sql</code>
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-800/80 bg-[#0f1624] overflow-hidden animate-pulse"
          >
            <div className="aspect-[4/3] bg-slate-900" />
            <div className="p-3.5 space-y-2">
              <div className="h-3.5 bg-slate-800 rounded w-2/3" />
              <div className="h-3 bg-slate-800/70 rounded w-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (errorMsg && entries.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-14 text-center space-y-4">
        <p className="text-sm text-rose-300">{errorMsg}</p>
        <button
          onClick={() => void fetchPage(0, false)}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 px-4 py-2 text-xs font-semibold transition"
        >
          <RefreshCw className="w-4 h-4" />
          โหลดใหม่อีกครั้ง
        </button>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
          <Terminal className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <p className="font-mono text-xs text-emerald-400">
            &gt; guestbook.entries.length === 0
          </p>
          <h2 className="text-lg font-bold text-slate-100">
            ยังไม่มีรูปอวยพรเลย มาเป็นคนแรกกัน!
          </h2>
          <p className="text-xs text-slate-400">
            กดปุ่มด้านล่างเพื่อถ่ายรูปและฝากคำอวยพรได้ทันที
          </p>
        </div>
        <Link
          href="/upload"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-5 py-3 text-sm transition shadow-lg shadow-emerald-500/20"
        >
          <Camera className="w-4 h-4" />
          ถ่ายรูปอวยพรคนแรก
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-5 pb-24">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {entries.map((entry) => (
          <PhotoCard
            key={entry.id}
            entry={entry}
            liked={likedIds.has(entry.id)}
            onLike={handleLike}
            onSelect={setSelectedEntry}
          />
        ))}
      </div>

      {/* Infinite Scroll Sentinel */}
      <div ref={sentinelRef} className="py-8 flex justify-center">
        {loadingMore ? (
          <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            <span>loading more photos...</span>
          </div>
        ) : hasMore ? (
          <button
            onClick={() => void fetchPage(entries.length, true)}
            className="rounded-xl border border-slate-800 hover:border-slate-700 bg-[#0f1624] px-4 py-2 text-xs text-slate-300 transition"
          >
            โหลดรูปเพิ่มเติม
          </button>
        ) : (
          <p className="font-mono text-[11px] text-slate-600">
            &gt; EOF — แสดงครบทุกรูปแล้ว
          </p>
        )}
      </div>

      {selectedEntry && (
        <PhotoModal
          entry={selectedEntry}
          liked={likedIds.has(selectedEntry.id)}
          onLike={handleLike}
          onClose={() => setSelectedEntry(null)}
        />
      )}

      {liveToastEntry && (
        <LiveUploadToast
          entry={liveToastEntry}
          onView={(entry) => {
            setSelectedEntry(entry);
            setLiveToastEntry(null);
          }}
          onDismiss={() => setLiveToastEntry(null)}
        />
      )}
    </div>
  );
}
