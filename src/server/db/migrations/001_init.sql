-- Proteus Chat initial schema (Amazon RDS Postgres system of record).
-- Every tenant-scoped row carries org_id (Gate I). Identity references are
-- external IdP subjects; no workspace-local password is stored.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  org_id TEXT NOT NULL,
  idp_subject TEXT NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
  access_status TEXT NOT NULL CHECK (access_status IN ('active', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, idp_subject)
);

CREATE INDEX IF NOT EXISTS users_org_idx ON users (org_id);

CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  provider TEXT NOT NULL,
  available BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users (id),
  title TEXT,
  model_id TEXT NOT NULL REFERENCES models (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS conversations_owner_idx
  ON conversations (org_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  org_id TEXT NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('user', 'assistant')),
  content TEXT NOT NULL,
  model_id TEXT REFERENCES models (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_conversation_idx
  ON messages (org_id, conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS brand_configurations (
  org_id TEXT PRIMARY KEY,
  workspace_name TEXT NOT NULL,
  logo_s3_key TEXT,
  theme_tokens JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_records (
  id UUID PRIMARY KEY,
  org_id TEXT NOT NULL,
  actor_id UUID NOT NULL REFERENCES users (id),
  action TEXT NOT NULL,
  resource TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_org_idx ON audit_records (org_id, created_at DESC);

-- Model catalog. Availability is data, not code (FR-007).
INSERT INTO models (id, display_name, provider, available) VALUES
  ('amazon/nova-pro', 'Amazon Nova Pro', 'bedrock', TRUE),
  ('amazon/nova-lite', 'Amazon Nova Lite', 'bedrock', TRUE),
  ('anthropic/claude-sonnet-4.5', 'Claude Sonnet 4.5', 'bedrock', TRUE),
  ('amazon/titan-text-express', 'Amazon Titan Text Express', 'bedrock', FALSE)
ON CONFLICT (id) DO NOTHING;