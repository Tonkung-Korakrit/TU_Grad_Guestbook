import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { isAdminRequestAuthorized } from "@/lib/adminAuth";
import { validateGuestbookContent } from "@/lib/profanityFilter";
import {
  hashAvatarSeed,
  resolveEntryAuthorAvatarSeed,
} from "@/lib/avatarSeed";
import {
  MAX_GUEST_NAME_LENGTH,
  MAX_REPLY_LENGTH,
  type GuestbookReplyItem,
  type ReplySenderRole,
} from "@/types/database";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RECENT_REPLIES = new Map<string, number>();
const REPLY_RATE_LIMIT_MS = 5_000;

function checkReplyRateLimit(key: string): boolean {
  const now = Date.now();
  if (RECENT_REPLIES.size > 500) {
    for (const [k, ts] of RECENT_REPLIES.entries()) {
      if (now - ts > REPLY_RATE_LIMIT_MS) RECENT_REPLIES.delete(k);
    }
  }
  const last = RECENT_REPLIES.get(key);
  if (last && now - last < REPLY_RATE_LIMIT_MS) return false;
  RECENT_REPLIES.set(key, now);
  return true;
}

interface RawReplyRow {
  id: string;
  entry_id: string;
  sender_role: ReplySenderRole;
  sender_name: string;
  message: string;
  client_fingerprint: string | null;
  created_at: string;
}

function toSafeReplyItem(
  row: RawReplyRow,
  entryId: string,
  entryAuthorFp: string | null,
  viewerFp: string | null,
  isAdmin: boolean
): GuestbookReplyItem {
  let avatarSeed: string;
  if (row.sender_role === "author") {
    avatarSeed = resolveEntryAuthorAvatarSeed(
      entryId,
      row.client_fingerprint || entryAuthorFp
    );
  } else if (row.sender_role === "graduate") {
    avatarSeed = "graduate-host";
  } else {
    avatarSeed = hashAvatarSeed(row.client_fingerprint || row.id);
  }

  const isMine =
    (isAdmin && row.sender_role === "graduate") ||
    Boolean(
      viewerFp &&
        row.client_fingerprint &&
        row.client_fingerprint !== "admin" &&
        row.client_fingerprint === viewerFp
    );

  return {
    id: row.id,
    entry_id: row.entry_id,
    sender_role: row.sender_role,
    sender_name: row.sender_name,
    message: row.message,
    avatar_seed: avatarSeed,
    is_mine: isMine,
    created_at: row.created_at,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!id || !UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid entry id." }, { status: 400 });
  }

  const isAdmin = isAdminRequestAuthorized(req);
  const viewerFp =
    req.headers.get("x-client-fingerprint")?.trim().slice(0, 100) ||
    new URL(req.url).searchParams.get("fp")?.trim().slice(0, 100) ||
    null;

  try {
    const supabase = getSupabaseAdmin();
    const { data: entry, error: entryError } = await supabase
      .from("guestbook_entries")
      .select("id, guest_name, client_fingerprint, is_visible")
      .eq("id", id)
      .single();

    if (entryError || !entry || (!entry.is_visible && !isAdmin)) {
      return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    }

    const { data: replies, error: repliesError } = await supabase
      .from("guestbook_replies")
      .select(
        "id, entry_id, sender_role, sender_name, message, client_fingerprint, created_at"
      )
      .eq("entry_id", id)
      .order("created_at", { ascending: true })
      .limit(100);

    if (repliesError) {
      return NextResponse.json(
        { error: repliesError.message },
        { status: 500 }
      );
    }

    const viewerRole: ReplySenderRole = isAdmin
      ? "graduate"
      : viewerFp &&
        entry.client_fingerprint &&
        entry.client_fingerprint !== "admin" &&
        viewerFp === entry.client_fingerprint
      ? "author"
      : "guest";

    const items = ((replies || []) as RawReplyRow[]).map((r) =>
      toSafeReplyItem(
        r,
        id,
        entry.client_fingerprint || null,
        viewerFp,
        isAdmin
      )
    );

    return NextResponse.json(
      {
        replies: items,
        viewerRole,
        isAdmin,
        authorName: entry.guest_name,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[replies GET] error:", err);
    return NextResponse.json(
      { error: "Failed to load replies." },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!id || !UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid entry id." }, { status: 400 });
  }

  try {
    const isAdmin = isAdminRequestAuthorized(req);
    const body = (await req.json()) as {
      sender_name?: string;
      message?: string;
      client_fingerprint?: string | null;
    };

    const fp =
      body.client_fingerprint?.trim().slice(0, 100) ||
      req.headers.get("x-client-fingerprint")?.trim().slice(0, 100) ||
      null;

    if (!isAdmin) {
      const clientIp =
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
      const rateKey = fp ? `fp:${fp}` : `ip:${clientIp}`;
      if (!checkReplyRateLimit(rateKey)) {
        return NextResponse.json(
          { error: "กรุณารอสักครู่ก่อนส่งข้อความถัดไป" },
          { status: 429 }
        );
      }
    }

    const supabase = getSupabaseAdmin();
    const { data: entry, error: entryError } = await supabase
      .from("guestbook_entries")
      .select("id, guest_name, client_fingerprint, is_visible")
      .eq("id", id)
      .single();

    if (entryError || !entry || (!entry.is_visible && !isAdmin)) {
      return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    }

    let senderRole: ReplySenderRole = "guest";
    let senderName = (body.sender_name || "").trim();

    if (isAdmin) {
      senderRole = "graduate";
      senderName = (process.env.NEXT_PUBLIC_GRADUATE_NAME || "บัณฑิต")
        .trim()
        .slice(0, MAX_GUEST_NAME_LENGTH);
    } else if (
      fp &&
      entry.client_fingerprint &&
      entry.client_fingerprint !== "admin" &&
      fp === entry.client_fingerprint
    ) {
      senderRole = "author";
      senderName = (senderName || entry.guest_name).slice(
        0,
        MAX_GUEST_NAME_LENGTH
      );
    }

    if (!senderName || senderName.length > MAX_GUEST_NAME_LENGTH) {
      return NextResponse.json(
        {
          error: `กรุณาใส่ชื่อของคุณ (1-${MAX_GUEST_NAME_LENGTH} ตัวอักษร)`,
        },
        { status: 400 }
      );
    }

    const message = (body.message || "").trim();
    if (!message || message.length > MAX_REPLY_LENGTH) {
      return NextResponse.json(
        {
          error: `กรุณาพิมพ์ข้อความ (1-${MAX_REPLY_LENGTH} ตัวอักษร)`,
        },
        { status: 400 }
      );
    }

    const profanityError = validateGuestbookContent({
      guestName: senderName,
      message,
    });
    if (profanityError) {
      return NextResponse.json({ error: profanityError }, { status: 400 });
    }

    const { data: inserted, error: insertError } = await supabase
      .from("guestbook_replies")
      .insert({
        entry_id: id,
        sender_role: senderRole,
        sender_name: senderName,
        message,
        client_fingerprint: isAdmin ? "admin" : fp,
      })
      .select(
        "id, entry_id, sender_role, sender_name, message, client_fingerprint, created_at"
      )
      .single();

    if (insertError || !inserted) {
      console.error("[replies POST] supabase error:", insertError);
      return NextResponse.json(
        { error: "ไม่สามารถบันทึกข้อความได้" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        reply: toSafeReplyItem(
          inserted as RawReplyRow,
          id,
          entry.client_fingerprint || null,
          fp,
          isAdmin
        ),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[replies POST] error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!id || !UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid entry id." }, { status: 400 });
  }

  try {
    const isAdmin = isAdminRequestAuthorized(req);
    const body = (await req.json().catch(() => ({}))) as {
      replyId?: string;
      client_fingerprint?: string | null;
    };

    const replyId = body.replyId;
    if (!replyId || !UUID_REGEX.test(replyId)) {
      return NextResponse.json({ error: "Invalid replyId." }, { status: 400 });
    }

    const fp =
      body.client_fingerprint?.trim().slice(0, 100) ||
      req.headers.get("x-client-fingerprint")?.trim().slice(0, 100) ||
      null;

    const supabase = getSupabaseAdmin();
    const { data: target, error: fetchError } = await supabase
      .from("guestbook_replies")
      .select("id, entry_id, client_fingerprint")
      .eq("id", replyId)
      .eq("entry_id", id)
      .single();

    if (fetchError || !target) {
      return NextResponse.json({ error: "Reply not found." }, { status: 404 });
    }

    const isOwner = Boolean(
      fp &&
        target.client_fingerprint &&
        target.client_fingerprint !== "admin" &&
        target.client_fingerprint === fp
    );

    if (!isAdmin && !isOwner) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    const { error: deleteError } = await supabase
      .from("guestbook_replies")
      .delete()
      .eq("id", replyId);

    if (deleteError) {
      return NextResponse.json(
        { error: deleteError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[replies DELETE] error:", err);
    return NextResponse.json(
      { error: "Failed to delete reply." },
      { status: 500 }
    );
  }
}
