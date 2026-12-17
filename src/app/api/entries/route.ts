import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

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
      .select("*")
      .eq("id", singleId)
      .eq("is_visible", true)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json(
      { entry: data },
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
    .select("*", { count: offset === 0 ? "estimated" : undefined })
    .eq("is_visible", true)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      entries: data ?? [],
      count: typeof count === "number" ? count : undefined,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=5, stale-while-revalidate=30",
      },
    }
  );
}
