import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getR2PublicUrl } from "@/lib/r2";
import { verifyUploadToken } from "@/lib/uploadToken";
import type { GuestbookMediaItem } from "@/types/database";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { entryId, originalStorageKey, uploadToken, imageIndex = 0 } = body as {
      entryId?: string;
      originalStorageKey?: string;
      uploadToken?: string;
      imageIndex?: number;
    };

    if (
      !entryId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        entryId
      )
    ) {
      return NextResponse.json({ error: "Invalid entryId." }, { status: 400 });
    }

    if (!verifyUploadToken(entryId, uploadToken)) {
      return NextResponse.json(
        { error: "Unauthorized upload token." },
        { status: 401 }
      );
    }

    if (
      !originalStorageKey ||
      !originalStorageKey.startsWith("originals/") ||
      originalStorageKey.includes("..")
    ) {
      return NextResponse.json(
        { error: "Invalid originalStorageKey." },
        { status: 400 }
      );
    }

    const idx =
      typeof imageIndex === "number" && Number.isInteger(imageIndex) && imageIndex >= 0
        ? imageIndex
        : 0;

    const originalImageUrl = getR2PublicUrl(originalStorageKey);
    const supabase = getSupabaseAdmin();

    const { data: existing, error: fetchError } = await supabase
      .from("guestbook_entries")
      .select("media_items")
      .eq("id", entryId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if (idx === 0) {
      updates.original_image_url = originalImageUrl;
      updates.original_storage_key = originalStorageKey;
    }

    if (
      Array.isArray(existing.media_items) &&
      idx < existing.media_items.length
    ) {
      const nextMedia = (existing.media_items as GuestbookMediaItem[]).map(
        (item, i) =>
          i === idx
            ? {
                ...item,
                original_image_url: originalImageUrl,
                original_storage_key: originalStorageKey,
              }
            : item
      );
      updates.media_items = nextMedia;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "Invalid imageIndex for entry." },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("guestbook_entries")
      .update(updates)
      .eq("id", entryId);

    if (error) {
      console.error("[complete-original] supabase error:", error);
      return NextResponse.json(
        { error: "Failed to update original image URL." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      originalImageUrl,
      imageIndex: idx,
    });
  } catch (err) {
    console.error("[complete-original] error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
