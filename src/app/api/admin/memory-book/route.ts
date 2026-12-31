import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { isAdminRequestAuthorized } from "@/lib/adminAuth";

export interface MemoryBookReply {
  sender_role: string;
  sender_name: string;
  message: string;
  created_at: string;
}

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
      .from("guestbook_replies")
      .select("entry_id, sender_role, sender_name, message, created_at")
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const repliesByEntry: Record<string, MemoryBookReply[]> = {};
    for (const row of data ?? []) {
      const entryId = String(row.entry_id);
      if (!repliesByEntry[entryId]) {
        repliesByEntry[entryId] = [];
      }
      repliesByEntry[entryId].push({
        sender_role: String(row.sender_role || "guest"),
        sender_name: String(row.sender_name || ""),
        message: String(row.message || ""),
        created_at: String(row.created_at || ""),
      });
    }

    return NextResponse.json({ repliesByEntry });
  } catch (err) {
    console.error("[admin memory-book GET] error:", err);
    return NextResponse.json(
      { error: "Failed to load replies for memory book." },
      { status: 500 }
    );
  }
}
