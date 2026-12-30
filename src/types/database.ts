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
  client_fingerprint?: string | null;
  author_avatar_seed?: string | null;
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

export const MAX_GUEST_NAME_LENGTH = 40;
export const MAX_RELATION_TAG_LENGTH = 30;
export const MAX_MESSAGE_LENGTH = 150;
export const MAX_REPLY_LENGTH = 150;

export type ReplySenderRole = "graduate" | "author" | "guest";

export interface GuestbookReplyItem {
  id: string;
  entry_id: string;
  sender_role: ReplySenderRole;
  sender_name: string;
  message: string;
  avatar_seed: string;
  is_mine: boolean;
  created_at: string;
}

export const RELATION_TAGS = [
  "Friend-CSTU",
  "Sis-CSTU",
  "Bro-CSTU",
  "My-Friend",
  "Ivy-chan",
  "Family",
  "Professor",
  "Other",
] as const;

export type RelationTag = (typeof RELATION_TAGS)[number];
