import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { resolveEntryAuthorAvatarSeed } from "@/lib/avatarSeed";
import {
  MAX_RELATION_TAG_LENGTH,
  RELATION_TAGS,
  type GuestbookEntry,
} from "@/types/database";

export const ENTRY_SELECT_COLUMNS =
  "id, guest_name, relation_tag, message, thumb_image_url, original_image_url, thumb_storage_key, original_storage_key, media_items, likes_count, is_visible, client_fingerprint, created_at";

export function toPublicGuestbookEntry(
  row: Record<string, unknown>
): GuestbookEntry {
  const { client_fingerprint, id, ...rest } = row;
  return {
    ...(rest as Omit<GuestbookEntry, "id" | "author_avatar_seed">),
    id: String(id),
    author_avatar_seed: resolveEntryAuthorAvatarSeed(
      String(id),
      typeof client_fingerprint === "string" ? client_fingerprint : null
    ),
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
}): Promise<{ entries: GuestbookEntry[]; count?: number } | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const offset = Math.max(0, params?.offset ?? 0);
  const limit = Math.min(24, Math.max(1, params?.limit ?? 12));
  const rawQuery = (params?.q || "").trim().slice(0, 80);
  const rawTag = (params?.tag || "").trim().slice(0, MAX_RELATION_TAG_LENGTH);
  const isFiltered = Boolean(rawQuery) || (Boolean(rawTag) && rawTag !== "ALL");

  try {
    let query = supabase
      .from("guestbook_entries")
      .select(ENTRY_SELECT_COLUMNS, {
        count: offset === 0 || isFiltered ? "exact" : undefined,
      })
      .eq("is_visible", true);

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
