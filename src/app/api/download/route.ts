import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const targetUrl = searchParams.get("url");
  const rawName = searchParams.get("name") || "congrats-photo.jpg";

  if (!targetUrl) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  const r2PublicBase = (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, "");
  const isAllowedR2 =
    Boolean(r2PublicBase) && targetUrl.startsWith(`${r2PublicBase}/`);

  if (!isAllowedR2) {
    return NextResponse.json(
      { error: "URL not allowed for proxy download" },
      { status: 403 }
    );
  }

  try {
    const upstream = await fetch(targetUrl);
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: "Failed to fetch image from storage" },
        { status: upstream.status || 502 }
      );
    }

    const contentType =
      upstream.headers.get("content-type") || "application/octet-stream";
    const asciiFallback = rawName.replace(/[^a-zA-Z0-9._-]/g, "_") || "photo.jpg";
    const encodedUtf8 = encodeURIComponent(rawName);

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.error("[api/download] error:", err);
    return NextResponse.json(
      { error: "Download proxy failed" },
      { status: 500 }
    );
  }
}
