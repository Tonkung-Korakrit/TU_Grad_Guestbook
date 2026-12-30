import { NextRequest, NextResponse } from "next/server";
import {
  getSupabaseAdmin,
  getSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase";
import { getR2PublicUrl, isR2Configured } from "@/lib/r2";
import { validateGuestbookContent } from "@/lib/profanityFilter";
import { createUploadToken } from "@/lib/uploadToken";
import { resolveEntryAuthorAvatarSeed } from "@/lib/avatarSeed";
import {
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_RELATION_TAG_LENGTH,
} from "@/types/database";

const RECENT_POSTS = new Map<string, number>();
const RATE_LIMIT_WINDOW_MS = 8_000;
const ENTRY_SELECT_COLUMNS =
  "id, guest_name, relation_tag, message, thumb_image_url, original_image_url, thumb_storage_key, original_storage_key, media_items, likes_count, is_visible, client_fingerprint, created_at";

function toPublicEntry(row: Record<string, unknown>) {
  const { client_fingerprint, id, ...rest } = row;
  return {
    ...rest,
    id,
    author_avatar_seed: resolveEntryAuthorAvatarSeed(
      String(id),
      typeof client_fingerprint === "string" ? client_fingerprint : null
    ),
  };
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  // Prune expired entries occasionally
  if (RECENT_POSTS.size > 500) {
    for (const [k, ts] of RECENT_POSTS.entries()) {
      if (now - ts > RATE_LIMIT_WINDOW_MS) RECENT_POSTS.delete(k);
    }
  }
  const last = RECENT_POSTS.get(key);
  if (last && now - last < RATE_LIMIT_WINDOW_MS) {
    return false;
  }
  RECENT_POSTS.set(key, now);
  return true;
}

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase client unavailable." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const singleId = searchParams.get("id");

  if (singleId) {
    const { data, error } = await supabase
      .from("guestbook_entries")
      .select(ENTRY_SELECT_COLUMNS)
      .eq("id", singleId)
      .eq("is_visible", true)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json(
      { entry: toPublicEntry(data) },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
        },
      }
    );
  }

  const offset = Math.max(0, Number(searchParams.get("offset") || "0") || 0);
  const limit = Math.min(
    24,
    Math.max(1, Number(searchParams.get("limit") || "12") || 12)
  );

  const { data, error, count } = await supabase
    .from("guestbook_entries")
    .select(ENTRY_SELECT_COLUMNS, { count: offset === 0 ? "exact" : undefined })
    .eq("is_visible", true)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      entries: (data ?? []).map((row) => toPublicEntry(row)),
      count: typeof count === "number" ? count : undefined,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=5, stale-while-revalidate=30",
      },
    }
  );
}

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      guest_name?: string;
      relation_tag?: string | null;
      message?: string | null;
      thumb_storage_key?: string;
      thumb_storage_keys?: string[];
      client_fingerprint?: string | null;
    };

    const clientIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const fp = body.client_fingerprint?.trim().slice(0, 100) || null;
    const rateKey = fp ? `fp:${fp}` : `ip:${clientIp}`;
    if (!checkRateLimit(rateKey)) {
      return NextResponse.json(
        { error: "กรุณารอสักครู่ก่อนส่งคำอวยพรถัดไป" },
        { status: 429 }
      );
    }

    const guestName = (body.guest_name || "").trim();
    if (!guestName || guestName.length > MAX_GUEST_NAME_LENGTH) {
      return NextResponse.json(
        {
          error: `กรุณาใส่ชื่อหรือชื่อเล่น (1-${MAX_GUEST_NAME_LENGTH} ตัวอักษร)`,
        },
        { status: 400 }
      );
    }

    const relationTag = body.relation_tag?.trim() || null;
    if (relationTag && relationTag.length > MAX_RELATION_TAG_LENGTH) {
      return NextResponse.json(
        {
          error: `ความสัมพันธ์ต้องไม่เกิน ${MAX_RELATION_TAG_LENGTH} ตัวอักษร`,
        },
        { status: 400 }
      );
    }

    const message = body.message?.trim() || null;
    if (message && message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `คำอวยพรต้องไม่เกิน ${MAX_MESSAGE_LENGTH} ตัวอักษร` },
        { status: 400 }
      );
    }

    const profanityError = validateGuestbookContent({
      guestName,
      relationTag,
      message,
    });
    if (profanityError) {
      return NextResponse.json({ error: profanityError }, { status: 400 });
    }

    const rawKeys = (
      Array.isArray(body.thumb_storage_keys) &&
      body.thumb_storage_keys.length > 0
        ? body.thumb_storage_keys
        : body.thumb_storage_key
        ? [body.thumb_storage_key]
        : []
    ).slice(0, 5);

    const validKeys = rawKeys
      .map((k) => (typeof k === "string" ? k.trim() : ""))
      .filter((k) => k && k.startsWith("thumbs/") && !k.includes(".."));

    if (validKeys.length === 0 || validKeys.length !== rawKeys.length) {
      return NextResponse.json(
        { error: "Invalid thumb_storage_key(s)." },
        { status: 400 }
      );
    }

    if (!isR2Configured()) {
      return NextResponse.json(
        { error: "Cloudflare R2 is not configured on the server." },
        { status: 503 }
      );
    }

    const mediaItems = validKeys.map((key) => ({
      thumb_image_url: getR2PublicUrl(key),
      original_image_url: null,
      thumb_storage_key: key,
      original_storage_key: null,
    }));

    const cover = mediaItems[0];
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from("guestbook_entries")
      .insert({
        guest_name: guestName,
        relation_tag: relationTag,
        message,
        thumb_image_url: cover.thumb_image_url,
        thumb_storage_key: cover.thumb_storage_key,
        media_items: mediaItems,
        client_fingerprint: fp,
        is_visible: true,
      })
      .select(ENTRY_SELECT_COLUMNS)
      .single();

    if (error || !data) {
      console.error("[api/entries POST] supabase error:", error);
      return NextResponse.json(
        { error: "Failed to save guestbook entry." },
        { status: 500 }
      );
    }

    const uploadToken = createUploadToken(data.id);
    return NextResponse.json(
      { entry: toPublicEntry(data), uploadToken },
      { status: 201 }
    );
  } catch (err) {
    console.error("[api/entries POST] error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
