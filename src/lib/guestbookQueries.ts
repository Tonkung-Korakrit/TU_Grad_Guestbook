import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { resolveEntryAuthorAvatarSeed } from "@/lib/avatarSeed";
import { getEntryMediaItems } from "@/lib/mediaHelpers";
import {
  MAX_RELATION_TAG_LENGTH,
  RELATION_TAGS,
  type EventAnnouncement,
  type GuestbookEntry,
} from "@/types/database";

export const ENTRY_SELECT_COLUMNS =
  "id, guest_name, relation_tag, message, thumb_image_url, original_image_url, thumb_storage_key, original_storage_key, media_items, likes_count, is_visible, client_fingerprint, created_at";

export function toPublicGuestbookEntry(
  row: Record<string, unknown>
): GuestbookEntry {
  const { client_fingerprint, id, ...rest } = row;
  return {
    ...(rest as Omit<
      GuestbookEntry,
      "id" | "author_avatar_seed" | "is_graduate_post"
    >),
    id: String(id),
    author_avatar_seed: resolveEntryAuthorAvatarSeed(
      String(id),
      typeof client_fingerprint === "string" ? client_fingerprint : null
    ),
    is_graduate_post: client_fingerprint === "admin",
  };
}

export function mergeActiveRelationTags(customLabels: string[]): string[] {
  const baseWithoutOther = RELATION_TAGS.filter((t) => t !== "Other");
  const seen = new Set<string>(baseWithoutOther);
  const merged: string[] = [...baseWithoutOther];

  for (const label of customLabels) {
    const trimmed = label.trim();
    if (trimmed && trimmed !== "Other" && !seen.has(trimmed)) {
      seen.add(trimmed);
      merged.push(trimmed);
    }
  }

  merged.push("Other");
  return merged;
}

export async function getActiveRelationTagsList(): Promise<string[]> {
  if (!isSupabaseConfigured()) return [...RELATION_TAGS];
  const supabase = getSupabaseClient();
  if (!supabase) return [...RELATION_TAGS];

  try {
    const { data, error } = await supabase
      .from("guestbook_relation_tags")
      .select("label")
      .eq("is_active", true)
      .order("created_at", { ascending: true });

    if (error || !data) return [...RELATION_TAGS];
    return mergeActiveRelationTags(data.map((row) => String(row.label)));
  } catch {
    return [...RELATION_TAGS];
  }
}

export interface GraduationRecapData {
  totalEntries: number;
  totalPhotos: number;
  totalLikes: number;
  totalReplies: number;
  graduatePostsCount: number;
  topLikedEntries: GuestbookEntry[];
  tagBreakdown: { tag: string; count: number; percent: number }[];
  latestEntries: GuestbookEntry[];
}

export async function getGraduationRecapData(): Promise<GraduationRecapData | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  try {
    const [entriesRes, repliesCountRes] = await Promise.all([
      supabase
        .from("guestbook_entries")
        .select(ENTRY_SELECT_COLUMNS)
        .eq("is_visible", true)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("guestbook_replies")
        .select("id", { count: "exact", head: true }),
    ]);

    if (entriesRes.error) return null;

    const allEntries = (entriesRes.data ?? []).map((row) =>
      toPublicGuestbookEntry(row)
    );
    const totalEntries = allEntries.length;
    const totalPhotos = allEntries.reduce(
      (sum, entry) => sum + Math.max(1, getEntryMediaItems(entry).length),
      0
    );
    const totalLikes = allEntries.reduce(
      (sum, entry) => sum + (entry.likes_count || 0),
      0
    );
    const totalReplies =
      typeof repliesCountRes.count === "number" ? repliesCountRes.count : 0;
    const graduatePostsCount = allEntries.filter(
      (e) => e.is_graduate_post
    ).length;

    const tagCounts = new Map<string, number>();
    for (const entry of allEntries) {
      const label = (entry.relation_tag || "").trim() || "ไม่ระบุแท็ก";
      tagCounts.set(label, (tagCounts.get(label) || 0) + 1);
    }

    const tagBreakdown = Array.from(tagCounts.entries())
      .map(([tag, count]) => ({
        tag,
        count,
        percent:
          totalEntries > 0 ? Math.round((count / totalEntries) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const topLikedEntries = [...allEntries]
      .sort(
        (a, b) =>
          (b.likes_count || 0) - (a.likes_count || 0) ||
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 3);

    const latestEntries = allEntries.slice(0, 4);

    return {
      totalEntries,
      totalPhotos,
      totalLikes,
      totalReplies,
      graduatePostsCount,
      topLikedEntries,
      tagBreakdown,
      latestEntries,
    };
  } catch {
    return null;
  }
}

export async function getEventAnnouncement(): Promise<EventAnnouncement | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from("guestbook_settings")
      .select("value, updated_at")
      .eq("key", "event_announcement")
      .maybeSingle();

    if (error || !data || !data.value || typeof data.value !== "object") {
      return null;
    }

    const raw = data.value as Record<string, unknown>;
    return {
      is_active: Boolean(raw.is_active),
      title: typeof raw.title === "string" ? raw.title : "",
      message: typeof raw.message === "string" ? raw.message : "",
      location: typeof raw.location === "string" ? raw.location : null,
      time_label: typeof raw.time_label === "string" ? raw.time_label : null,
      updated_at:
        typeof data.updated_at === "string" ? data.updated_at : undefined,
    };
  } catch {
    return null;
  }
}

export async function getVisibleEntriesByIds(
  ids: string[]
): Promise<GuestbookEntry[] | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const cleanIds = Array.from(
    new Set(ids.map((id) => id.trim()).filter(Boolean))
  ).slice(0, 50);
  if (cleanIds.length === 0) return [];

  try {
    const { data, error } = await supabase
      .from("guestbook_entries")
      .select(ENTRY_SELECT_COLUMNS)
      .in("id", cleanIds)
      .eq("is_visible", true)
      .order("created_at", { ascending: false });

    if (error) return null;
    return (data ?? []).map((row) => toPublicGuestbookEntry(row));
  } catch {
    return null;
  }
}

export async function getSingleVisibleEntry(
  id: string
): Promise<GuestbookEntry | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from("guestbook_entries")
      .select(ENTRY_SELECT_COLUMNS)
      .eq("id", id)
      .eq("is_visible", true)
      .single();

    if (error || !data) return null;
    return toPublicGuestbookEntry(data);
  } catch {
    return null;
  }
}

export async function getVisibleGuestbookPage(params?: {
  offset?: number;
  limit?: number;
  q?: string;
  tag?: string;
  graduateOnly?: boolean;
}): Promise<{ entries: GuestbookEntry[]; count?: number } | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const offset = Math.max(0, params?.offset ?? 0);
  const limit = Math.min(24, Math.max(1, params?.limit ?? 12));
  const rawQuery = (params?.q || "").trim().slice(0, 80);
  const rawTag = (params?.tag || "").trim().slice(0, MAX_RELATION_TAG_LENGTH);
  const graduateOnly = Boolean(params?.graduateOnly);
  const isFiltered =
    graduateOnly ||
    Boolean(rawQuery) ||
    (Boolean(rawTag) && rawTag !== "ALL");

  try {
    let query = supabase
      .from("guestbook_entries")
      .select(ENTRY_SELECT_COLUMNS, {
        count: offset === 0 || isFiltered ? "exact" : undefined,
      })
      .eq("is_visible", true);

    if (graduateOnly) {
      query = query.eq("client_fingerprint", "admin");
    }

    if (rawTag && rawTag !== "ALL") {
      if (rawTag === "Other") {
        const known = new Set<string>(
          RELATION_TAGS.filter((t) => t !== "Other")
        );
        const { data: activeTags } = await supabase
          .from("guestbook_relation_tags")
          .select("label")
          .eq("is_active", true);
        if (Array.isArray(activeTags)) {
          for (const row of activeTags) {
            const label = String(row.label || "").trim();
            if (label && label !== "Other") known.add(label);
          }
        }
        query = query.not("relation_tag", "is", null);
        if (known.size > 0) {
          const quotedList = Array.from(known)
            .map((t) => `"${t.replace(/"/g, '\\"')}"`)
            .join(",");
          query = query.not("relation_tag", "in", `(${quotedList})`);
        }
      } else {
        query = query.eq("relation_tag", rawTag);
      }
    }

    if (rawQuery) {
      const safeQ = rawQuery
        .replace(/[,()]/g, " ")
        .replace(/[\\%_]/g, (m) => `\\${m}`)
        .trim();
      if (safeQ) {
        query = query.or(
          `guest_name.ilike.%${safeQ}%,message.ilike.%${safeQ}%,relation_tag.ilike.%${safeQ}%`
        );
      }
    }

    const { data, error, count } = await query
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) return null;

    return {
      entries: (data ?? []).map((row) => toPublicGuestbookEntry(row)),
      count: typeof count === "number" ? count : undefined,
    };
  } catch {
    return null;
  }
}
