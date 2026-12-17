import imageCompression from "browser-image-compression";

export interface DualProcessedImages {
  thumbnail: File;
  original: File;
  rawSize: number;
  thumbSize: number;
  originalSize: number;
}

const MAX_CANVAS_PIXELS = 12_000_000; // Stay safely under iOS Safari's 16.7M pixel canvas limit

function loadImageElement(file: File): Promise<{
  img: HTMLImageElement;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        if (typeof img.decode === "function") {
          await img.decode().catch(() => {});
        }
      } finally {
        resolve({
          img,
          cleanup: () => URL.revokeObjectURL(objectUrl),
        });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to decode image"));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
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
  img: HTMLImageElement,
  baseName: string,
  maxDimension: number,
  preferredMime: "image/webp" | "image/jpeg" | "image/png",
  quality: number
): Promise<File> {
  const { width, height } = computeTargetDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    maxDimension
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable");
  }

  // Drawing an HTMLImageElement via browser-native orientation bakes upright pixels
  ctx.drawImage(img, 0, 0, width, height);

  let blob = await canvasToBlob(canvas, preferredMime, quality);

  // iOS Safari falls back to image/png when asked for image/webp; re-encode as JPEG to keep size small
  if (preferredMime === "image/webp" && blob.type !== "image/webp") {
    blob = await canvasToBlob(canvas, "image/jpeg", quality);
  }

  const finalType = blob.type || preferredMime;
  const ext = finalType === "image/webp" ? "webp" : finalType === "image/png" ? "png" : "jpg";
  const cleanName = baseName.replace(/\.[^.]+$/, "");

  return new File([blob], `${cleanName}.${ext}`, {
    type: finalType,
    lastModified: Date.now(),
  });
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
  file: File
): Promise<DualProcessedImages> {
  const { img, cleanup } = await loadImageElement(file);

  try {
    let thumbnail = await renderResizedFile(
      img,
      `thumb-${file.name}`,
      1000,
      "image/webp",
      0.8
    );

    if (thumbnail.size > 400 * 1024) {
      thumbnail = await imageCompression(thumbnail, {
        maxSizeMB: 0.35,
        maxWidthOrHeight: 1000,
        exifOrientation: 1,
        useWebWorker: false,
        fileType: thumbnail.type,
      });
    }

    const hdMime = file.type === "image/png" ? "image/png" : "image/jpeg";
    let original = await renderResizedFile(
      img,
      `hd-${file.name}`,
      4000,
      hdMime,
      0.92
    );

    if (original.size > 2.5 * 1024 * 1024) {
      original = await imageCompression(original, {
        maxSizeMB: 2.5,
        maxWidthOrHeight: 4000,
        exifOrientation: 1,
        useWebWorker: false,
        fileType: hdMime,
      });
    }

    return {
      thumbnail,
      original,
      rawSize: file.size,
      thumbSize: thumbnail.size,
      originalSize: original.size,
    };
  } finally {
    cleanup();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Triggers a local file download from a Blob, File, or remote URL.
 */
export async function triggerDownload(
  source: Blob | string,
  filename: string
): Promise<void> {
  if (typeof source !== "string") {
    const objectUrl = URL.createObjectURL(source);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return;
  }

  // Local public image (e.g. /images/fallback-photo.jpg)
  if (source.startsWith("/")) {
    const link = document.createElement("a");
    link.href = source;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }

  // Proxy remote R2 URL through same-origin /api/download with Content-Disposition: attachment
  // so every browser (iOS, Android, PC) downloads immediately on first tap without CORS failure.
  const proxyUrl = `/api/download?url=${encodeURIComponent(
    source
  )}&name=${encodeURIComponent(filename)}`;

  try {
    const response = await fetch(proxyUrl);
    if (!response.ok) throw new Error("Proxy download failed");
    const blob = await response.blob();
    await triggerDownload(blob, filename);
  } catch {
    const link = document.createElement("a");
    link.href = proxyUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}
