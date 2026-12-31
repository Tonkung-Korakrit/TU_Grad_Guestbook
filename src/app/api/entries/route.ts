import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { getR2PublicUrl, isR2Configured } from "@/lib/r2";
import { validateGuestbookContent } from "@/lib/profanityFilter";
import { createUploadToken } from "@/lib/uploadToken";
import {
  ENTRY_SELECT_COLUMNS,
  getSingleVisibleEntry,
  getVisibleEntriesByIds,
  getVisibleGuestbookPage,
  toPublicGuestbookEntry,
} from "@/lib/guestbookQueries";
import {
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_RELATION_TAG_LENGTH,
} from "@/types/database";

const RECENT_POSTS = new Map<string, number>();
const RATE_LIMIT_WINDOW_MS = 8_000;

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

  const { searchParams } = new URL(req.url);
  const singleId = searchParams.get("id");
  const idsParam = searchParams.get("ids");

  if (idsParam !== null) {
    const UUID_RE =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const parsedIds = idsParam
      .split(",")
      .map((s) => s.trim())
      .filter((s) => UUID_RE.test(s))
      .slice(0, 50);
    const list = await getVisibleEntriesByIds(parsedIds);
    if (!list) {
      return NextResponse.json(
        { error: "Failed to load entries." },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { entries: list, count: list.length },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (singleId) {
    const entry = await getSingleVisibleEntry(singleId);
    if (!entry) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json(
      { entry },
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
  const rawQuery = (searchParams.get("q") || "").trim().slice(0, 80);
  const rawTag = (searchParams.get("tag") || "")
    .trim()
    .slice(0, MAX_RELATION_TAG_LENGTH);
  const graduateOnly = searchParams.get("graduate") === "1";
  const isFiltered =
    graduateOnly ||
    Boolean(rawQuery) ||
    (Boolean(rawTag) && rawTag !== "ALL");

  const page = await getVisibleGuestbookPage({
    offset,
    limit,
    q: rawQuery,
    tag: rawTag,
    graduateOnly,
  });

  if (!page) {
    return NextResponse.json(
      { error: "Failed to load guestbook entries." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    page,
    {
      headers: {
        "Cache-Control": isFiltered
          ? "no-store"
          : "public, s-maxage=5, stale-while-revalidate=30",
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
      { entry: toPublicGuestbookEntry(data), uploadToken },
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
