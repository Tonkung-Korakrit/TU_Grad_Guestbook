import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { isAdminRequestAuthorized } from "@/lib/adminAuth";
import type { EventAnnouncement } from "@/types/database";

const SETTING_KEY = "event_announcement";

export async function GET(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_settings")
      .select("value, updated_at")
      .eq("key", SETTING_KEY)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: error.message, missingTable: /guestbook_settings/i.test(error.message) },
        { status: 500 }
      );
    }

    if (!data || !data.value || typeof data.value !== "object") {
      return NextResponse.json({ announcement: null });
    }

    const raw = data.value as Record<string, unknown>;
    const announcement: EventAnnouncement = {
      is_active: Boolean(raw.is_active),
      title: typeof raw.title === "string" ? raw.title : "",
      message: typeof raw.message === "string" ? raw.message : "",
      location: typeof raw.location === "string" ? raw.location : null,
      time_label: typeof raw.time_label === "string" ? raw.time_label : null,
      updated_at:
        typeof data.updated_at === "string" ? data.updated_at : undefined,
    };

    return NextResponse.json({ announcement });
  } catch (err) {
    console.error("[admin announcement GET] error:", err);
    return NextResponse.json(
      { error: "Failed to fetch announcement." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  if (!isAdminRequestAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as Partial<EventAnnouncement>;
    const title = (body.title || "").trim().slice(0, 80);
    const message = (body.message || "").trim().slice(0, 300);
    const location = body.location?.trim().slice(0, 80) || null;
    const timeLabel = body.time_label?.trim().slice(0, 60) || null;
    const isActive = Boolean(body.is_active);

    if (isActive && !title && !message) {
      return NextResponse.json(
        { error: "กรุณากรอกหัวข้อหรือข้อความประกาศก่อนเปิดใช้งาน" },
        { status: 400 }
      );
    }

    const value: EventAnnouncement = {
      is_active: isActive,
      title,
      message,
      location,
      time_label: timeLabel,
    };

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("guestbook_settings")
      .upsert(
        {
          key: SETTING_KEY,
          value,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      )
      .select("value, updated_at")
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message, missingTable: /guestbook_settings/i.test(error.message) },
        { status: 500 }
      );
    }

    return NextResponse.json({
      announcement: {
        ...value,
        updated_at:
          typeof data?.updated_at === "string" ? data.updated_at : undefined,
      },
    });
  } catch (err) {
    console.error("[admin announcement PUT] error:", err);
    return NextResponse.json(
      { error: "Failed to save announcement." },
      { status: 500 }
    );
  }
}
