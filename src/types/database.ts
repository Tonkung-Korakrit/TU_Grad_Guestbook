export interface GuestbookEntry {
  id: string;
  guest_name: string;
  relation_tag: string | null;
  message: string | null;
  thumb_image_url: string;
  original_image_url: string | null;
  thumb_storage_key: string;
  original_storage_key: string | null;
  likes_count: number;
  is_visible: boolean;
  client_fingerprint: string | null;
  created_at: string;
}

export interface NewGuestbookEntry {
  id?: string;
  guest_name: string;
  relation_tag?: string | null;
  message?: string | null;
  thumb_image_url: string;
  original_image_url?: string | null;
  thumb_storage_key: string;
  original_storage_key?: string | null;
  client_fingerprint?: string | null;
}

export const RELATION_TAGS = [
  "CS Friend",
  "Senior / Junior",
  "Family",
  "Professor",
  "Bestie",
  "Other",
] as const;

export type RelationTag = (typeof RELATION_TAGS)[number];
