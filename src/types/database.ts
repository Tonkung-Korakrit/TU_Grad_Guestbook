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

export const MAX_GUEST_NAME_LENGTH = 100;
export const MAX_RELATION_TAG_LENGTH = 30;
export const MAX_MESSAGE_LENGTH = 150;

export const RELATION_TAGS = [
  "Friend-CSTU",
  "Sis-CSTU",
  "Bro-CSTU",
  "Senior / Junior",
  "Friend",
  "Bestie",
  "Family",
  "Professor",
  "Other",
] as const;

export type RelationTag = (typeof RELATION_TAGS)[number];
