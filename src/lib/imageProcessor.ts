import imageCompression from "browser-image-compression";

export interface DualProcessedImages {
  thumbnail: File;
  original: File;
  rawSize: number;
  thumbSize: number;
  originalSize: number;
}

/**
 * Generates two client-side image versions:
 * - Version A (Thumbnail): max 1000px, WebP, ~200-300 KB for fast gallery loading
 * - Version B (High-Res Original): max 4000px, JPEG, ~1.5-2.5 MB for archival/HD download
 */
export async function processDualImage(
  file: File
): Promise<DualProcessedImages> {
  const thumbPromise = imageCompression(file, {
    maxWidthOrHeight: 1000,
    maxSizeMB: 0.35,
    initialQuality: 0.8,
    fileType: "image/webp",
    useWebWorker: true,
  });

  const originalPromise = imageCompression(file, {
    maxWidthOrHeight: 4000,
    maxSizeMB: 2.5,
    initialQuality: 0.92,
    fileType: file.type === "image/png" ? "image/png" : "image/jpeg",
    useWebWorker: true,
  });

  const [thumbnail, original] = await Promise.all([
    thumbPromise,
    originalPromise,
  ]);

  return {
    thumbnail,
    original,
    rawSize: file.size,
    thumbSize: thumbnail.size,
    originalSize: original.size,
  };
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

  try {
    const response = await fetch(source, { mode: "cors" });
    if (!response.ok) throw new Error("Fetch failed");
    const blob = await response.blob();
    await triggerDownload(blob, filename);
  } catch {
    // Fallback if CORS blocks blob fetch
    const link = document.createElement("a");
    link.href = source;
    link.download = filename;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}
