# Proteus Chat

Secure, white-labelable enterprise AI workspace. Users sign in with their
organization's existing work credentials, converse with AI models through
streaming responses, keep conversation history, choose models, and operate
under admin-managed access and audit controls.

## Stack

- **Application plane:** Next.js 15 (App Router, React 19) on Vercel, AI SDK +
  AI Gateway for provider-agnostic streaming, routing, failover, and spend
  attribution.
- **Data plane (customer cloud):** Amazon RDS Postgres (system of record),
  Amazon S3 (brand logos/artifacts), Amazon Bedrock behind the AI Gateway.
- **Identity:** enterprise IdP federation (OIDC) to a stateless JWT; no
  workspace-local passwords and no sticky sessions.
- **Real-time:** streaming HTTP/SSE.

## Getting started

```bash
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

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Local development server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run typecheck` | TypeScript validation |
| `npm run lint` | ESLint (Next.js config) |
| `npm test` | Contract, journey, security, and AI-behavior tests |
| `npm run test:e2e` | Playwright smoke test |
| `npm run db:migrate` | Apply SQL migrations |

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