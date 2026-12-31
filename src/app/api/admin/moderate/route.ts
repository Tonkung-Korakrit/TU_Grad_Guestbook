import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { deleteR2Object } from "@/lib/r2";
import { isAdminRequestAuthorized } from "@/lib/adminAuth";
import { resolveEntryAuthorAvatarSeed } from "@/lib/avatarSeed";
import {
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_RELATION_TAG_LENGTH,
  type GuestbookMediaItem,
} from "@/types/database";

export async function GET(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const offset = Math.max(0, Number(searchParams.get("offset") || "0") || 0);
    const limit = Math.min(
      500,
      Math.max(1, Number(searchParams.get("limit") || "200") || 200)
    );

    const supabase = getSupabaseAdmin();
    const { data, error, count } = await supabase
      .from("guestbook_entries")
      .select("*", { count: offset === 0 ? "exact" : undefined })
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rows = (data ?? []).map((row) => ({
      ...row,
      is_graduate_post: row.client_fingerprint === "admin",
      author_avatar_seed: resolveEntryAuthorAvatarSeed(
        String(row.id),
        typeof row.client_fingerprint === "string"
          ? row.client_fingerprint
          : null
      ),
    }));
    return NextResponse.json({
      entries: rows,
      count: typeof count === "number" ? count : undefined,
      hasMore:
        typeof count === "number"
          ? offset + rows.length < count
          : rows.length === limit,
    });
  } catch (err) {
    console.error("[admin GET] error:", err);
    return NextResponse.json(
      { error: "Server configuration error." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      guest_name?: string;
      relation_tag?: string | null;
      message?: string | null;
      thumb_image_url?: string;
      original_image_url?: string | null;
      thumb_storage_key?: string;
      original_storage_key?: string | null;
      media_items?: GuestbookMediaItem[];
      is_visible?: boolean;
    };

    const guestName = body.guest_name?.trim() || "";
    if (!guestName || guestName.length > MAX_GUEST_NAME_LENGTH) {
      return NextResponse.json(
        { error: `guest_name is required (1-${MAX_GUEST_NAME_LENGTH} chars).` },
        { status: 400 }
      );
    }

    const message =
      body.message !== undefined && body.message !== null
        ? body.message.trim() || null
        : null;
    if (message && message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `message max length is ${MAX_MESSAGE_LENGTH} chars.` },
        { status: 400 }
      );
    }

    const relationTag = body.relation_tag?.trim() || null;
    if (relationTag && relationTag.length > MAX_RELATION_TAG_LENGTH) {
      return NextResponse.json(
        { error: `relation_tag max length is ${MAX_RELATION_TAG_LENGTH} chars.` },
        { status: 400 }
      );
    }

    const mediaItems = Array.isArray(body.media_items)
      ? body.media_items.slice(0, 5)
      : [];
    const primaryMedia = mediaItems[0];
    const thumbUrl =
      primaryMedia?.thumb_image_url?.trim() ||
      body.thumb_image_url?.trim() ||
      "/images/fallback-photo.jpg";
    const thumbKey =
      primaryMedia?.thumb_storage_key?.trim() ||
      body.thumb_storage_key?.trim() ||
      "local-fallback";
    const originalUrl =
      primaryMedia?.original_image_url?.trim() ||
      body.original_image_url?.trim() ||
      null;
    const originalKey =
      primaryMedia?.original_storage_key?.trim() ||
      body.original_storage_key?.trim() ||
      null;

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_entries")
      .insert({
        guest_name: guestName,
        relation_tag: relationTag,
        message,
        thumb_image_url: thumbUrl,
        original_image_url: originalUrl,
        thumb_storage_key: thumbKey,
        original_storage_key: originalKey,
        media_items: mediaItems,
        is_visible: typeof body.is_visible === "boolean" ? body.is_visible : true,
        client_fingerprint: "admin",
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        entry: {
          ...data,
          is_graduate_post: true,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[admin POST] error:", err);
    return NextResponse.json(
      { error: "Failed to create entry." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      id?: string;
      is_visible?: boolean;
      is_graduate_post?: boolean;
      guest_name?: string;
      relation_tag?: string | null;
      message?: string | null;
    };

    if (!body.id) {
      return NextResponse.json({ error: "Missing entry id." }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};

    if (typeof body.is_visible === "boolean") {
      updates.is_visible = body.is_visible;
    }

    if (typeof body.is_graduate_post === "boolean") {
      updates.client_fingerprint = body.is_graduate_post ? "admin" : null;
    }

    if (body.guest_name !== undefined) {
      const trimmed = body.guest_name.trim();
      if (!trimmed || trimmed.length > MAX_GUEST_NAME_LENGTH) {
        return NextResponse.json(
          { error: `guest_name must be 1-${MAX_GUEST_NAME_LENGTH} chars.` },
          { status: 400 }
        );
      }
      updates.guest_name = trimmed;
    }

    if (body.relation_tag !== undefined) {
      const tag = body.relation_tag?.trim() || null;
      if (tag && tag.length > MAX_RELATION_TAG_LENGTH) {
        return NextResponse.json(
          { error: `relation_tag max length is ${MAX_RELATION_TAG_LENGTH} chars.` },
          { status: 400 }
        );
      }
      updates.relation_tag = tag;
    }

    if (body.message !== undefined) {
      const msg = body.message?.trim() || null;
      if (msg && msg.length > MAX_MESSAGE_LENGTH) {
        return NextResponse.json(
          { error: `message max length is ${MAX_MESSAGE_LENGTH} chars.` },
          { status: 400 }
        );
      }
      updates.message = msg;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No valid fields provided to update." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_entries")
      .update(updates)
      .eq("id", body.id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      entry: {
        ...data,
        is_graduate_post: data.client_fingerprint === "admin",
      },
    });
  } catch (err) {
    console.error("[admin PATCH] error:", err);
    return NextResponse.json(
      { error: "Failed to update entry." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = (await req.json()) as { id?: string };
    if (!id) {
      return NextResponse.json({ error: "Missing entry id." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: entry, error: fetchError } = await supabase
      .from("guestbook_entries")
      .select("thumb_storage_key, original_storage_key, media_items")
      .eq("id", id)
      .single();

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: 404 });
    }

    const { error: deleteError } = await supabase
      .from("guestbook_entries")
      .delete()
      .eq("id", id);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    const keysToDelete = new Set<string>();
    const addKey = (key?: string | null) => {
      if (key && key !== "local-fallback") keysToDelete.add(key);
    };

    addKey(entry?.thumb_storage_key);
    addKey(entry?.original_storage_key);
    if (Array.isArray(entry?.media_items)) {
      for (const item of entry.media_items as {
        thumb_storage_key?: string | null;
        original_storage_key?: string | null;
      }[]) {
        addKey(item.thumb_storage_key);
        addKey(item.original_storage_key);
      }
    }

    await Promise.allSettled(
      Array.from(keysToDelete).map((key) => deleteR2Object(key))
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[admin DELETE] error:", err);
    return NextResponse.json(
      { error: "Failed to delete entry." },
      { status: 500 }
    );
  }
}
