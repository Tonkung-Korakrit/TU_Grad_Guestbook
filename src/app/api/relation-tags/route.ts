import { NextResponse } from "next/server";
import { getActiveRelationTagsList } from "@/lib/guestbookQueries";

export async function GET() {
  const tags = await getActiveRelationTagsList();
  return NextResponse.json(
    { tags },
    {
      headers: {
        "Cache-Control": "public, s-maxage=10, stale-while-revalidate=60",
      },
    }
  );
}
