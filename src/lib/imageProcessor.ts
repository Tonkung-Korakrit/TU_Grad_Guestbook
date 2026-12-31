import imageCompression from "browser-image-compression";
import {
  computeFramedCanvasLayout,
  drawPhotoWithFrame,
  type PhotoFrameId,
} from "./photoFrame";

export interface DualProcessedImages {
  thumbnail: File;
  original: File;
  rawSize: number;
  thumbSize: number;
  originalSize: number;
}

export interface ProcessDualImageOptions {
  frame?: PhotoFrameId;
  flipped?: boolean;
  graduateName?: string;
}

const MAX_CANVAS_PIXELS = 8_000_000; // Stay safely under mobile Safari/Android canvas memory limits

type DrawableImageSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

async function loadDrawableImage(file: File): Promise<DrawableImageSource> {
  try {
    return await new Promise<DrawableImageSource>((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = async () => {
        try {
          if (typeof img.decode === "function") {
            await img.decode().catch(() => {});
          }
        } finally {
          resolve({
            source: img,
            width: img.naturalWidth || img.width,
            height: img.naturalHeight || img.height,
            cleanup: () => URL.revokeObjectURL(objectUrl),
          });
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Failed to decode image via <img>"));
      };
      img.src = objectUrl;
    });
  } catch (imgErr) {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      } catch {
        // throw original error below
      }
    }
    throw imgErr;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.size > 0) resolve(blob);
        else reject(new Error("Canvas toBlob failed"));
      },
      mimeType,
      quality
    );
  });
}

function computeTargetDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDimension: number
): { width: number; height: number } {
  let width = naturalWidth;
  let height = naturalHeight;

  const longest = Math.max(width, height);
  if (longest > maxDimension) {
    const ratio = maxDimension / longest;
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const pixels = width * height;
  if (pixels > MAX_CANVAS_PIXELS) {
    const ratio = Math.sqrt(MAX_CANVAS_PIXELS / pixels);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
  };
}

async function renderResizedFile(
  drawable: DrawableImageSource,
  baseName: string,
  maxDimension: number,
  preferredMime: "image/webp" | "image/jpeg" | "image/png",
  quality: number,
  options?: ProcessDualImageOptions
): Promise<File> {
  const frame: PhotoFrameId = options?.frame || "none";
  const { width, height } = computeTargetDimensions(
    drawable.width,
    drawable.height,
    maxDimension
  );
  const layout = computeFramedCanvasLayout(width, height, frame);

  const canvas = document.createElement("canvas");
  canvas.width = layout.canvasW;
  canvas.height = layout.canvasH;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable");
  }

  try {
    // Drawing an HTMLImageElement via browser-native orientation bakes upright pixels
    drawPhotoWithFrame(ctx, drawable.source, layout, frame, {
      flipped: options?.flipped,
      graduateName: options?.graduateName,
    });

    let blob: Blob;
    try {
      blob = await canvasToBlob(canvas, preferredMime, quality);
    } catch {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
    }

    // iOS Safari falls back to image/png when asked for image/webp; re-encode as JPEG to keep size small
    if (preferredMime === "image/webp" && blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
    }

    const finalType = blob.type || preferredMime;
    const ext =
      finalType === "image/webp"
        ? "webp"
        : finalType === "image/png"
        ? "png"
        : "jpg";
    const cleanName = baseName.replace(/\.[^.]+$/, "");

    return new File([blob], `${cleanName}.${ext}`, {
      type: finalType,
      lastModified: Date.now(),
    });
  } finally {
    // Release backing store immediately so iOS Safari doesn't hit canvas memory limits
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Generates two upright client-side image versions:
 * - Version A (Thumbnail): max 1000px, WebP (JPEG fallback on iOS), ~200-350 KB
 * - Version B (High-Res Original): max 4000px, JPEG, <= 2.5 MB for archival/HD download
 *
 * Pre-renders via HTMLImageElement so browser EXIF auto-orientation is baked into
 * upright pixels once and never double-rotated across iOS/Android/WebWorkers.
 */
export async function processDualImage(
  file: File,
  options?: ProcessDualImageOptions
): Promise<DualProcessedImages> {
  const frame: PhotoFrameId = options?.frame || "none";
  const hasTransforms = frame !== "none" || Boolean(options?.flipped);
  const isHeic =
    /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
  const isStandardWebImage = /^image\/(jpeg|jpg|png|webp)$/i.test(file.type);

  let drawable: DrawableImageSource;
  try {
    drawable = await loadDrawableImage(file);
  } catch (decodeErr) {
    if (isHeic) {
      throw new Error(
        "ไฟล์ .HEIC ไม่รองรับบนเบราว์เซอร์นี้ กรุณาเลือกภาพ JPEG/PNG หรือถ่ายใหม่ด้วยกล้องเว็บ"
      );
    }
    if (isStandardWebImage && !hasTransforms && file.size > 0 && file.size <= 1.2 * 1024 * 1024) {
      return {
        thumbnail: file,
        original: file,
        rawSize: file.size,
        thumbSize: file.size,
        originalSize: file.size,
      };
    }
    throw decodeErr;
  }

  try {
    let thumbnail: File;
    try {
      thumbnail = await renderResizedFile(
        drawable,
        `thumb-${file.name}`,
        1000,
        "image/webp",
        0.8,
        options
      );
    } catch {
      thumbnail = await renderResizedFile(
        drawable,
        `thumb-${file.name}`,
        800,
        "image/jpeg",
        0.72,
        options
      );
    }

    if (thumbnail.size > 400 * 1024) {
      try {
        thumbnail = await imageCompression(thumbnail, {
          maxSizeMB: 0.35,
          maxWidthOrHeight: 1200,
          exifOrientation: 1,
          useWebWorker: false,
          fileType: thumbnail.type,
        });
      } catch {
        thumbnail = await renderResizedFile(
          drawable,
          `thumb-${file.name}`,
          800,
          "image/jpeg",
          0.68,
          options
        );
      }
    }

    const hdMime = file.type === "image/png" ? "image/png" : "image/jpeg";
    const hdMaxDim = frame !== "none" && frame !== "stamp" ? 3400 : 4000;
    let original: File;
    try {
      original = await renderResizedFile(
        drawable,
        `hd-${file.name}`,
        hdMaxDim,
        hdMime,
        0.92,
        options
      );
    } catch {
      try {
        original = await renderResizedFile(
          drawable,
          `hd-${file.name}`,
          2048,
          "image/jpeg",
          0.85,
          options
        );
      } catch {
        original =
          !hasTransforms && isStandardWebImage && file.size <= 10 * 1024 * 1024
            ? file
            : thumbnail;
      }
    }

    if (original.size > 2.5 * 1024 * 1024) {
      try {
        original = await imageCompression(original, {
          maxSizeMB: 2.5,
          maxWidthOrHeight: 4000,
          exifOrientation: 1,
          useWebWorker: false,
          fileType: hdMime,
        });
      } catch {
        try {
          original = await renderResizedFile(
            drawable,
            `hd-${file.name}`,
            2400,
            "image/jpeg",
            0.8,
            options
          );
        } catch {
          original = thumbnail;
        }
      }
    }

    return {
      thumbnail,
      original,
      rawSize: file.size,
      thumbSize: thumbnail.size,
      originalSize: original.size,
    };
  } finally {
    drawable.cleanup();
  }
}

async function flipBlobHorizontally(blob: Blob, name: string): Promise<File> {
  const file =
    blob instanceof File
      ? blob
      : new File([blob], name, { type: blob.type || "image/jpeg" });
  const drawable = await loadDrawableImage(file);
  const canvas = document.createElement("canvas");
  try {
    canvas.width = drawable.width;
    canvas.height = drawable.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");

    ctx.translate(drawable.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(drawable.source, 0, 0, drawable.width, drawable.height);

    const mime = blob.type || "image/jpeg";
    const quality = mime === "image/webp" ? 0.85 : 0.92;
    const flippedBlob = await canvasToBlob(canvas, mime, quality);
    return new File([flippedBlob], name, {
      type: flippedBlob.type || mime,
      lastModified: Date.now(),
    });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    drawable.cleanup();
  }
}

export async function flipDualImagesHorizontally(
  dual: DualProcessedImages
): Promise<DualProcessedImages> {
  const [thumbnail, original] = await Promise.all([
    flipBlobHorizontally(dual.thumbnail, dual.thumbnail.name),
    flipBlobHorizontally(dual.original, dual.original.name),
  ]);
  return {
    thumbnail,
    original,
    rawSize: dual.rawSize,
    thumbSize: thumbnail.size,
    originalSize: original.size,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function resolveFilenameWithMime(filename: string, mimeType: string): string {
  if (!mimeType.startsWith("image/")) return filename;
  const ext =
    mimeType === "image/webp"
      ? "webp"
      : mimeType === "image/png"
      ? "png"
      : mimeType === "image/heic"
      ? "heic"
      : mimeType === "image/heif"
      ? "heif"
      : "jpg";
  if (/\.[a-z0-9]+$/i.test(filename)) {
    return filename.replace(/\.[a-z0-9]+$/i, `.${ext}`);
  }
  return `${filename}.${ext}`;
}

async function saveBlobOnBrowser(blob: Blob, filename: string): Promise<void> {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

/**
 * Triggers a local file download from a Blob, File, or remote URL.
 * On iOS, prefers the native Share Sheet (`navigator.share` with File) so users
 * can tap "Save Image" directly into the iOS Photos gallery instead of Files.
 */
export async function triggerDownload(
  source: Blob | string,
  filename: string
): Promise<void> {
  const ios = isIOSDevice();

  if (typeof source !== "string") {
    const resolvedName = resolveFilenameWithMime(filename, source.type || "");
    const isImage =
      source.type.startsWith("image/") ||
      /\.(jpe?g|png|webp|heic|heif)$/i.test(resolvedName);

    if (ios && isImage && typeof navigator !== "undefined" && "share" in navigator) {
      const file = new File([source], resolvedName, {
        type: source.type || "image/jpeg",
      });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: resolvedName });
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") {
            return;
          }
          // Fall through to browser download if share sheet fails or gesture expired
        }
      }
    }

    await saveBlobOnBrowser(source, resolvedName);
    return;
  }

  // Local public image (e.g. /images/fallback-photo.jpg) or remote R2 URL via /api/download
  const fetchUrl = source.startsWith("/")
    ? source
    : `/api/download?url=${encodeURIComponent(
        source
      )}&name=${encodeURIComponent(filename)}`;

  try {
    const response = await fetch(fetchUrl);
    if (!response.ok) throw new Error("Download fetch failed");
    const blob = await response.blob();
    await triggerDownload(blob, filename);
  } catch {
    if (ios && !source.startsWith("/")) {
      window.location.assign(fetchUrl);
      return;
    }
    const link = document.createElement("a");
    link.href = fetchUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}
