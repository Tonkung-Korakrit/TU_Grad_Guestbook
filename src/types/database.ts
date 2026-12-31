export interface GuestbookMediaItem {
  thumb_image_url: string;
  original_image_url: string | null;
  thumb_storage_key: string;
  original_storage_key: string | null;
}

export interface GuestbookEntry {
  id: string;
  guest_name: string;
  relation_tag: string | null;
  message: string | null;
  thumb_image_url: string;
  original_image_url: string | null;
  thumb_storage_key: string;
  original_storage_key: string | null;
  media_items?: GuestbookMediaItem[];
  likes_count: number;
  is_visible: boolean;
  client_fingerprint?: string | null;
  author_avatar_seed?: string | null;
  is_graduate_post?: boolean;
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
  "Dear-Friend", // ("เพื่อนรัก" แบบจริงใจ)
  "Friend-CSTU",
  "Sis-CSTU",
  "Bro-CSTU",
  "Friend-Outside",
  "Family",
  "Professor",
  "Other",
  // "Ivy-chan",
] as const;

export type RelationTag = (typeof RELATION_TAGS)[number];

export interface CustomRelationTag {
  id: string;
  label: string;
  is_active: boolean;
  created_at: string;
}

export interface EventAnnouncement {
  is_active: boolean;
  title: string;
  message: string;
  location?: string | null;
  time_label?: string | null;
  updated_at?: string;
}
