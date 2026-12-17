-- Graduation Interactive Guestbook (CS Edition)
-- Run this SQL in your Supabase SQL Editor

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS guestbook_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    guest_name VARCHAR(100) NOT NULL CHECK (char_length(trim(guest_name)) > 0 AND char_length(guest_name) <= 100),
    relation_tag VARCHAR(30),
    message TEXT CHECK (message IS NULL OR char_length(message) <= 150),
    thumb_image_url TEXT NOT NULL,
    original_image_url TEXT,
    thumb_storage_key TEXT NOT NULL,
    original_storage_key TEXT,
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

DROP POLICY IF EXISTS "Public can insert guestbook entries" ON guestbook_entries;
CREATE POLICY "Public can insert guestbook entries"
ON guestbook_entries
FOR INSERT
TO anon, authenticated
WITH CHECK (
    is_visible = TRUE
    AND char_length(trim(guest_name)) BETWEEN 1 AND 100
    AND (message IS NULL OR char_length(message) <= 150)
);

-- Enable Supabase Realtime for live gallery updates
ALTER PUBLICATION supabase_realtime ADD TABLE guestbook_entries;
