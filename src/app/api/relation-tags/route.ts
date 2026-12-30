import { NextResponse } from "next/server";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { RELATION_TAGS } from "@/types/database";

function buildMergedTags(customLabels: string[]): string[] {
  const baseWithoutOther = RELATION_TAGS.filter((t) => t !== "Other");
  const seen = new Set<string>(baseWithoutOther);
  const merged: string[] = [...baseWithoutOther];

  for (const label of customLabels) {
    const trimmed = label.trim();
    if (trimmed && trimmed !== "Other" && !seen.has(trimmed)) {
      seen.add(trimmed);
      merged.push(trimmed);
    }
  }

  merged.push("Other");
  return merged;
}

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ tags: [...RELATION_TAGS] });
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ tags: [...RELATION_TAGS] });
  }

  try {
    const { data, error } = await supabase
      .from("guestbook_relation_tags")
      .select("label")
      .eq("is_active", true)
      .order("created_at", { ascending: true });

    if (error || !data) {
      return NextResponse.json({ tags: [...RELATION_TAGS] });
    }

    const customLabels = data.map((row) => String(row.label));
    return NextResponse.json(
      { tags: buildMergedTags(customLabels) },
      {
        headers: {
          "Cache-Control": "public, s-maxage=10, stale-while-revalidate=60",
        },
      }
    );
  } catch {
    return NextResponse.json({ tags: [...RELATION_TAGS] });
  }
}
