-- Sample tenant data for local UI and integration testing only.
-- Replace the IdP subjects with the `sub` claims from your local test IdP.

INSERT INTO users (id, org_id, idp_subject, email, display_name, role, access_status)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'default-org', 'simulated-admin',
   'admin@example.com', 'Simulated Admin', 'admin', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'default-org', 'simulated-member',
   'member@example.com', 'Simulated Member', 'user', 'active'),
  ('33333333-3333-4333-8333-333333333333', 'default-org', 'simulated-revoked',
   'revoked@example.com', 'Revoked User', 'user', 'revoked')
ON CONFLICT (org_id, idp_subject) DO NOTHING;

INSERT INTO brand_configurations (
  org_id, workspace_name, logo_s3_key, theme_tokens, updated_by
)
VALUES (
  'default-org',
  'Proteus Local',
  NULL,
  '{"accentColor":"#2563eb","backgroundColor":"#f8fafc","textColor":"#0f172a"}'::jsonb,
  '11111111-1111-4111-8111-111111111111'
)
ON CONFLICT (org_id) DO NOTHING;

INSERT INTO conversations (id, org_id, user_id, title, model_id)
VALUES (
  '44444444-4444-4444-8444-444444444444',
  'default-org',
  '11111111-1111-4111-8111-111111111111',
  'Welcome to the simulated workspace',
  'amazon/nova-pro'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO messages (
  id, conversation_id, org_id, author, content, model_id
)
VALUES
  (
    '55555555-5555-4555-8555-555555555551',
    '44444444-4444-4444-8444-444444444444',
    'default-org',
    'user',
    'Hello from the simulated database.',
    NULL
  ),
  (
    '55555555-5555-4555-8555-555555555552',
    '44444444-4444-4444-8444-444444444444',
    'default-org',
    'assistant',
    'The local backend is ready.',
    'amazon/nova-pro'
  )
ON CONFLICT (id) DO NOTHING;

\echo 'Simulated users: admin@example.com, member@example.com, revoked@example.com'