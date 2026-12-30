import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { isAdminRequestAuthorized } from "@/lib/adminAuth";
import { validateGuestbookContent } from "@/lib/profanityFilter";
import {
  MAX_RELATION_TAG_LENGTH,
  RELATION_TAGS,
} from "@/types/database";

export async function GET(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_relation_tags")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({
        fixedTags: [...RELATION_TAGS],
        customTags: [],
        warning: error.message,
      });
    }

    return NextResponse.json({
      fixedTags: [...RELATION_TAGS],
      customTags: data ?? [],
    });
  } catch (err) {
    console.error("[admin relation-tags GET] error:", err);
    return NextResponse.json(
      { error: "Failed to load relation tags." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { label?: string };
    const label = (body.label || "").trim();

    if (!label || label.length > MAX_RELATION_TAG_LENGTH) {
      return NextResponse.json(
        {
          error: `กรุณากรอกความสัมพันธ์ (1-${MAX_RELATION_TAG_LENGTH} ตัวอักษร)`,
        },
        { status: 400 }
      );
    }

    if ((RELATION_TAGS as readonly string[]).includes(label)) {
      return NextResponse.json(
        { error: "คำนี้เป็นค่าพื้นฐานที่มีอยู่บนเว็บแล้ว" },
        { status: 400 }
      );
    }

    const profanityErr = validateGuestbookContent({
      guestName: "admin",
      relationTag: label,
    });
    if (profanityErr) {
      return NextResponse.json({ error: profanityErr }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_relation_tags")
      .insert({ label, is_active: true })
      .select()
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "มีคำความสัมพันธ์นี้อยู่แล้ว" },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ tag: data }, { status: 201 });
  } catch (err) {
    console.error("[admin relation-tags POST] error:", err);
    return NextResponse.json(
      { error: "Failed to create relation tag." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { id?: string; is_active?: boolean };
    if (!body.id || typeof body.is_active !== "boolean") {
      return NextResponse.json(
        { error: "Missing id or is_active." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_relation_tags")
      .update({ is_active: body.is_active })
      .eq("id", body.id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ tag: data });
  } catch (err) {
    console.error("[admin relation-tags PATCH] error:", err);
    return NextResponse.json(
      { error: "Failed to update relation tag." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { id?: string };
    if (!body.id) {
      return NextResponse.json({ error: "Missing id." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("guestbook_relation_tags")
      .delete()
      .eq("id", body.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[admin relation-tags DELETE] error:", err);
    return NextResponse.json(
      { error: "Failed to delete relation tag." },
      { status: 500 }
    );
  }
}
