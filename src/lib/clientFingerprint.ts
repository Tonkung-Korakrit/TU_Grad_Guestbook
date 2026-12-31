const FINGERPRINT_KEY = "grad_guestbook_fp";
const LAST_UPLOAD_KEY = "grad_guestbook_last_upload";
const LIKED_ENTRIES_KEY = "grad_guestbook_liked_ids";
const MY_LATEST_ENTRY_KEY = "grad_guestbook_my_latest_entry";
const MY_ENTRY_IDS_KEY = "grad_guestbook_my_entry_ids";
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

export function getMyEntryIds(): string[] {
  if (typeof window === "undefined") return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  try {
    const raw = localStorage.getItem(MY_ENTRY_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item && !seen.has(item)) {
            seen.add(item);
            ids.push(item);
          }
        }
      }
    }
  } catch {
    // ignore parse error
  }
  const latest = localStorage.getItem(MY_LATEST_ENTRY_KEY);
  if (latest && !seen.has(latest)) {
    ids.unshift(latest);
  }
  return ids;
}

export function setMyLatestEntryId(entryId: string): void {
  if (typeof window === "undefined" || !entryId) return;
  localStorage.setItem(MY_LATEST_ENTRY_KEY, entryId);
  const existing = getMyEntryIds().filter((id) => id !== entryId);
  const updated = [entryId, ...existing].slice(0, 50);
  try {
    localStorage.setItem(MY_ENTRY_IDS_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota
  }
}

export function removeMyEntryId(entryId: string): void {
  if (typeof window === "undefined" || !entryId) return;
  const updated = getMyEntryIds().filter((id) => id !== entryId);
  try {
    localStorage.setItem(MY_ENTRY_IDS_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota
  }
  if (localStorage.getItem(MY_LATEST_ENTRY_KEY) === entryId) {
    if (updated[0]) {
      localStorage.setItem(MY_LATEST_ENTRY_KEY, updated[0]);
    } else {
      localStorage.removeItem(MY_LATEST_ENTRY_KEY);
    }
  }
}

export function getMyLatestEntryId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(MY_LATEST_ENTRY_KEY) || getMyEntryIds()[0] || null;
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
