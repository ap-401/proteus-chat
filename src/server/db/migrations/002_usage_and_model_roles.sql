-- Model entitlements and AI usage reporting.

ALTER TABLE models
  ADD COLUMN IF NOT EXISTS min_role TEXT NOT NULL DEFAULT 'user'
    CHECK (min_role IN ('user', 'power_user', 'admin'));

-- Widen users.role to include the PowerUser tier.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'power_user', 'admin'));

CREATE TABLE IF NOT EXISTS ai_usage (
  id UUID PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users (id),
  conversation_id UUID NOT NULL REFERENCES conversations (id),
  message_id UUID NOT NULL REFERENCES messages (id),
  model_id TEXT NOT NULL REFERENCES models (id),
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  period TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_usage_org_period_idx
  ON ai_usage (org_id, period, created_at ASC);
CREATE INDEX IF NOT EXISTS ai_usage_user_period_idx
  ON ai_usage (org_id, user_id, period, created_at ASC);

CREATE TABLE IF NOT EXISTS ai_usage_periods (
  org_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users (id),
  period TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  request_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (org_id, user_id, period)
);