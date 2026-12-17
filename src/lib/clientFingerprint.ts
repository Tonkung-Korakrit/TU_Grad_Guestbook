const FINGERPRINT_KEY = "grad_guestbook_fp";
const LAST_UPLOAD_KEY = "grad_guestbook_last_upload";
const LIKED_ENTRIES_KEY = "grad_guestbook_liked_ids";
const COOLDOWN_MS = 30_000;

export function getClientFingerprint(): string {
  if (typeof window === "undefined") return "server";
  let fp = localStorage.getItem(FINGERPRINT_KEY);
  if (!fp) {
    fp =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `fp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(FINGERPRINT_KEY, fp);
  }
  return fp;
}

export function getRemainingCooldownSeconds(): number {
  if (typeof window === "undefined") return 0;
  const last = Number(localStorage.getItem(LAST_UPLOAD_KEY) || "0");
  const elapsed = Date.now() - last;
  if (elapsed >= COOLDOWN_MS) return 0;
  return Math.ceil((COOLDOWN_MS - elapsed) / 1000);
}

export function recordUploadTimestamp(): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LAST_UPLOAD_KEY, String(Date.now()));
}

export function getLikedEntryIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(LIKED_ENTRIES_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

export function markEntryAsLiked(entryId: string): void {
  if (typeof window === "undefined") return;
  const liked = getLikedEntryIds();
  liked.add(entryId);
  localStorage.setItem(LIKED_ENTRIES_KEY, JSON.stringify([...liked]));
}
