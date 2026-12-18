-- Files attached to chat messages. Binaries live in tenant-scoped object
-- storage; only metadata is persisted in the relational store.

CREATE TABLE IF NOT EXISTS attachments (
  id UUID PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users (id),
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'text')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS attachments_org_idx ON attachments (org_id, id);
CREATE INDEX IF NOT EXISTS attachments_owner_idx ON attachments (org_id, user_id, created_at DESC);

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;