-- Graduation Interactive Guestbook (CS Edition)
-- Run this SQL in your Supabase SQL Editor

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS guestbook_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    guest_name VARCHAR(40) NOT NULL CHECK (char_length(trim(guest_name)) > 0 AND char_length(guest_name) <= 40),
    relation_tag VARCHAR(30),
    message TEXT CHECK (message IS NULL OR char_length(message) <= 150),
    thumb_image_url TEXT NOT NULL,
    original_image_url TEXT,
    thumb_storage_key TEXT NOT NULL,
    original_storage_key TEXT,
    media_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    likes_count INT NOT NULL DEFAULT 0,
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    client_fingerprint VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guestbook_visible_created
ON guestbook_entries (created_at DESC)
WHERE is_visible = TRUE;

-- RPC Functions for safe anonymous like / unlike
CREATE OR REPLACE FUNCTION increment_like(entry_id UUID)
RETURNS VOID AS $$
BEGIN
    UPDATE guestbook_entries
    SET likes_count = likes_count + 1
    WHERE id = entry_id AND is_visible = TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION decrement_like(entry_id UUID)
RETURNS VOID AS $$
BEGIN
    UPDATE guestbook_entries
    SET likes_count = GREATEST(likes_count - 1, 0)
    WHERE id = entry_id AND is_visible = TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Row Level Security (RLS)
ALTER TABLE guestbook_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view visible guestbook entries" ON guestbook_entries;
CREATE POLICY "Public can view visible guestbook entries"
ON guestbook_entries
FOR SELECT
TO anon, authenticated
USING (is_visible = TRUE);

-- Public inserts are handled server-side via POST /api/entries (service_role)
-- so profanity filtering, rate limiting, and upload tokens are enforced.
DROP POLICY IF EXISTS "Public can insert guestbook entries" ON guestbook_entries;

-- Enable Supabase Realtime for live gallery updates
ALTER PUBLICATION supabase_realtime ADD TABLE guestbook_entries;

-- Replies / Floating Glass Memory Chat per photo entry
CREATE TABLE IF NOT EXISTS guestbook_replies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entry_id UUID NOT NULL REFERENCES guestbook_entries(id) ON DELETE CASCADE,
    sender_role VARCHAR(16) NOT NULL DEFAULT 'guest' CHECK (sender_role IN ('graduate', 'author', 'guest')),
    sender_name VARCHAR(40) NOT NULL CHECK (char_length(trim(sender_name)) > 0 AND char_length(sender_name) <= 40),
    message TEXT NOT NULL CHECK (char_length(trim(message)) > 0 AND char_length(message) <= 150),
    client_fingerprint VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guestbook_replies_entry_created
ON guestbook_replies (entry_id, created_at ASC);

ALTER TABLE guestbook_replies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view guestbook replies" ON guestbook_replies;
CREATE POLICY "Public can view guestbook replies"
ON guestbook_replies
FOR SELECT
TO anon, authenticated
USING (
    EXISTS (
        SELECT 1 FROM guestbook_entries e
        WHERE e.id = guestbook_replies.entry_id AND e.is_visible = TRUE
    )
);

ALTER PUBLICATION supabase_realtime ADD TABLE guestbook_replies;

-- Add media_items column safely if upgrading an existing database
ALTER TABLE guestbook_entries
ADD COLUMN IF NOT EXISTS media_items JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Custom relation tags managed from /admin (supplementing fixed RELATION_TAGS)
CREATE TABLE IF NOT EXISTS guestbook_relation_tags (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    label VARCHAR(30) NOT NULL UNIQUE CHECK (char_length(trim(label)) > 0 AND char_length(label) <= 30),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE guestbook_relation_tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active relation tags" ON guestbook_relation_tags;
CREATE POLICY "Public can view active relation tags"
ON guestbook_relation_tags
FOR SELECT
TO anon, authenticated
USING (is_active = TRUE);

-- Site settings / Pinned event announcement managed from /admin
CREATE TABLE IF NOT EXISTS guestbook_settings (
    key VARCHAR(64) PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE guestbook_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view guestbook settings" ON guestbook_settings;
CREATE POLICY "Public can view guestbook settings"
ON guestbook_settings
FOR SELECT
TO anon, authenticated
USING (TRUE);
