import type { GuestbookEntry } from "@/types/database";

export async function shareGuestbookEntry(
  entry: GuestbookEntry
): Promise<"shared" | "copied" | "failed"> {
  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/?photo=${entry.id}`
      : "";

  const graduateName =
    process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";
  const shareText = entry.message
    ? `"${entry.message}" — ${entry.guest_name} (Congrats ${graduateName}!)`
    : `Congrats ${graduateName}! Photo by ${entry.guest_name}`;

  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({
        title: `Congrats ${graduateName} | Graduation Guestbook`,
        text: shareText,
        url: shareUrl,
      });
      return "shared";
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        return "failed";
      }
    }
  }

  try {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      return "copied";
    }
  } catch {
    // ignore
  }

  return "failed";
}
