import type { GuestbookEntry, GuestbookMediaItem } from "@/types/database";

export function getEntryMediaItems(
  entry: Pick<
    GuestbookEntry,
    | "thumb_image_url"
    | "original_image_url"
    | "thumb_storage_key"
    | "original_storage_key"
    | "media_items"
  >
): GuestbookMediaItem[] {
  if (Array.isArray(entry.media_items) && entry.media_items.length > 0) {
    return entry.media_items;
  }
  return [
    {
      thumb_image_url: entry.thumb_image_url,
      original_image_url: entry.original_image_url,
      thumb_storage_key: entry.thumb_storage_key,
      original_storage_key: entry.original_storage_key,
    },
  ];
}
