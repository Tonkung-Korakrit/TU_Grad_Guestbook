import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { deleteR2Object } from "@/lib/r2";
import {
  MAX_GUEST_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
} from "@/types/database";

function isAuthorized(req: NextRequest): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const provided = req.headers.get("x-admin-password");
  return Boolean(provided && provided === expected);
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_entries")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ entries: data ?? [] });
  } catch (err) {
    console.error("[admin GET] error:", err);
    return NextResponse.json(
      { error: "Server configuration error." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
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

    const thumbUrl = body.thumb_image_url?.trim() || "/images/fallback-photo.jpg";
    const thumbKey = body.thumb_storage_key?.trim() || "local-fallback";

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_entries")
      .insert({
        guest_name: guestName,
        relation_tag: body.relation_tag?.trim() || null,
        message,
        thumb_image_url: thumbUrl,
        original_image_url: body.original_image_url?.trim() || null,
        thumb_storage_key: thumbKey,
        original_storage_key: body.original_storage_key?.trim() || null,
        is_visible: typeof body.is_visible === "boolean" ? body.is_visible : true,
        client_fingerprint: "admin",
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ entry: data }, { status: 201 });
  } catch (err) {
    console.error("[admin POST] error:", err);
    return NextResponse.json(
      { error: "Failed to create entry." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      id?: string;
      is_visible?: boolean;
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
      updates.relation_tag = body.relation_tag?.trim() || null;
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

    return NextResponse.json({ entry: data });
  } catch (err) {
    console.error("[admin PATCH] error:", err);
    return NextResponse.json(
      { error: "Failed to update entry." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!isAuthorized(req)) {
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
      .select("thumb_storage_key, original_storage_key")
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

    const isRemoteKey = (key?: string | null) =>
      Boolean(key && key !== "local-fallback");

    await Promise.allSettled([
      isRemoteKey(entry?.thumb_storage_key)
        ? deleteR2Object(entry.thumb_storage_key)
        : Promise.resolve(),
      isRemoteKey(entry?.original_storage_key)
        ? deleteR2Object(entry.original_storage_key)
        : Promise.resolve(),
    ]);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[admin DELETE] error:", err);
    return NextResponse.json(
      { error: "Failed to delete entry." },
      { status: 500 }
    );
  }
}
