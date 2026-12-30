"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Send,
  Loader2,
  Trash2,
  GraduationCap,
  Camera,
  X,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { retryFetch } from "@/lib/retryFetch";
import {
  enqueuePendingUpload,
  getPendingUploads,
  removePendingUpload,
} from "@/lib/offlineQueue";
import {
  getClientFingerprint,
  getSavedGuestName,
  setSavedGuestName,
} from "@/lib/clientFingerprint";
import { validateGuestbookContent } from "@/lib/profanityFilter";
import { AnimalAvatar } from "@/components/ui/AnimalAvatar";
import { formatSmartWrap } from "@/lib/smartWrap";
import {
  MAX_GUEST_NAME_LENGTH,
  MAX_REPLY_LENGTH,
  type GuestbookEntry,
  type GuestbookReplyItem,
  type ReplySenderRole,
} from "@/types/database";

interface FloatingGlassChatProps {
  entry: GuestbookEntry;
  onReplyCountChange?: (count: number) => void;
  onClose: () => void;
}

function formatTimeShort(iso: string): string {
  return new Date(iso).toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function FloatingGlassChat({
  entry,
  onReplyCountChange,
  onClose,
}: FloatingGlassChatProps) {
  const [replies, setReplies] = useState<GuestbookReplyItem[]>([]);
  const [viewerRole, setViewerRole] = useState<ReplySenderRole>("guest");
  const [isAdmin, setIsAdmin] = useState(false);
  const [authorName, setAuthorName] = useState(entry.guest_name);
  const [loading, setLoading] = useState(true);

  const [guestName, setGuestName] = useState(() => getSavedGuestName());
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const viewerRoleRef = useRef<ReplySenderRole>("guest");

  const scrollToBottom = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, []);

  const loadPendingReplies = useCallback(
    async (role: ReplySenderRole): Promise<GuestbookReplyItem[]> => {
      const all = await getPendingUploads();
      return all
        .filter((p) => p.stage === "reply" && p.entryId === entry.id)
        .map((p) => ({
          id: p.id,
          entry_id: entry.id,
          sender_role: role,
          sender_name: p.senderName || p.guestName || "คุณ",
          message: p.message || "",
          avatar_seed: p.clientFingerprint || p.id,
          is_mine: true,
          created_at: new Date(p.createdAt).toISOString(),
        }));
    },
    [entry.id]
  );

  const fetchReplies = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const cacheKey = `grad_guestbook_replies_cache_${entry.id}`;
      try {
        let serverRows: GuestbookReplyItem[] = [];
        let resolvedRole: ReplySenderRole = viewerRoleRef.current;

        if (typeof navigator === "undefined" || navigator.onLine) {
          const fp = getClientFingerprint();
          const res = await retryFetch(
            `/api/entries/${encodeURIComponent(entry.id)}/replies`,
            {
              headers: { "x-client-fingerprint": fp },
            },
            { maxRetries: 2, baseDelayMs: 700, timeoutMs: 10_000 }
          );
          if (res.ok) {
            const data = (await res.json()) as {
              replies?: GuestbookReplyItem[];
              viewerRole?: ReplySenderRole;
              isAdmin?: boolean;
              authorName?: string;
            };
            serverRows = data.replies || [];
            if (data.viewerRole) {
              resolvedRole = data.viewerRole;
              viewerRoleRef.current = data.viewerRole;
              setViewerRole(data.viewerRole);
            }
            if (typeof data.isAdmin === "boolean") setIsAdmin(data.isAdmin);
            if (data.authorName) setAuthorName(data.authorName);
            try {
              localStorage.setItem(cacheKey, JSON.stringify(serverRows));
            } catch {
              // ignore quota
            }
          }
        }

        if (serverRows.length === 0) {
          try {
            const raw = localStorage.getItem(cacheKey);
            if (raw) serverRows = JSON.parse(raw) as GuestbookReplyItem[];
          } catch {
            // ignore parse error
          }
        }

        const pendingRows = await loadPendingReplies(resolvedRole);
        const merged = [...serverRows, ...pendingRows];
        setReplies(merged);
        onReplyCountChange?.(merged.length);
        scrollToBottom();
      } catch {
        const pendingRows = await loadPendingReplies(viewerRoleRef.current);
        if (pendingRows.length > 0) {
          setReplies((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            const next = [
              ...prev,
              ...pendingRows.filter((p) => !seen.has(p.id)),
            ];
            onReplyCountChange?.(next.length);
            return next;
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [entry.id, loadPendingReplies, onReplyCountChange, scrollToBottom]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchReplies(false);
    }, 0);
    return () => clearTimeout(t);
  }, [fetchReplies]);

  useEffect(() => {
    const onSynced = () => {
      setOfflineNotice(null);
      void fetchReplies(true);
    };
    window.addEventListener("grad-guestbook-synced", onSynced);
    return () => window.removeEventListener("grad-guestbook-synced", onSynced);
  }, [fetchReplies]);

  // Real-time replies subscription
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`guestbook-replies-${entry.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "guestbook_replies",
          filter: `entry_id=eq.${entry.id}`,
        },
        () => {
          void fetchReplies(true);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [entry.id, fetchReplies]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setOfflineNotice(null);

    const trimmedMsg = message.trim();
    if (!trimmedMsg) return;
    if (trimmedMsg.length > MAX_REPLY_LENGTH) {
      setErrorMsg(`ข้อความต้องไม่เกิน ${MAX_REPLY_LENGTH} ตัวอักษร`);
      return;
    }

    const effectiveName =
      viewerRole === "graduate"
        ? "บัณฑิต"
        : viewerRole === "author"
        ? authorName
        : guestName.trim();

    if (viewerRole === "guest" && !effectiveName) {
      setErrorMsg("กรุณาใส่ชื่อของคุณก่อนส่งข้อความ");
      return;
    }

    const profanityErr = validateGuestbookContent({
      guestName: effectiveName,
      message: trimmedMsg,
    });
    if (profanityErr) {
      setErrorMsg(profanityErr);
      return;
    }

    if (viewerRole === "guest") {
      setSavedGuestName(effectiveName);
    }

    const fp = getClientFingerprint();
    const queueReplyOffline = async () => {
      const pendingId = `pending-reply-${entry.id}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      await enqueuePendingUpload({
        id: pendingId,
        stage: "reply",
        entryId: entry.id,
        senderName: effectiveName,
        guestName: effectiveName,
        relationTag: null,
        message: trimmedMsg,
        clientFingerprint: fp,
        createdAt: Date.now(),
      });
      const optimistic: GuestbookReplyItem = {
        id: pendingId,
        entry_id: entry.id,
        sender_role: viewerRole,
        sender_name: effectiveName,
        message: trimmedMsg,
        avatar_seed: fp,
        is_mine: true,
        created_at: new Date().toISOString(),
      };
      setMessage("");
      setReplies((prev) => {
        const next = [...prev, optimistic];
        onReplyCountChange?.(next.length);
        return next;
      });
      setOfflineNotice("ไม่มีสัญญาณ — บันทึกข้อความเข้าคิวแล้ว จะส่งให้อัตโนมัติ");
      scrollToBottom();
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await queueReplyOffline();
      return;
    }

    setSending(true);
    try {
      const res = await retryFetch(
        `/api/entries/${encodeURIComponent(entry.id)}/replies`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-client-fingerprint": fp,
          },
          body: JSON.stringify({
            sender_name: effectiveName,
            message: trimmedMsg,
            client_fingerprint: fp,
          }),
        },
        { maxRetries: 2, baseDelayMs: 800, timeoutMs: 12_000 }
      );

      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.error || "ส่งข้อความไม่สำเร็จ");
        return;
      }

      if (!res.ok) {
        await queueReplyOffline();
        return;
      }

      const data = (await res.json()) as { reply: GuestbookReplyItem };
      setMessage("");
      setReplies((prev) => {
        if (prev.some((r) => r.id === data.reply.id)) return prev;
        const next = [...prev, data.reply];
        onReplyCountChange?.(next.length);
        return next;
      });
      scrollToBottom();
    } catch {
      await queueReplyOffline();
    } finally {
      setSending(false);
    }
  };

  const handleDeleteReply = async (replyId: string) => {
    setDeletingId(replyId);
    try {
      if (replyId.startsWith("pending-reply-")) {
        await removePendingUpload(replyId);
        setReplies((prev) => {
          const next = prev.filter((r) => r.id !== replyId);
          onReplyCountChange?.(next.length);
          return next;
        });
        return;
      }

      const fp = getClientFingerprint();
      const res = await fetch(
        `/api/entries/${encodeURIComponent(entry.id)}/replies`,
        {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            "x-client-fingerprint": fp,
          },
          body: JSON.stringify({ replyId, client_fingerprint: fp }),
        }
      );
      if (res.ok) {
        setReplies((prev) => {
          const next = prev.filter((r) => r.id !== replyId);
          onReplyCountChange?.(next.length);
          return next;
        });
      }
    } finally {
      setDeletingId(null);
    }
  };

  const isOriginalAuthor = viewerRole === "author";

  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end pointer-events-none bg-gradient-to-t from-black/80 via-black/30 to-transparent">
      {/* Top role badge (graduate/author only) + quick close chat pill */}
      <div className="flex items-center justify-between px-3 pt-2.5 pb-1.5 pointer-events-none">
        {viewerRole === "graduate" || viewerRole === "author" ? (
          <span className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-slate-950/60 backdrop-blur-md ring-1 ring-white/15 px-2.5 py-1 text-[10px] font-medium text-slate-200">
            {viewerRole === "graduate" ? (
              <>
                <GraduationCap className="w-3 h-3 text-emerald-400" />
                <span>ตอบในฐานะบัณฑิต</span>
              </>
            ) : (
              <>
                <Camera className="w-3 h-3 text-cyan-300" />
                <span>แชทในรูปของคุณ ({authorName})</span>
              </>
            )}
          </span>
        ) : (
          <span />
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่างแชท"
          className="pointer-events-auto inline-flex items-center gap-1 rounded-full bg-slate-950/60 hover:bg-slate-950/85 backdrop-blur-md ring-1 ring-white/15 px-2.5 py-1 text-[10px] text-slate-300 hover:text-white transition"
        >
          <X className="w-3 h-3" />
          <span>ซ่อนแชท</span>
        </button>
      </div>

      {/* Scrollable Transparent Chat Bubbles Area */}
      <div
        ref={listRef}
        className="pointer-events-auto max-h-[54%] overflow-y-auto overscroll-contain touch-pan-y px-3 py-2 space-y-2.5"
      >
        {loading ? (
          <div className="space-y-2.5 py-2">
            {/* Incoming glass bubble skeleton */}
            <div className="flex items-end gap-2">
              <div className="w-6 h-6 rounded-full bg-white/15 animate-pulse shrink-0" />
              <div className="w-48 rounded-2xl rounded-bl-sm bg-slate-950/65 ring-1 ring-white/10 px-3.5 py-2.5 space-y-1.5 backdrop-blur-md">
                <div className="h-2 w-16 rounded-full bg-white/20 animate-pulse" />
                <div className="h-2.5 w-full rounded-full bg-white/15 animate-pulse" />
              </div>
            </div>
            {/* Outgoing glass bubble skeleton */}
            <div className="flex items-end justify-end gap-2">
              <div className="w-40 rounded-2xl rounded-br-sm bg-slate-900/65 ring-1 ring-cyan-400/20 px-3.5 py-2.5 space-y-1.5 backdrop-blur-md">
                <div className="h-2 w-12 rounded-full bg-cyan-300/25 animate-pulse ml-auto" />
                <div className="h-2.5 w-full rounded-full bg-white/15 animate-pulse" />
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Initial Congratulatory Message Bubble */}
            {entry.message && (
              <div
                className={`flex items-end gap-2 animate-slide-up ${
                  isOriginalAuthor ? "justify-end" : "justify-start"
                }`}
              >
                {!isOriginalAuthor && (
                  <AnimalAvatar
                    seed={entry.author_avatar_seed || entry.id}
                    alt={entry.guest_name}
                    className="w-6 h-6 mb-0.5"
                  />
                )}
                <div
                  className={`max-w-[80%] rounded-2xl px-3.5 py-2 backdrop-blur-md shadow-lg ${
                    isOriginalAuthor
                      ? "rounded-br-sm bg-slate-900/75 ring-1 ring-cyan-400/40 text-white"
                      : "rounded-bl-sm bg-slate-950/70 ring-1 ring-white/15 text-slate-100"
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-0.5 text-[10px]">
                    <span className="font-semibold text-emerald-300">
                      {isOriginalAuthor ? "คุณ (เจ้าของรูป)" : entry.guest_name}
                    </span>
                    <span className="text-slate-400">
                      {formatTimeShort(entry.created_at)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] leading-[1.6] whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {formatSmartWrap(entry.message)}
                  </p>
                </div>
              </div>
            )}

            {!entry.message && replies.length === 0 && (
              <div className="flex justify-center py-2">
                <span className="rounded-full bg-slate-950/60 backdrop-blur-md ring-1 ring-white/10 px-3 py-1 text-[11px] text-slate-300">
                  ยังไม่มีข้อความ — เริ่มพิมพ์คุยหรืออวยพรด้านล่างได้เลย
                </span>
              </div>
            )}

            {/* Dynamic Replies */}
            {replies.map((reply) => {
              const isGraduate = reply.sender_role === "graduate";
              const isAuthor = reply.sender_role === "author";
              const canDelete = isAdmin || reply.is_mine;

              return (
                <div
                  key={reply.id}
                  className={`group flex items-end gap-2 animate-slide-up ${
                    reply.is_mine ? "justify-end" : "justify-start"
                  }`}
                >
                  {!reply.is_mine && (
                    <AnimalAvatar
                      seed={reply.avatar_seed}
                      alt={reply.sender_name}
                      className="w-6 h-6 mb-0.5"
                    />
                  )}

                  {reply.is_mine && canDelete && (
                    <button
                      type="button"
                      disabled={deletingId === reply.id}
                      onClick={() => void handleDeleteReply(reply.id)}
                      aria-label="ลบข้อความ"
                      className="p-1 rounded-full text-slate-400 hover:text-rose-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition disabled:opacity-100"
                    >
                      {deletingId === reply.id ? (
                        <Loader2 className="w-3 h-3 animate-spin text-rose-400" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                    </button>
                  )}

                  <div
                    className={`max-w-[80%] rounded-2xl px-3.5 py-2 backdrop-blur-md shadow-lg ${
                      reply.is_mine
                        ? isGraduate
                          ? "rounded-br-sm bg-emerald-500/85 ring-1 ring-emerald-300/60 text-slate-950"
                          : "rounded-br-sm bg-slate-900/75 ring-1 ring-cyan-400/45 text-white"
                        : isGraduate
                        ? "rounded-bl-sm bg-slate-950/75 ring-1 ring-amber-400/50 text-amber-50"
                        : "rounded-bl-sm bg-slate-950/70 ring-1 ring-white/15 text-slate-100"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5 text-[10px]">
                      {isGraduate ? (
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            reply.is_mine
                              ? "text-slate-950"
                              : "text-amber-300"
                          }`}
                        >
                          <GraduationCap className="w-3 h-3" />
                          <span>{reply.sender_name} · บัณฑิต</span>
                        </span>
                      ) : (
                        <span
                          className={`font-semibold ${
                            reply.is_mine
                              ? "text-cyan-300"
                              : isAuthor
                              ? "text-emerald-300"
                              : "text-slate-300"
                          }`}
                        >
                          {reply.is_mine ? "คุณ" : reply.sender_name}
                          {isAuthor && !reply.is_mine ? " · เจ้าของรูป" : ""}
                        </span>
                      )}
                      <span
                        className={
                          reply.is_mine && isGraduate
                            ? "text-slate-900/70"
                            : "text-slate-400"
                        }
                      >
                        {reply.id.startsWith("pending-reply-")
                          ? "รอส่ง..."
                          : formatTimeShort(reply.created_at)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-[13px] leading-[1.6] whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {formatSmartWrap(reply.message)}
                    </p>
                  </div>

                  {!reply.is_mine && canDelete && (
                    <button
                      type="button"
                      disabled={deletingId === reply.id}
                      onClick={() => void handleDeleteReply(reply.id)}
                      aria-label="ลบข้อความ"
                      className="p-1 rounded-full text-slate-400 hover:text-rose-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition disabled:opacity-100"
                    >
                      {deletingId === reply.id ? (
                        <Loader2 className="w-3 h-3 animate-spin text-rose-400" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* Glass Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="pointer-events-auto touch-auto px-3 pb-3 pt-1.5 space-y-1.5"
      >
        {errorMsg && (
          <p className="text-[11px] text-rose-300 bg-rose-950/75 backdrop-blur-md ring-1 ring-rose-500/40 rounded-lg px-2.5 py-1">
            {errorMsg}
          </p>
        )}

        {offlineNotice && (
          <p className="text-[11px] text-amber-200 bg-amber-950/75 backdrop-blur-md ring-1 ring-amber-500/40 rounded-lg px-2.5 py-1">
            {offlineNotice}
          </p>
        )}

        <div className="flex items-center gap-1.5">
          {viewerRole === "guest" && (
            <input
              type="text"
              maxLength={MAX_GUEST_NAME_LENGTH}
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="ชื่อเล่น"
              className="w-24 sm:w-28 shrink-0 rounded-full bg-slate-950/70 backdrop-blur-md ring-1 ring-white/20 px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-emerald-400"
            />
          )}

          <div className="flex-1 min-w-0 flex items-center gap-1.5 rounded-full bg-slate-950/70 backdrop-blur-md ring-1 ring-white/20 focus-within:ring-emerald-400 pl-3.5 pr-1.5 py-1">
            <input
              type="text"
              maxLength={MAX_REPLY_LENGTH}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                viewerRole === "graduate"
                  ? "พิมพ์คำขอบคุณ..."
                  : "พิมพ์ข้อความตอบกลับ..."
              }
              className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !message.trim()}
              aria-label="ส่งข้อความ"
              className="shrink-0 w-7 h-7 rounded-full bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 flex items-center justify-center transition"
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
