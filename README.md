# Proteus Chat

Secure, white-labelable enterprise AI workspace. Users sign in with their
organization's existing work credentials, converse with AI models through
streaming responses, keep conversation history, choose models, and operate
under admin-managed access and audit controls.

## Stack

- **Application plane:** Next.js 16 (App Router, React 19) on Node.js 26 and
  Vercel, AI SDK + AI Gateway for provider-agnostic streaming, routing,
  failover, and spend attribution.
- **Data plane (customer cloud):** Amazon RDS Postgres (system of record),
  Amazon S3 (brand logos/artifacts), Amazon Bedrock behind the AI Gateway.
- **Identity:** enterprise IdP federation (OIDC) to a stateless JWT; no
  workspace-local passwords and no sticky sessions.
- **Real-time:** streaming HTTP/SSE.

## Getting started

```bash
nvm use                # Node.js 26.15.0 (see .nvmrc)
npm install
cp .env.example .env   # fill in IdP, AI Gateway, RDS, S3 values
npm run certs:download # fetch the public Amazon RDS CA bundle (gitignored)
npm run db:migrate     # apply src/server/db/migrations
npm run dev
```

Open http://localhost:3000. Without IdP configuration the sign-in page explains
which environment variables are missing.

### Database TLS (Amazon RDS)

RDS requires encrypted connections. The default `DATABASE_SSL=verify-full`
uses `certs/global-bundle.pem` to encrypt the connection and verify the server
certificate and hostname. The bundle is the public Amazon RDS CA trust store,
not a private key, but it is gitignored and downloaded with
`npm run certs:download` so it can be refreshed as AWS rotates certificates.
Keep `DATABASE_SSL_CA` pointed at that bundle (or your region's bundle). For a
local Postgres without TLS, set `DATABASE_SSL=disable`; use `require` only when
encryption is needed without certificate verification.

### Provision a workspace user

Sign-in is denied until the IdP user is provisioned and active (FR-002). After
creating the user in Cognito, copy its `sub` attribute from **User pools → Users
→ User attributes**, or with the CLI:

```bash
aws cognito-idp list-users \
  --user-pool-id <user-pool-id> \
  --filter 'email = "user@example.com"' \
  --query 'Users[0].Attributes[?Name==`sub`].Value' \
  --output text
```

Connect to the database and insert the user:

```bash
psql "host=$RDSHOST port=5432 dbname=postgres user=postgres \
  sslmode=verify-full sslrootcert=./certs/global-bundle.pem"
```

```sql
INSERT INTO users (id, org_id, idp_subject, email, display_name, role, access_status)
VALUES (
  gen_random_uuid(),
  'default-org',            -- must match IDP_ORG_ID
  '<cognito-sub>',
  'user@example.com',
  'Test User',
  'admin',                  -- use 'user' for a non-admin
  'active'
)
ON CONFLICT (org_id, idp_subject)
DO UPDATE SET access_status = 'active', updated_at = now();
```

Retry sign-in. `access_denied` means the row is missing, the `org_id` does not
match `IDP_ORG_ID`, or `access_status` is `revoked`.

## Scripts

| Command                       | Purpose                                            |
| ----------------------------- | -------------------------------------------------- |
| `npm run dev`                 | Local development server                           |
| `npm run build` / `npm start` | Production build and serve                         |
| `npm run typecheck`           | TypeScript validation                              |
| `npm run lint`                | ESLint (Next.js config)                            |
| `npm test`                    | Contract, journey, security, and AI-behavior tests |
| `npm run test:e2e`            | Playwright smoke test                              |
| `npm run db:migrate`          | Apply SQL migrations                               |

## Configuring AI models

The model picker is populated from the **`models` database table**, not from
`.env`. `src/server/db/migrations/001_init.sql` seeds the initial catalog;
`GET /api/models` returns rows with `available = TRUE`.

Add or update a model (the `id` must be an AI Gateway model identifier):

```sql
INSERT INTO models (id, display_name, provider, available)
VALUES ('amazon/nova-pro', 'Amazon Nova Pro', 'bedrock', TRUE)
ON CONFLICT (id) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  provider = EXCLUDED.provider,
  available = EXCLUDED.available;
```

Hide a model without deleting it:

```sql
UPDATE models SET available = FALSE WHERE id = 'amazon/titan-text-express';
```

The environment variables have different roles:

- `AI_DEFAULT_MODEL` selects the initial model in the picker **when that model is
  available**. It does not add a model to the catalog.
- `AI_FALLBACK_MODELS` is the comma-separated failover order used by the AI
  Gateway when the requested model fails before producing output. It does not
  add models to the picker.
- `AI_GATEWAY_API_KEY` / `AI_GATEWAY_BASE_URL` configure the gateway itself.

Model-table changes appear on the next page load; no application restart is
needed.

## Architecture

See [docs/architecture.md](docs/architecture.md) for the module map, security
boundaries, and data model. See [docs/validation.md](docs/validation.md) for the
V1–V5 validation guide and AI-behavior rubric.

## Project layout

```text
src/
  app/                 # App Router pages + API route handlers
  components/          # Workspace, chat, admin, branding UI
  lib/                 # auth (JWT/IdP), AI Gateway, storage, config, logging
  server/
    db/                # DataStore contract, Postgres + in-memory stores, migrations
    models/            # Entity definitions and validation
    services/          # Chat, conversation, branding, admin, audit services
    middleware/        # RBAC
  styles/              # White-label theming
tests/
  integration/         # Contract tests, journeys, security, AI-behavior rubric
  e2e/                 # Playwright smoke
  helpers/             # In-memory fakes and request helpers
```

## Backend deployment options

Use [backend/README.md](backend/README.md) to choose between:

- a simulated local PostgreSQL database with sample data;
- an AWS CDK development/test backend that generates the root `.env`; or
- existing customer-managed RDS/Cognito/S3 resources through `.env`.

Both deployment options include explicit stop/reset and cleanup instructions.
The CDK path creates AWS resources and may incur charges; the simulated path
requires Docker.

## Testing without cloud dependencies

The `DataStore`, `AiGateway`, and `ObjectStorage` boundaries have in-memory
implementations. Tests inject them through `createContainer()`, so contract and
journey suites exercise the real route handlers, auth, RBAC, tenant isolation,
and services without AWS or network access.

## Compliance notes

- Every tenant-scoped query takes `org_id`; cross-tenant reads return the same
  "not available" response as missing resources.
- RBAC is enforced at the route boundary; admin endpoints require `role=admin`.
- Audit records contain only actor, action, resource, and timestamp.
- Logs redact secrets, tokens, credentials, email, and message content.
- Branding is configuration: no vendor branding is rendered, and invalid or
  incomplete branding falls back to a neutral theme.
