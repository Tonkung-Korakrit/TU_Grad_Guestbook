"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Tag,
  Layers,
  Heart,
  SearchSparkles,
  GraduationCap,
  Megaphone,
  Camera,
  ImagePlus,
  BookOpen,
  BarChart3,
} from "lucide-react";
import {
  CustomRelationTag,
  EventAnnouncement,
  GuestbookEntry,
  GuestbookMediaItem,
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_RELATION_TAG_LENGTH,
  RELATION_TAGS,
} from "@/types/database";
import { SafeImage, FALLBACK_IMAGE_SRC } from "@/components/ui/SafeImage";
import { AnimalAvatar } from "@/components/ui/AnimalAvatar";
import { RelationDropdown } from "@/components/ui/RelationDropdown";
import { PhotoModal, formatThaiDateTime } from "@/components/gallery/PhotoModal";
import { InAppCameraModal } from "@/components/camera/InAppCameraModal";
import {
  AdminDashboardSkeleton,
  AdminSessionSkeleton,
} from "@/components/admin/AdminSkeletons";
import {
  LimitedInput,
  LimitedTextarea,
} from "@/components/ui/LimitedFields";
import { getSupabaseClient } from "@/lib/supabase";
import { getLikedEntryIds, toggleLikedEntryId } from "@/lib/clientFingerprint";
import { processDualImage, triggerDownload } from "@/lib/imageProcessor";
import { uploadWithProgress } from "@/lib/retryFetch";
import { getEntryMediaItems } from "@/lib/mediaHelpers";
import {
  formatRelationTagDisplay,
  getRelationBadgeColorClass,
} from "@/lib/relationHelpers";
import { formatSmartWrap } from "@/lib/smartWrap";
import { buildZipBlob, type ZipEntryInput } from "@/lib/zipBuilder";
import {
  buildOfflineMemoryBookHtml,
  type MemoryBookEntryInput,
  type MemoryBookReplyInput,
} from "@/lib/memoryBookHtml";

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
  const [busyAction, setBusyAction] = useState<
    "toggle" | "graduate" | "delete" | null
  >(null);

  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [memoryBookProgress, setMemoryBookProgress] = useState<string | null>(
    null
  );

  // Edit modal state
  const [editingEntry, setEditingEntry] = useState<GuestbookEntry | null>(null);
  const [editName, setEditName] = useState("");
  const [editTag, setEditTag] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [editVisible, setEditVisible] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Create modal state (supports album up to 5 photos)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createTag, setCreateTag] = useState<string>(RELATION_TAGS[0]);
  const [createMessage, setCreateMessage] = useState("");
  const [createFiles, setCreateFiles] = useState<File[]>([]);
  const [createProgress, setCreateProgress] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [showCreateCameraModal, setShowCreateCameraModal] = useState(false);
  const createGalleryInputRef = useRef<HTMLInputElement>(null);
  const createCameraInputRef = useRef<HTMLInputElement>(null);

  // Announcement / Pinned meetup card modal state
  const [showAnnouncementModal, setShowAnnouncementModal] = useState(false);
  const [announcementActive, setAnnouncementActive] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementMessage, setAnnouncementMessage] = useState("");
  const [announcementLocation, setAnnouncementLocation] = useState("");
  const [announcementTime, setAnnouncementTime] = useState("");
  const [announcementBusy, setAnnouncementBusy] = useState(false);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [announcementSavedMsg, setAnnouncementSavedMsg] = useState<string | null>(null);

  // Relation Tags management modal state
  const [showTagsModal, setShowTagsModal] = useState(false);
  const [customTags, setCustomTags] = useState<CustomRelationTag[]>([]);
  const [newTagLabel, setNewTagLabel] = useState("");
  const [tagBusy, setTagBusy] = useState(false);
  const [tagError, setTagError] = useState<string | null>(null);

  // Confirm delete modal state (shared for entry & custom relation tag)
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<
    | { type: "entry"; id: string; label: string }
    | { type: "tag"; id: string; label: string }
    | null
  >(null);
  const [confirmDeleting, setConfirmDeleting] = useState(false);

  // Preview modal + likes state (so graduate can inspect albums & reply directly)
  const [previewEntry, setPreviewEntry] = useState<GuestbookEntry | null>(null);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const t = setTimeout(() => setLikedIds(getLikedEntryIds()), 0);
    return () => clearTimeout(t);
  }, []);

  const mergedCreateTags = useMemo(() => {
    const baseWithoutOther = RELATION_TAGS.filter((t) => t !== "Other");
    const seen = new Set<string>(baseWithoutOther);
    const merged: string[] = [...baseWithoutOther];
    for (const tag of customTags) {
      if (tag.is_active && !seen.has(tag.label) && tag.label !== "Other") {
        seen.add(tag.label);
        merged.push(tag.label);
      }
    }
    merged.push("Other");
    return merged;
  }, [customTags]);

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
    setPreviewEntry((cur) =>
      cur?.id === entryId
        ? { ...cur, likes_count: Math.max(0, cur.likes_count + delta) }
        : cur
    );
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const rpcName = nextLiked ? "increment_like" : "decrement_like";
    try {
      await supabase.rpc(rpcName, { entry_id: entryId });
    } catch {
      // ignore offline error
    }
  };

  const fetchCustomTags = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/relation-tags");
      if (!res.ok) return;
      const data = (await res.json()) as {
        customTags?: CustomRelationTag[];
        warning?: string;
      };
      setCustomTags(data.customTags || []);
      if (data.warning) {
        setTagError("ยังไม่ได้สร้างตาราง guestbook_relation_tags ใน Supabase");
      }
    } catch {
      // ignore
    }
  }, []);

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
      if (!append) {
        void fetchCustomTags();
      }
    } catch {
      setErrorMsg("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [fetchCustomTags]);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/session")
      .then((res) => res.json())
      .then(async (data: { authenticated?: boolean }) => {
        if (!active) return;
        if (data.authenticated) {
          setAuthenticated(true);
          setCheckingSession(false);
          await fetchEntries(0, false);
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
    setBusyAction("toggle");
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
      setBusyAction(null);
    }
  };

  const handleToggleGraduatePost = async (entry: GuestbookEntry) => {
    setBusyId(entry.id);
    setBusyAction("graduate");
    const nextState = !(
      entry.is_graduate_post || entry.client_fingerprint === "admin"
    );
    try {
      const res = await fetch("/api/admin/moderate", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: entry.id,
          is_graduate_post: nextState,
        }),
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
      setBusyAction(null);
    }
  };

  const fetchAnnouncement = async () => {
    setAnnouncementError(null);
    setAnnouncementSavedMsg(null);
    try {
      const res = await fetch("/api/admin/announcement");
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        announcement?: EventAnnouncement | null;
        error?: string;
        missingTable?: boolean;
      };
      if (!res.ok) {
        setAnnouncementError(
          data.missingTable
            ? "ยังไม่ได้สร้างตาราง guestbook_settings ใน Supabase (รัน SQL ใน schema.sql ก่อน)"
            : data.error || "โหลดประกาศไม่สำเร็จ"
        );
        return;
      }
      if (data.announcement) {
        setAnnouncementActive(data.announcement.is_active);
        setAnnouncementTitle(data.announcement.title);
        setAnnouncementMessage(data.announcement.message);
        setAnnouncementLocation(data.announcement.location || "");
        setAnnouncementTime(data.announcement.time_label || "");
      }
    } catch {
      setAnnouncementError("ไม่สามารถเชื่อมต่อเพื่อโหลดประกาศได้");
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnouncementBusy(true);
    setAnnouncementError(null);
    setAnnouncementSavedMsg(null);
    try {
      const res = await fetch("/api/admin/announcement", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_active: announcementActive,
          title: announcementTitle,
          message: announcementMessage,
          location: announcementLocation || null,
          time_label: announcementTime || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        missingTable?: boolean;
      };
      if (!res.ok) {
        setAnnouncementError(
          data.missingTable
            ? "ยังไม่ได้สร้างตาราง guestbook_settings ใน Supabase (รัน SQL ใน schema.sql ก่อน)"
            : data.error || "บันทึกประกาศไม่สำเร็จ"
        );
        return;
      }
      setAnnouncementSavedMsg("บันทึกประกาศเรียบร้อยแล้ว");
    } finally {
      setAnnouncementBusy(false);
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
    setCreateProgress(null);
    if (!createName.trim()) {
      setCreateError("กรุณากรอกชื่อผู้ส่ง");
      return;
    }

    setCreating(true);
    try {
      const mediaItems: GuestbookMediaItem[] = [];
      const filesToUpload = createFiles.slice(0, 5);

      for (let i = 0; i < filesToUpload.length; i++) {
        const file = filesToUpload[i];
        setCreateProgress(
          filesToUpload.length > 1
            ? `กำลังอัปโหลดรูป ${i + 1}/${filesToUpload.length}...`
            : "กำลังประมวลผลและอัปโหลดรูป..."
        );
        const dual = await processDualImage(file);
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

        let originalUrl: string | null = null;
        let originalKey: string | null = null;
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

        mediaItems.push({
          thumb_image_url: thumbData.publicUrl,
          thumb_storage_key: thumbData.storageKey,
          original_image_url: originalUrl,
          original_storage_key: originalKey,
        });
      }

      setCreateProgress("กำลังบันทึกข้อมูล...");
      const res = await fetch("/api/admin/moderate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          guest_name: createName.trim(),
          relation_tag: createTag || null,
          message: createMessage.trim() || null,
          media_items: mediaItems,
          thumb_image_url:
            mediaItems[0]?.thumb_image_url || FALLBACK_IMAGE_SRC,
          thumb_storage_key:
            mediaItems[0]?.thumb_storage_key || "local-fallback",
          original_image_url: mediaItems[0]?.original_image_url || null,
          original_storage_key: mediaItems[0]?.original_storage_key || null,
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
      setCreateFiles([]);
      setCreateProgress(null);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการสร้างรายการ"
      );
    } finally {
      setCreating(false);
      setCreateProgress(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setBusyAction("delete");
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
      setBusyAction(null);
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
        setMemoryBookProgress(`${i + 1}/${targetList.length}`);
        const mediaList = getEntryMediaItems(entry);
        const safeName =
          entry.guest_name.replace(/[^a-zA-Z0-9ก-๙_-]/g, "_") || "guest";
        const num = String(i + 1).padStart(3, "0");

        for (let m = 0; m < mediaList.length; m++) {
          const media = mediaList[m];
          const sourceUrl = media.original_image_url || media.thumb_image_url;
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
            const partSuffix = mediaList.length > 1 ? `-p${m + 1}` : "";
            zipItems.push({
              filename: `photos/${num}-${safeName}-${entry.id.slice(0, 6)}${partSuffix}.${ext}`,
              data: new Uint8Array(buf),
            });
          } catch {
            // skip failed individual image so remaining photos still export
          }
        }
      }

      const zipBlob = buildZipBlob(zipItems);
      await triggerDownload(
        zipBlob,
        `grad-guestbook-${new Date().toISOString().slice(0, 10)}.zip`
      );
    } finally {
      setMemoryBookProgress(null);
    }
  };

  const handleExportMemoryBook = async () => {
    if (entries.length === 0 || memoryBookProgress || exportProgress) return;
    const targetList = filteredEntries.length > 0 ? filteredEntries : entries;
    setMemoryBookProgress(`0/${targetList.length}`);

    try {
      let repliesByEntry: Record<string, MemoryBookReplyInput[]> = {};
      try {
        const repliesRes = await fetch("/api/admin/memory-book");
        if (repliesRes.ok) {
          const payload = (await repliesRes.json()) as {
            repliesByEntry?: Record<string, MemoryBookReplyInput[]>;
          };
          repliesByEntry = payload.repliesByEntry || {};
        }
      } catch {
        // continue without replies if request fails
      }

      const zipItems: ZipEntryInput[] = [];
      const bookEntries: MemoryBookEntryInput[] = [];

      for (let i = 0; i < targetList.length; i++) {
        const entry = targetList[i];
        setMemoryBookProgress(`${i + 1}/${targetList.length}`);
        const mediaList = getEntryMediaItems(entry);
        const safeName =
          entry.guest_name.replace(/[^a-zA-Z0-9ก-๙_-]/g, "_") || "guest";
        const num = String(i + 1).padStart(3, "0");
        const localPhotoPaths: string[] = [];

        for (let m = 0; m < mediaList.length; m++) {
          const media = mediaList[m];
          const sourceUrl = media.original_image_url || media.thumb_image_url;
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
            const partSuffix = mediaList.length > 1 ? `-p${m + 1}` : "";
            const relPath = `photos/${num}-${safeName}-${entry.id.slice(0, 6)}${partSuffix}.${ext}`;
            zipItems.push({
              filename: relPath,
              data: new Uint8Array(buf),
            });
            localPhotoPaths.push(`./${relPath}`);
          } catch {
            // skip failed image
          }
        }

        bookEntries.push({
          id: entry.id,
          guest_name: entry.guest_name,
          relation_tag: entry.relation_tag,
          message: entry.message,
          likes_count: entry.likes_count,
          is_graduate_post:
            entry.is_graduate_post || entry.client_fingerprint === "admin",
          created_at: entry.created_at,
          localPhotoPaths,
          replies: repliesByEntry[entry.id] || [],
        });
      }

      const graduateName =
        process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";
      const eventTitle =
        process.env.NEXT_PUBLIC_EVENT_TITLE ||
        "Graduation Interactive Guestbook";

      const html = buildOfflineMemoryBookHtml({
        graduateName,
        eventTitle,
        entries: bookEntries,
      });

      zipItems.unshift({
        filename: "index.html",
        data: new TextEncoder().encode(html),
      });

      const zipBlob = buildZipBlob(zipItems);
      await triggerDownload(
        zipBlob,
        `grad-memory-book-${new Date().toISOString().slice(0, 10)}.zip`
      );
    } finally {
      setMemoryBookProgress(null);
    }
  };

  const handleAddCustomTag = async (e: React.FormEvent) => {
    e.preventDefault();
    setTagError(null);
    const trimmed = newTagLabel.trim();
    if (!trimmed) return;
    setTagBusy(true);
    try {
      const res = await fetch("/api/admin/relation-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: trimmed }),
      });
      if (res.status === 401) {
        setShowTagsModal(false);
        setAuthenticated(false);
        setErrorMsg("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTagError(data.error || "เพิ่มคำความสัมพันธ์ไม่สำเร็จ");
        return;
      }
      setCustomTags((prev) => [...prev, data.tag as CustomRelationTag]);
      setNewTagLabel("");
    } finally {
      setTagBusy(false);
    }
  };

  const handleToggleCustomTag = async (tag: CustomRelationTag) => {
    setTagBusy(true);
    setTagError(null);
    try {
      const res = await fetch("/api/admin/relation-tags", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: tag.id, is_active: !tag.is_active }),
      });
      if (res.status === 401) {
        setShowTagsModal(false);
        setAuthenticated(false);
        setErrorMsg("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return;
      }
      if (res.ok) {
        const { tag: updated } = await res.json();
        setCustomTags((prev) =>
          prev.map((t) => (t.id === updated.id ? updated : t))
        );
      }
    } finally {
      setTagBusy(false);
    }
  };

  const handleDeleteCustomTag = async (id: string) => {
    setTagBusy(true);
    setTagError(null);
    try {
      const res = await fetch("/api/admin/relation-tags", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (res.status === 401) {
        setShowTagsModal(false);
        setAuthenticated(false);
        setErrorMsg("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return;
      }
      if (res.ok) {
        setCustomTags((prev) => prev.filter((t) => t.id !== id));
      }
    } finally {
      setTagBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTarget || confirmDeleting) return;
    setConfirmDeleting(true);
    try {
      if (confirmDeleteTarget.type === "entry") {
        await handleDelete(confirmDeleteTarget.id);
      } else {
        await handleDeleteCustomTag(confirmDeleteTarget.id);
      }
      setConfirmDeleteTarget(null);
    } finally {
      setConfirmDeleting(false);
    }
  };
  const visibleCount = entries.filter((e) => e.is_visible).length;
  const hiddenCount = entries.length - visibleCount;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090d16]/88 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] ring-1 ring-white/10 px-3 py-1.5 text-xs sm:text-sm text-slate-200 hover:text-emerald-300 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            กลับหน้าหลัก
          </Link>
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-[11px] font-medium text-emerald-300">
              <Shield className="w-3.5 h-3.5" />
              <span>Admin · Korakrit_P</span>
            </div>
            {authenticated && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                title="ออกจากระบบ"
                className="inline-flex items-center gap-1 rounded-full border border-white/10 hover:border-rose-500/40 bg-[#0d1422] px-3 py-1 text-[11px] text-slate-300 hover:text-rose-300 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออก</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 sm:py-6">
        {checkingSession ? (
          <AdminSessionSkeleton />
        ) : !authenticated ? (
          <div className="relative max-w-sm mx-auto mt-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-4 rounded-3xl bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.16)_0%,transparent_72%)] blur-2xl"
            />
            <form
              onSubmit={handleLogin}
              className="relative rounded-3xl ring-1 ring-white/10 border-t border-white/20 bg-[#0d1422]/95 backdrop-blur-md p-6 sm:p-7 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.9)]"
            >
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-emerald-300 text-xs font-medium">
                {/* <Lock className="w-4 h-4" /> */}
                <span>Authentication Korakrit_P</span>
              </div>
              <h1 className="text-lg font-bold text-white tracking-tight">
                Manage Guestbook
              </h1>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="xxxxxxx"
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
              {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 active:scale-[0.98] text-slate-950 font-bold py-3 text-sm shadow-lg shadow-emerald-500/20 transition flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Login
              </button>
            </form>
          </div>
        ) : loading && entries.length === 0 ? (
          <AdminDashboardSkeleton />
        ) : (
          <div className="space-y-5">
            {/* Floating Dashboard Header + Quick Action Bar */}
            <div className="rounded-2xl sm:rounded-3xl ring-1 ring-white/[0.08] border-t border-white/15 bg-[#0d1422]/90 backdrop-blur-md p-4 sm:p-5 shadow-[0_14px_38px_rgba(0,0,0,0.75)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <h1 className="text-base sm:text-lg font-bold text-white">
                    จัดการสมุดอวยพร
                  </h1>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                    <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-slate-200">
                      ทั้งหมด {entries.length}
                    </span>
                    <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-emerald-300">
                      แสดงอยู่ {visibleCount}
                    </span>
                    <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-amber-300">
                      ซ่อนอยู่ {hiddenCount}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => {
                      setShowAnnouncementModal(true);
                      void fetchAnnouncement();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 hover:border-emerald-400/50 bg-[#090d16] px-3.5 py-2 text-xs text-emerald-300 transition"
                  >
                    <Megaphone className="w-3.5 h-3.5" />
                    ประกาศนัดเจอ
                  </button>
                  <button
                    onClick={() => {
                      setTagError(null);
                      setShowTagsModal(true);
                      void fetchCustomTags();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 hover:border-amber-400/50 bg-[#090d16] px-3.5 py-2 text-xs text-amber-300 transition"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    แท็กความสัมพันธ์
                  </button>
                  <button
                    onClick={() => void handleExportMemoryBook()}
                    disabled={
                      Boolean(memoryBookProgress) ||
                      Boolean(exportProgress) ||
                      entries.length === 0
                    }
                    title="Export Offline Memory Book (ไฟล์ .zip ที่มี index.html + โฟลเดอร์ photos + พิมพ์เป็น PDF)"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 hover:border-emerald-400/50 bg-[#090d16] px-3.5 py-2 text-xs text-emerald-300 transition disabled:opacity-50"
                  >
                    {memoryBookProgress ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5" />
                    )}
                    {memoryBookProgress
                      ? `กำลังสร้าง ${memoryBookProgress}`
                      : "Memory Book"}
                  </button>
                  <button
                    onClick={() => void handleExportZip()}
                    disabled={
                      Boolean(exportProgress) ||
                      Boolean(memoryBookProgress) ||
                      entries.length === 0
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 hover:border-cyan-400/50 bg-[#090d16] px-3.5 py-2 text-xs text-cyan-300 transition disabled:opacity-50"
                  >
                    {exportProgress ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    {exportProgress ? `กำลังโหลด ${exportProgress}` : "Export ZIP"}
                  </button>
                  <Link
                    href="/recap"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 hover:border-amber-400/50 bg-[#090d16] px-3.5 py-2 text-xs text-amber-300 transition"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    สรุปความทรงจำ
                  </Link>
                  <button
                    disabled={loading}
                    onClick={() => void fetchEntries(0, false)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 hover:border-white/25 bg-[#090d16] px-3.5 py-2 text-xs text-slate-200 transition disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                    รีเฟรช
                  </button>
                  <button
                    onClick={() => setShowCreateModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-bold px-4 py-2 text-xs shadow-md shadow-emerald-500/20 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    เพิ่มรายการ
                  </button>
                </div>
              </div>

              {/* Search & Filter */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1 border-t border-white/[0.06]">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหาชื่อ, คำอวยพร, แท็กความสัมพันธ์..."
                    className="w-full rounded-xl border border-white/10 bg-[#090d16] pl-10 pr-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  {(["all", "visible", "hidden"] as FilterMode[]).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => setFilterMode(mode)}
                      className={`px-3.5 py-2 rounded-full text-xs font-medium border transition ${
                        filterMode === mode
                          ? "bg-emerald-500/15 border-emerald-400/70 text-emerald-300"
                          : "bg-[#090d16] border-white/10 text-slate-400 hover:border-white/25 hover:text-slate-200"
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
            </div>

            {/* Admin Entries Grid (Home-theme Post Cards + Admin Action Footer) */}
            {filteredEntries.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0d1422]/70 py-14 text-center text-xs text-slate-400">
                ไม่พบรายการที่ตรงกับตัวกรอง
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredEntries.map((entry) => {
                  const mediaCount = getEntryMediaItems(entry).length;
                  return (
                    <div
                      key={entry.id}
                      className={`rounded-2xl overflow-hidden bg-[#111928] border-t border-white/15 shadow-[0_16px_38px_rgba(0,0,0,0.8)] flex flex-col transition ${
                        entry.is_visible
                          ? "ring-1 ring-white/[0.08]"
                          : "ring-1 ring-amber-400/50 opacity-80"
                      }`}
                    >
                      {/* Mini IG-style Post Header */}
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#0c121e] border-b border-white/[0.07]">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <AnimalAvatar
                            seed={entry.author_avatar_seed || entry.id}
                            alt={entry.guest_name}
                            className="w-8 h-8"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 min-w-0">
                              <p className="font-bold text-xs sm:text-sm text-white truncate">
                                {entry.guest_name}
                              </p>
                              {entry.relation_tag && (
                                <span
                                  className={`shrink-0 max-w-[110px] truncate font-mono text-[10px] px-1.5 py-0.5 rounded-full ${getRelationBadgeColorClass(
                                    entry.relation_tag
                                  )}`}
                                >
                                  {formatRelationTagDisplay(entry.relation_tag)}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-400 leading-tight mt-0.5">
                              {formatThaiDateTime(entry.created_at)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {(entry.is_graduate_post ||
                            entry.client_fingerprint === "admin") && (
                            <span
                              title="ภาพจากเจ้าตัว"
                              className="inline-flex items-center gap-1 font-mono text-[10px] px-2 py-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 text-amber-300"
                            >
                              <GraduationCap className="w-3 h-3" />
                              เจ้าตัว
                            </span>
                          )}
                          <span
                            className={`font-mono text-[10px] px-2 py-0.5 rounded-full border ${
                              entry.is_visible
                                ? "text-emerald-300 border-emerald-500/35 bg-emerald-500/15"
                                : "text-amber-300 border-amber-500/40 bg-amber-500/15"
                            }`}
                          >
                            {entry.is_visible ? "แสดง" : "ซ่อน"}
                          </span>
                        </div>
                      </div>

                      {/* Image Area (click to inspect album & reply as Graduate) */}
                      <button
                        type="button"
                        onClick={() => setPreviewEntry(entry)}
                        title="แตะเพื่อดูอัลบั้มเต็มหรือตอบกลับในแชท"
                        className="group relative w-full aspect-[4/3] bg-[#05070c] overflow-hidden text-left"
                      >
                        <SafeImage
                          src={entry.thumb_image_url}
                          alt={entry.guest_name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />

                        {mediaCount > 1 && (
                          <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 backdrop-blur-md ring-1 ring-white/20 px-2 py-0.5 font-mono text-[10px] font-medium text-white shadow">
                            <Layers className="w-3 h-3 text-emerald-300" />
                            <span>{mediaCount}</span>
                          </span>
                        )}

                        <span className="absolute bottom-2 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/55 backdrop-blur-md ring-1 ring-white/15 px-2 py-0.5 font-mono text-[10px] text-white/90">
                          <Heart className="w-3 h-3 text-rose-400" />
                          <span>{entry.likes_count}</span>
                        </span>

                        <span className="absolute bottom-2 right-2.5 p-1.5 rounded-full bg-black/55 backdrop-blur-md ring-1 ring-white/15 text-white/85 opacity-85 group-hover:opacity-100 transition">
                          <SearchSparkles className="w-3.5 h-3.5" />
                        </span>
                      </button>

                      {/* Message Preview + Admin Actions */}
                      <div className="flex-1 flex flex-col justify-between gap-3 p-3.5 bg-[#0d1422]">
                        {entry.message ? (
                          <p className="text-xs text-slate-200 leading-relaxed line-clamp-2 [overflow-wrap:anywhere]">
                            {formatSmartWrap(entry.message)}
                          </p>
                        ) : (
                          <p className="font-mono text-[11px] text-slate-500">
                            &gt;_ ไม่มีข้อความอวยพร
                          </p>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-white/[0.06]">
                          <button
                            disabled={busyId === entry.id}
                            onClick={() => openEditModal(entry)}
                            className="flex items-center justify-center gap-1 rounded-xl border border-white/10 hover:border-white/25 bg-[#090d16] py-2 text-xs text-slate-200 transition disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            แก้ไข
                          </button>
                          <button
                            disabled={busyId === entry.id}
                            onClick={() => void handleToggleGraduatePost(entry)}
                            title="สลับสถานะภาพจากเจ้าตัว (ขึ้นส่วนแรกของหน้าดูทั้งหมด)"
                            className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs transition disabled:opacity-50 ${
                              entry.is_graduate_post ||
                              entry.client_fingerprint === "admin"
                                ? "border-amber-400/45 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25"
                                : "border-white/10 bg-[#090d16] text-slate-300 hover:border-amber-400/40"
                            }`}
                          >
                            {busyId === entry.id &&
                            busyAction === "graduate" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                            ) : (
                              <GraduationCap className="w-3.5 h-3.5" />
                            )}
                            เจ้าตัว
                          </button>
                          <button
                            disabled={busyId === entry.id}
                            onClick={() => void handleToggleVisibility(entry)}
                            className="flex items-center justify-center gap-1 rounded-xl border border-white/10 hover:border-white/25 bg-[#090d16] py-2 text-xs text-slate-200 transition disabled:opacity-50"
                          >
                            {busyId === entry.id && busyAction === "toggle" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                            ) : entry.is_visible ? (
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
                            onClick={() =>
                              setConfirmDeleteTarget({
                                type: "entry",
                                id: entry.id,
                                label: entry.guest_name,
                              })
                            }
                            className="flex items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 py-2 text-xs text-rose-300 transition disabled:opacity-50"
                          >
                            {busyId === entry.id && busyAction === "delete" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            ลบ
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {hasMore && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void fetchEntries(entries.length, true)}
                  className="inline-flex items-center gap-2 rounded-full border border-white/10 hover:border-emerald-400/50 bg-[#0d1422] px-5 py-2 text-xs font-mono text-emerald-300 transition disabled:opacity-50"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/88 backdrop-blur-md"
        >
          <form
            key={editingEntry.id}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-2xl sm:rounded-3xl ring-1 ring-white/10 border-t border-white/20 bg-[#0d1422] p-5 sm:p-6 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.92)] animate-slide-up"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-400">
                แก้ไขรายการ
              </span>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                ชื่อผู้ส่ง
              </label>
              <LimitedInput
                type="text"
                required
                maxLength={MAX_GUEST_NAME_LENGTH}
                defaultValue={editName}
                onValueChange={setEditName}
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                ความสัมพันธ์
              </label>
              <LimitedInput
                type="text"
                maxLength={MAX_RELATION_TAG_LENGTH}
                defaultValue={editTag}
                onValueChange={setEditTag}
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                คำอวยพร ({editMessage.length}/{MAX_MESSAGE_LENGTH})
              </label>
              <LimitedTextarea
                rows={3}
                maxLength={MAX_MESSAGE_LENGTH}
                defaultValue={editMessage}
                onValueChange={setEditMessage}
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition resize-none"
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
                className="flex-1 rounded-xl border border-white/10 py-2.5 text-xs text-slate-300 hover:bg-white/[0.05] transition"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 transition"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/88 backdrop-blur-md"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateEntry}
            className="w-full max-w-md rounded-2xl sm:rounded-3xl ring-1 ring-white/10 border-t border-white/20 bg-[#0d1422] p-5 sm:p-6 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.92)] animate-slide-up"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-400">
                เพิ่มรายการใหม่
              </span>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-200">
                  รูปภาพ (เลือกได้สูงสุด 5 รูปเป็นอัลบั้ม — ไม่บังคับ)
                </label>
                {createFiles.length > 0 && (
                  <span className="font-mono text-[11px] text-emerald-300">
                    {createFiles.length}/5
                  </span>
                )}
              </div>
              <input
                ref={createGalleryInputRef}
                type="file"
                accept="image/*"
                multiple
                disabled={creating}
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  if (picked.length === 0) return;
                  setCreateFiles((prev) => [...prev, ...picked].slice(0, 5));
                  e.target.value = "";
                }}
                className="hidden"
              />
              <input
                ref={createCameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                disabled={creating}
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  if (picked.length === 0) return;
                  setCreateFiles((prev) => [...prev, ...picked].slice(0, 5));
                  e.target.value = "";
                }}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={creating || createFiles.length >= 5}
                  onClick={() => setShowCreateCameraModal(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 py-2.5 px-3 text-xs font-medium text-emerald-300 transition disabled:opacity-50"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>เปิดกล้องถ่ายรูป</span>
                </button>
                <button
                  type="button"
                  disabled={creating || createFiles.length >= 5}
                  onClick={() => createGalleryInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#090d16] hover:border-emerald-400/50 py-2.5 px-3 text-xs font-medium text-slate-200 transition disabled:opacity-50"
                >
                  <ImagePlus className="w-4 h-4 shrink-0 text-cyan-300" />
                  <span>เลือกจากคลัง</span>
                </button>
              </div>
              {createFiles.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {createFiles.map((file, idx) => (
                    <span
                      key={`${file.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#090d16] px-2.5 py-1 text-[11px] text-slate-300"
                    >
                      <span className="max-w-[120px] truncate">
                        {idx + 1}. {file.name}
                      </span>
                      <button
                        type="button"
                        disabled={creating}
                        onClick={() =>
                          setCreateFiles((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="text-slate-400 hover:text-rose-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                ชื่อผู้ส่ง *
              </label>
              <LimitedInput
                type="text"
                required
                maxLength={MAX_GUEST_NAME_LENGTH}
                defaultValue={createName}
                onValueChange={setCreateName}
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                ความสัมพันธ์
              </label>
              <RelationDropdown
                options={mergedCreateTags}
                value={createTag}
                onChange={setCreateTag}
                disabled={creating}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                คำอวยพร ({createMessage.length}/{MAX_MESSAGE_LENGTH})
              </label>
              <LimitedTextarea
                rows={3}
                maxLength={MAX_MESSAGE_LENGTH}
                defaultValue={createMessage}
                onValueChange={setCreateMessage}
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition resize-none"
              />
            </div>

            {createProgress && (
              <p className="text-xs font-mono text-emerald-300">
                {createProgress}
              </p>
            )}

            {createError && (
              <p className="text-xs text-rose-400">{createError}</p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex-1 rounded-xl border border-white/10 py-2.5 text-xs text-slate-300 hover:bg-white/[0.05] transition"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 transition"
              >
                {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                สร้างรายการ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Relation Tags Manager Modal */}
      {showTagsModal && (
        <div
          onClick={() => setShowTagsModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/88 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[85dvh] rounded-2xl sm:rounded-3xl ring-1 ring-white/10 border-t border-white/20 bg-[#0d1422] p-5 sm:p-6 flex flex-col gap-4 overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.92)] animate-slide-up"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5">
                <Tag className="w-4 h-4" />
                จัดการแท็กความสัมพันธ์
              </span>
              <button
                type="button"
                onClick={() => setShowTagsModal(false)}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddCustomTag} className="flex gap-2">
              <input
                type="text"
                maxLength={MAX_RELATION_TAG_LENGTH}
                value={newTagLabel}
                onChange={(e) => setNewTagLabel(e.target.value)}
                placeholder="เพิ่มคำใหม่ (เช่น Senior-CSTU)"
                className="flex-1 min-w-0 rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
              <button
                type="submit"
                disabled={tagBusy || !newTagLabel.trim()}
                className="shrink-0 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-50 text-slate-950 font-bold px-3.5 py-2 text-xs inline-flex items-center gap-1 transition"
              >
                {tagBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                เพิ่ม
              </button>
            </form>

            {tagError && <p className="text-xs text-rose-400">{tagError}</p>}

            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              <div className="space-y-2">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium text-slate-400">
                    คำที่เพิ่มจาก Admin ({customTags.length})
                  </p>
                  <p className="text-[10px] text-slate-500">
                    ซ่อน = โพสต์เดิมยังแสดงคำนี้ตามปกติ แต่หน้าสร้างโพสต์ใหม่จะเลือกไม่ได้
                  </p>
                </div>
                {customTags.length === 0 ? (
                  <p className="text-xs text-slate-500 font-mono py-2">
                    ยังไม่มีแท็กเพิ่มเติม
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {customTags.map((tag) => (
                      <div
                        key={tag.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#090d16] px-3.5 py-2"
                      >
                        <span
                          className={`font-mono text-xs truncate ${
                            tag.is_active
                              ? "text-slate-100"
                              : "text-slate-500 line-through"
                          }`}
                        >
                          {tag.label}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={tagBusy}
                            onClick={() => void handleToggleCustomTag(tag)}
                            title={
                              tag.is_active
                                ? "กดเพื่อซ่อนจากตัวเลือกอัปโหลดใหม่"
                                : "กดเพื่อเปิดให้เลือกในหน้าอัปโหลด"
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                              tag.is_active
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                            }`}
                          >
                            {tag.is_active ? (
                              <>
                                <Eye className="w-3 h-3" />
                                <span>แสดง</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3 h-3" />
                                <span>ซ่อน</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={tagBusy}
                            onClick={() =>
                              setConfirmDeleteTarget({
                                type: "tag",
                                id: tag.id,
                                label: tag.label,
                              })
                            }
                            aria-label="ลบแท็ก"
                            className="p-1.5 rounded-full text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                <p className="text-[11px] font-medium text-slate-400">
                  คำพื้นฐานที่ตั้งไว้บนเว็บ (Fix)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {RELATION_TAGS.map((t) => (
                    <span
                      key={t}
                      className="font-mono text-[10px] px-2.5 py-1 rounded-full border border-white/10 bg-[#090d16] text-slate-400"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {previewEntry && (
        <PhotoModal
          key={previewEntry.id}
          entry={previewEntry}
          liked={likedIds.has(previewEntry.id)}
          onToggleLike={(id) => void handleToggleLike(id)}
          onClose={() => setPreviewEntry(null)}
        />
      )}

      {/* Announcement / Pinned Meetup Card Modal */}
      {showAnnouncementModal && (
        <div
          onClick={() => setShowAnnouncementModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/88 backdrop-blur-md"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveAnnouncement}
            className="w-full max-w-md rounded-2xl sm:rounded-3xl ring-1 ring-white/10 border-t border-white/20 bg-[#0d1422] p-5 sm:p-6 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.92)] animate-slide-up"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                <Megaphone className="w-4 h-4" />
                การ์ดประกาศ / ปักหมุดนัดเจอ
              </span>
              <button
                type="button"
                onClick={() => setShowAnnouncementModal(false)}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={announcementActive}
                onChange={(e) => setAnnouncementActive(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>แสดงการ์ดประกาศนี้บนหน้าหลัก (/)</span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                หัวข้อประกาศ
              </label>
              <input
                type="text"
                maxLength={80}
                value={announcementTitle}
                onChange={(e) => setAnnouncementTitle(e.target.value)}
                placeholder="เช่น จุดนัดเจอถ่ายรูปวันรับปริญญา 🎓"
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                รายละเอียด ({announcementMessage.length}/300)
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={announcementMessage}
                onChange={(e) => setAnnouncementMessage(e.target.value)}
                placeholder="เช่น แวะมาถ่ายรูปด้วยกันได้ที่หน้าหอประชุม หรือทักแชทมาได้เลยนะ!"
                className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 transition resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                  สถานที่ (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={announcementLocation}
                  onChange={(e) => setAnnouncementLocation(e.target.value)}
                  placeholder="หน้าตึก CS"
                  className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 transition"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                  เวลา (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={announcementTime}
                  onChange={(e) => setAnnouncementTime(e.target.value)}
                  placeholder="10:00 - 15:00"
                  className="w-full rounded-xl border border-white/10 bg-[#090d16] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400 transition"
                />
              </div>
            </div>

            {announcementError && (
              <p className="text-xs text-rose-400">{announcementError}</p>
            )}
            {announcementSavedMsg && (
              <p className="text-xs text-emerald-300">{announcementSavedMsg}</p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAnnouncementModal(false)}
                className="flex-1 rounded-xl border border-white/10 py-2.5 text-xs text-slate-300 hover:bg-white/[0.05] transition"
              >
                ปิด
              </button>
              <button
                type="submit"
                disabled={announcementBusy}
                className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
              >
                {announcementBusy && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                บันทึกประกาศ
              </button>
            </div>
          </form>
        </div>
      )}

      {showCreateCameraModal && (
        <InAppCameraModal
          onCapture={(file) => {
            setCreateFiles((prev) => [...prev, file].slice(0, 5));
            setShowCreateCameraModal(false);
          }}
          onClose={() => setShowCreateCameraModal(false)}
          onFallbackNativeCamera={() => {
            setShowCreateCameraModal(false);
            createCameraInputRef.current?.click();
          }}
        />
      )}

      {/* Confirm Delete Modal */}
      {confirmDeleteTarget && (
        <div
          onClick={() => {
            if (!confirmDeleting) setConfirmDeleteTarget(null);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl sm:rounded-3xl ring-1 ring-rose-500/30 border-t border-white/15 bg-[#0d1422] p-5 sm:p-6 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.95)] animate-slide-up"
          >
            <div className="flex items-center gap-2.5 text-rose-400">
              <span className="w-9 h-9 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {confirmDeleteTarget.type === "tag"
                    ? "ยืนยันการลบแท็กความสัมพันธ์"
                    : "ยืนยันการลบโพสต์ถาวร"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  การดำเนินการนี้ไม่สามารถย้อนกลับได้
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-200 leading-relaxed">
              {confirmDeleteTarget.type === "tag" ? (
                <>
                  ต้องการลบแท็ก{" "}
                  <span className="font-mono font-semibold text-amber-300">
                    &quot;{confirmDeleteTarget.label}&quot;
                  </span>{" "}
                  ออกจากรายการใช่หรือไม่? (หากต้องการแค่ปิดไม่ให้เลือกใหม่
                  แนะนำให้กดปุ่ม <strong>ซ่อน</strong> แทน)
                </>
              ) : (
                <>
                  ต้องการลบโพสต์ของ{" "}
                  <span className="font-semibold text-white">
                    &quot;{confirmDeleteTarget.label}&quot;
                  </span>{" "}
                  และไฟล์ภาพทั้งหมดบน Cloud ถาวรใช่หรือไม่?
                </>
              )}
            </p>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={confirmDeleting}
                onClick={() => setConfirmDeleteTarget(null)}
                className="flex-1 rounded-xl border border-white/10 py-2.5 text-xs text-slate-300 hover:bg-white/[0.05] disabled:opacity-50 transition"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={confirmDeleting}
                onClick={() => void handleConfirmDelete()}
                className="flex-1 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
              >
                {confirmDeleting && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                ยืนยันการลบ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
