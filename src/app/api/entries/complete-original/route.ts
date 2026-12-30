import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getR2PublicUrl } from "@/lib/r2";
import { verifyUploadToken } from "@/lib/uploadToken";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { entryId, originalStorageKey, uploadToken } = body as {
      entryId?: string;
      originalStorageKey?: string;
      uploadToken?: string;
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

    const originalImageUrl = getR2PublicUrl(originalStorageKey);
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("guestbook_entries")
      .update({
        original_image_url: originalImageUrl,
        original_storage_key: originalStorageKey,
      })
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
    });
  } catch (err) {
    console.error("[complete-original] error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
