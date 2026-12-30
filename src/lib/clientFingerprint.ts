const FINGERPRINT_KEY = "grad_guestbook_fp";
const LAST_UPLOAD_KEY = "grad_guestbook_last_upload";
const LIKED_ENTRIES_KEY = "grad_guestbook_liked_ids";
const MY_LATEST_ENTRY_KEY = "grad_guestbook_my_latest_entry";
const SAVED_GUEST_NAME_KEY = "grad_guestbook_guest_name";
const COOLDOWN_MS = 10_000;

export function getSavedGuestName(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(SAVED_GUEST_NAME_KEY) || "";
}

export function setSavedGuestName(name: string): void {
  if (typeof window === "undefined") return;
  const trimmed = name.trim();
  if (trimmed) {
    localStorage.setItem(SAVED_GUEST_NAME_KEY, trimmed);
  }
}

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

export function setMyLatestEntryId(entryId: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(MY_LATEST_ENTRY_KEY, entryId);
}

export function getMyLatestEntryId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(MY_LATEST_ENTRY_KEY);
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

export function toggleLikedEntryId(entryId: string): boolean {
  if (typeof window === "undefined") return false;
  const liked = getLikedEntryIds();
  const nextLiked = !liked.has(entryId);
  if (nextLiked) {
    liked.add(entryId);
  } else {
    liked.delete(entryId);
  }
  localStorage.setItem(LIKED_ENTRIES_KEY, JSON.stringify([...liked]));
  return nextLiked;
}
