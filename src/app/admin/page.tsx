"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Trash2,
  Loader2,
  Shield,
  Pencil,
  Plus,
  X,
  Search,
  RefreshCw,
  Download,
  LogOut,
} from "lucide-react";
import {
  GuestbookEntry,
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_RELATION_TAG_LENGTH,
  RELATION_TAGS,
} from "@/types/database";
import { SafeImage, FALLBACK_IMAGE_SRC } from "@/components/ui/SafeImage";
import {
  LimitedInput,
  LimitedTextarea,
} from "@/components/ui/LimitedFields";
import { processDualImage, triggerDownload } from "@/lib/imageProcessor";
import { uploadWithProgress } from "@/lib/retryFetch";
import { buildZipBlob, type ZipEntryInput } from "@/lib/zipBuilder";

type FilterMode = "all" | "visible" | "hidden";

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [entries, setEntries] = useState<GuestbookEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [exportProgress, setExportProgress] = useState<string | null>(null);

  // Edit modal state
  const [editingEntry, setEditingEntry] = useState<GuestbookEntry | null>(null);
  const [editName, setEditName] = useState("");
  const [editTag, setEditTag] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [editVisible, setEditVisible] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createTag, setCreateTag] = useState<string>(RELATION_TAGS[0]);
  const [createMessage, setCreateMessage] = useState("");
  const [createFile, setCreateFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchEntries = useCallback(async (offset = 0, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/moderate?offset=${offset}&limit=200`
      );
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) throw new Error("Failed to load entries");
      const data = await res.json();
      const rows: GuestbookEntry[] = data.entries || [];
      setEntries((prev) => {
        if (!append) return rows;
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...rows.filter((r) => !seen.has(r.id))];
      });
      setHasMore(Boolean(data.hasMore));
      setAuthenticated(true);
    } catch {
      setErrorMsg("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/session")
      .then((res) => res.json())
      .then((data: { authenticated?: boolean }) => {
        if (!active) return;
        if (data.authenticated) {
          void fetchEntries(0, false);
        }
      })
      .catch(() => null)
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [fetchEntries]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.status === 401) {
        setErrorMsg("รหัสผ่านไม่ถูกต้อง");
        setAuthenticated(false);
        return;
      }
      if (!res.ok) throw new Error("Login failed");
      setPassword("");
      await fetchEntries(0, false);
    } catch {
      setErrorMsg("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/session", { method: "DELETE" }).catch(() => null);
    setAuthenticated(false);
    setEntries([]);
  };

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filterMode === "visible" && !entry.is_visible) return false;
      if (filterMode === "hidden" && entry.is_visible) return false;
      if (!q) return true;
      return (
        entry.guest_name.toLowerCase().includes(q) ||
        (entry.message || "").toLowerCase().includes(q) ||
        (entry.relation_tag || "").toLowerCase().includes(q)
      );
    });
  }, [entries, filterMode, searchQuery]);

  const handleToggleVisibility = async (entry: GuestbookEntry) => {
    setBusyId(entry.id);
    try {
      const res = await fetch("/api/admin/moderate", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: entry.id, is_visible: !entry.is_visible }),
      });
      if (res.status === 401) {
        setAuthenticated(false);
        setErrorMsg("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return;
      }
      if (res.ok) {
        const { entry: updated } = await res.json();
        setEntries((prev) =>
          prev.map((e) => (e.id === updated.id ? updated : e))
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const openEditModal = (entry: GuestbookEntry) => {
    setEditingEntry(entry);
    setEditName(entry.guest_name);
    setEditTag(entry.relation_tag || "");
    setEditMessage(entry.message || "");
    setEditVisible(entry.is_visible);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch("/api/admin/moderate", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: editingEntry.id,
          guest_name: editName,
          relation_tag: editTag || null,
          message: editMessage || null,
          is_visible: editVisible,
        }),
      });
      if (res.status === 401) {
        setEditingEntry(null);
        setAuthenticated(false);
        setErrorMsg("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setEditError(err.error || "บันทึกการแก้ไขไม่สำเร็จ");
        return;
      }
      const { entry: updated } = await res.json();
      setEntries((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setEditingEntry(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!createName.trim()) {
      setCreateError("กรุณากรอกชื่อผู้ส่ง");
      return;
    }

    setCreating(true);
    try {
      let thumbUrl = FALLBACK_IMAGE_SRC;
      let thumbKey = "local-fallback";
      let originalUrl: string | null = null;
      let originalKey: string | null = null;

      if (createFile) {
        const dual = await processDualImage(createFile);
        const presignThumb = await fetch("/api/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stage: "thumb",
            contentType: dual.thumbnail.type || "image/webp",
            fileSize: dual.thumbnail.size,
          }),
        });
        if (!presignThumb.ok) {
          throw new Error("ไม่สามารถอัปโหลดรูปภาพไปยัง R2 ได้");
        }
        const thumbData = await presignThumb.json();
        await uploadWithProgress(
          thumbData.presignedUrl,
          dual.thumbnail,
          dual.thumbnail.type || "image/webp"
        );
        thumbUrl = thumbData.publicUrl;
        thumbKey = thumbData.storageKey;

        const presignOrig = await fetch("/api/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stage: "original",
            contentType: dual.original.type || "image/jpeg",
            fileSize: dual.original.size,
          }),
        });
        if (presignOrig.ok) {
          const origData = await presignOrig.json();
          await uploadWithProgress(
            origData.presignedUrl,
            dual.original,
            dual.original.type || "image/jpeg"
          );
          originalUrl = origData.publicUrl;
          originalKey = origData.storageKey;
        }
      }

      const res = await fetch("/api/admin/moderate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          guest_name: createName.trim(),
          relation_tag: createTag || null,
          message: createMessage.trim() || null,
          thumb_image_url: thumbUrl,
          thumb_storage_key: thumbKey,
          original_image_url: originalUrl,
          original_storage_key: originalKey,
          is_visible: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "สร้างรายการไม่สำเร็จ");
      }

      const { entry } = await res.json();
      setEntries((prev) => [entry, ...prev]);
      setShowCreateModal(false);
      setCreateName("");
      setCreateMessage("");
      setCreateFile(null);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการสร้างรายการ"
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("ต้องการลบรูปนี้และไฟล์บน Cloud ถาวรหรือไม่?")) return;
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/moderate", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id }),
      });
      if (res.status === 401) {
        setAuthenticated(false);
        setErrorMsg("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return;
      }
      if (res.ok) {
        setEntries((prev) => prev.filter((e) => e.id !== id));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleExportZip = async () => {
    if (entries.length === 0 || exportProgress) return;
    const targetList = filteredEntries.length > 0 ? filteredEntries : entries;
    setExportProgress(`0/${targetList.length}`);

    try {
      const zipItems: ZipEntryInput[] = [];
      const manifest = targetList.map((e, i) => ({
        index: i + 1,
        id: e.id,
        guest_name: e.guest_name,
        relation_tag: e.relation_tag,
        message: e.message,
        likes_count: e.likes_count,
        is_visible: e.is_visible,
        created_at: e.created_at,
      }));
      zipItems.push({
        filename: "guestbook-messages.json",
        data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
      });

      for (let i = 0; i < targetList.length; i++) {
        const entry = targetList[i];
        setExportProgress(`${i + 1}/${targetList.length}`);
        const sourceUrl = entry.original_image_url || entry.thumb_image_url;
        if (!sourceUrl) continue;

        const fetchUrl = sourceUrl.startsWith("/")
          ? sourceUrl
          : `/api/download?url=${encodeURIComponent(sourceUrl)}&name=photo.jpg`;

        try {
          const res = await fetch(fetchUrl);
          if (!res.ok) continue;
          const buf = await res.arrayBuffer();
          const contentType = res.headers.get("content-type") || "";
          const ext = contentType.includes("webp")
            ? "webp"
            : contentType.includes("png")
            ? "png"
            : "jpg";
          const safeName =
            entry.guest_name.replace(/[^a-zA-Z0-9ก-๙_-]/g, "_") || "guest";
          const num = String(i + 1).padStart(3, "0");
          zipItems.push({
            filename: `photos/${num}-${safeName}-${entry.id.slice(0, 6)}.${ext}`,
            data: new Uint8Array(buf),
          });
        } catch {
          // skip failed individual image so remaining photos still export
        }
      }

      const zipBlob = buildZipBlob(zipItems);
      await triggerDownload(
        zipBlob,
        `grad-guestbook-${new Date().toISOString().slice(0, 10)}.zip`
      );
    } finally {
      setExportProgress(null);
    }
  };

  const visibleCount = entries.filter((e) => e.is_visible).length;
  const hiddenCount = entries.length - visibleCount;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#090d16]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-300 hover:text-emerald-400 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            กลับหน้าหลัก
          </Link>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <Shield className="w-4 h-4" />
              <span>Korakrit_P</span>
            </div>
            {authenticated && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                title="ออกจากระบบ"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 hover:border-slate-700 bg-[#0d131f] px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-rose-300 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                ออก
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6">
        {checkingSession ? (
          <div className="flex items-center justify-center py-20 text-xs text-slate-400 gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            กำลังตรวจสอบสิทธิ์...
          </div>
        ) : !authenticated ? (
          <form
            onSubmit={handleLogin}
            className="max-w-sm mx-auto rounded-xl border border-slate-800 bg-[#0d131f] p-6 space-y-4 mt-8"
          >
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-medium">
              {/* <Lock className="w-4 h-4" /> */}
              <span>Authentication Korakrit_P</span>
            </div>
            <h1 className="text-base font-semibold text-slate-100">
              Manage Guestbook
            </h1>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="xxxxxxx"
              className="w-full rounded-lg border border-slate-800 bg-[#090d16] px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2.5 text-sm transition flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Login
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Top Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-base font-semibold text-slate-100">
                  จัดการข้อมูลทั้งหมด ({entries.length})
                </h1>
                <p className="text-[11px] text-slate-400">
                  แสดงอยู่: {visibleCount} · ซ่อนอยู่: {hiddenCount}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => void handleExportZip()}
                  disabled={Boolean(exportProgress) || entries.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 hover:border-slate-700 bg-[#0d131f] px-3 py-2 text-xs text-cyan-300 transition disabled:opacity-50"
                >
                  {exportProgress ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  {exportProgress ? `กำลังโหลด ${exportProgress}` : "Export ZIP"}
                </button>
                <button
                  onClick={() => void fetchEntries(0, false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 hover:border-slate-700 bg-[#0d131f] px-3 py-2 text-xs text-slate-300 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  รีเฟรช
                </button>
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3 py-2 text-xs transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  เพิ่มรายการ
                </button>
              </div>
            </div>

            {/* Search & Filter */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาชื่อ, ข้อความ, แท็ก..."
                  className="w-full rounded-lg border border-slate-800 bg-[#0d131f] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex gap-1.5">
                {(["all", "visible", "hidden"] as FilterMode[]).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setFilterMode(mode)}
                    className={`px-3 py-2 rounded-lg text-xs border transition ${
                      filterMode === mode
                        ? "bg-emerald-500/15 border-emerald-500/60 text-emerald-300"
                        : "bg-[#0d131f] border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    {mode === "all"
                      ? "ทั้งหมด"
                      : mode === "visible"
                      ? "แสดงอยู่"
                      : "ซ่อนอยู่"}
                  </button>
                ))}
              </div>
            </div>

            {/* Entries Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredEntries.map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-xl border p-3 space-y-3 bg-[#0d131f] ${
                    entry.is_visible
                      ? "border-slate-800"
                      : "border-amber-500/40 opacity-70"
                  }`}
                >
                  <SafeImage
                    src={entry.thumb_image_url}
                    alt={entry.guest_name}
                    className="w-full aspect-[4/3] object-cover rounded-lg bg-black border border-slate-800/80"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-slate-100 truncate">
                        {entry.guest_name}
                      </p>
                      <span
                        className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                          entry.is_visible
                            ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10"
                            : "text-amber-300 border-amber-500/30 bg-amber-500/10"
                        }`}
                      >
                        {entry.is_visible ? "แสดง" : "ซ่อน"}
                      </span>
                    </div>
                    {entry.relation_tag && (
                      <p className="font-mono text-[10px] text-slate-400">
                        {entry.relation_tag}
                      </p>
                    )}
                    {entry.message && (
                      <p className="text-xs text-slate-300 line-clamp-2">
                        {entry.message}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <button
                      disabled={busyId === entry.id}
                      onClick={() => openEditModal(entry)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-slate-800 hover:border-slate-600 bg-[#090d16] py-2 text-xs text-slate-200 transition"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      แก้ไข
                    </button>
                    <button
                      disabled={busyId === entry.id}
                      onClick={() => void handleToggleVisibility(entry)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-slate-800 hover:border-slate-600 bg-[#090d16] py-2 text-xs text-slate-200 transition"
                    >
                      {entry.is_visible ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                          ซ่อน
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 text-emerald-400" />
                          แสดง
                        </>
                      )}
                    </button>
                    <button
                      disabled={busyId === entry.id}
                      onClick={() => void handleDelete(entry.id)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 py-2 text-xs text-rose-300 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      ลบ
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {hasMore && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void fetchEntries(entries.length, true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-800 hover:border-slate-700 bg-[#0d131f] px-4 py-2 text-xs text-slate-200 transition disabled:opacity-50"
                >
                  {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  โหลดรายการเพิ่มเติม
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Edit Entry Modal */}
      {editingEntry && (
        <div
          onClick={() => setEditingEntry(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
        >
          <form
            key={editingEntry.id}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0d131f] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-400">
                แก้ไขรายการ
              </span>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                ชื่อผู้ส่ง
              </label>
              <LimitedInput
                type="text"
                required
                maxLength={MAX_GUEST_NAME_LENGTH}
                defaultValue={editName}
                onValueChange={setEditName}
                className="w-full rounded-lg border border-slate-800 bg-[#090d16] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                ความสัมพันธ์
              </label>
              <LimitedInput
                type="text"
                maxLength={MAX_RELATION_TAG_LENGTH}
                defaultValue={editTag}
                onValueChange={setEditTag}
                className="w-full rounded-lg border border-slate-800 bg-[#090d16] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                คำอวยพร ({editMessage.length}/{MAX_MESSAGE_LENGTH})
              </label>
              <LimitedTextarea
                rows={3}
                maxLength={MAX_MESSAGE_LENGTH}
                defaultValue={editMessage}
                onValueChange={setEditMessage}
                className="w-full rounded-lg border border-slate-800 bg-[#090d16] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 resize-none"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editVisible}
                onChange={(e) => setEditVisible(e.target.checked)}
                className="accent-emerald-500"
              />
              แสดงบนบอร์ดสาธารณะ
            </label>

            {editError && (
              <p className="text-xs text-rose-400">{editError}</p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="flex-1 rounded-lg border border-slate-800 py-2 text-xs text-slate-300 hover:bg-slate-800/60"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 text-xs flex items-center justify-center gap-1.5"
              >
                {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                บันทึก
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Entry Modal */}
      {showCreateModal && (
        <div
          onClick={() => setShowCreateModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateEntry}
            className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0d131f] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-400">
                เพิ่มรายการใหม่
              </span>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                รูปภาพ (ไม่บังคับ — ใช้ภาพเริ่มต้นหากไม่เลือก)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setCreateFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:text-slate-200 hover:file:bg-slate-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                ชื่อผู้ส่ง *
              </label>
              <LimitedInput
                type="text"
                required
                maxLength={MAX_GUEST_NAME_LENGTH}
                defaultValue={createName}
                onValueChange={setCreateName}
                className="w-full rounded-lg border border-slate-800 bg-[#090d16] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                ความสัมพันธ์
              </label>
              <select
                value={createTag}
                onChange={(e) => setCreateTag(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#090d16] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                {RELATION_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                คำอวยพร ({createMessage.length}/{MAX_MESSAGE_LENGTH})
              </label>
              <LimitedTextarea
                rows={3}
                maxLength={MAX_MESSAGE_LENGTH}
                defaultValue={createMessage}
                onValueChange={setCreateMessage}
                className="w-full rounded-lg border border-slate-800 bg-[#090d16] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 resize-none"
              />
            </div>

            {createError && (
              <p className="text-xs text-rose-400">{createError}</p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex-1 rounded-lg border border-slate-800 py-2 text-xs text-slate-300 hover:bg-slate-800/60"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 text-xs flex items-center justify-center gap-1.5"
              >
                {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                สร้างรายการ
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
