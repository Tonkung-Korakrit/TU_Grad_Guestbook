import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";
import {
  getR2BucketName,
  getR2Client,
  getR2PublicUrl,
  isR2Configured,
} from "@/lib/r2";
import { validateGuestbookContent } from "@/lib/profanityFilter";

const ALLOWED_MIME_TYPES: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "image/heif": "heif",
};

const MAX_THUMB_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
const MAX_ORIGINAL_BYTES = 12 * 1024 * 1024; // 12 MB

export async function POST(req: NextRequest) {
  try {
    if (!isR2Configured()) {
      return NextResponse.json(
        { error: "Cloudflare R2 is not configured on the server." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const {
      stage,
      contentType,
      fileSize,
      entryId,
      guestName,
      relationTag,
      message,
    } = body as {
      stage?: "thumb" | "original";
      contentType?: string;
      fileSize?: number;
      entryId?: string;
      guestName?: string;
      relationTag?: string | null;
      message?: string | null;
    };

    if (stage === "thumb" && guestName !== undefined) {
      const profanityError = validateGuestbookContent({
        guestName,
        relationTag,
        message,
      });
      if (profanityError) {
        return NextResponse.json({ error: profanityError }, { status: 400 });
      }
    }

    if (stage !== "thumb" && stage !== "original") {
      return NextResponse.json(
        { error: "Invalid upload stage. Must be 'thumb' or 'original'." },
        { status: 400 }
      );
    }

    if (!contentType || !ALLOWED_MIME_TYPES[contentType.toLowerCase()]) {
      return NextResponse.json(
        { error: "Unsupported image MIME type." },
        { status: 400 }
      );
    }

    const maxBytes = stage === "thumb" ? MAX_THUMB_BYTES : MAX_ORIGINAL_BYTES;
    if (typeof fileSize !== "number" || fileSize <= 0 || fileSize > maxBytes) {
      return NextResponse.json(
        {
          error: `File size out of bounds for ${stage} (max ${Math.round(
            maxBytes / (1024 * 1024)
          )} MB).`,
        },
        { status: 400 }
      );
    }

    const ext = ALLOWED_MIME_TYPES[contentType.toLowerCase()];
    const idPart = entryId && /^[a-zA-Z0-9_-]{8,64}$/.test(entryId)
      ? entryId
      : randomUUID();
    const folder = stage === "thumb" ? "thumbs" : "originals";
    const storageKey = `${folder}/${idPart}-${Date.now()}.${ext}`;

    const command = new PutObjectCommand({
      Bucket: getR2BucketName(),
      Key: storageKey,
      ContentType: contentType,
      ContentLength: fileSize,
      CacheControl: "public, max-age=31536000, immutable",
    });

    const presignedUrl = await getSignedUrl(getR2Client(), command, {
      expiresIn: 300,
    });

    return NextResponse.json({
      presignedUrl,
      storageKey,
      publicUrl: getR2PublicUrl(storageKey),
    });
  } catch (err) {
    console.error("[presign] error:", err);
    return NextResponse.json(
      { error: "Failed to generate presigned URL." },
      { status: 500 }
    );
  }
}
