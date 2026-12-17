# Proteus Chat

Secure, white-labelable enterprise AI workspace. Users sign in with their
organization's existing work credentials, converse with AI models through
streaming responses, keep conversation history, choose models, and operate
under admin-managed access, model entitlements, and audit controls.

## Stack

- **Application plane:** Next.js 16 (App Router, React 19) on Node.js 26 and
  Vercel, AI SDK + AI Gateway for provider-agnostic streaming, routing,
  failover, and spend attribution.
- **Data plane (customer cloud):** Amazon DynamoDB (serverless system of
  record) and Amazon S3 (brand logos/artifacts), with Amazon Bedrock behind
  the AI Gateway. A PostgreSQL implementation remains available for the local
  simulated/development backend.
- **Identity:** Amazon Cognito user pools with group-based RBAC. Group
  membership is read from the verified ID token at sign-in; no workspace-local
  passwords and no sticky sessions.
- **Workload identity:** Vercel OIDC federation to an IAM role for AWS access,
  with no long-lived AWS access keys in Vercel.
- **Real-time:** streaming HTTP/SSE.

## Getting started

```bash
nvm use                # Node.js 26.15.0 (see .nvmrc)
npm install
cp .env.example .env   # fill in IdP, AI Gateway, DynamoDB, S3 values
npm run dev
```

Open http://localhost:3000. Without IdP configuration the sign-in page explains
which environment variables are missing.

For a local PostgreSQL-backed development database:

```bash
npm run certs:download
npm run backend:simulated
npm run backend:simulated:env
npm run db:migrate
npm run dev
```

See [backend/README.md](backend/README.md) for the simulated, CDK, and
existing-resource deployment options.

## Authentication and authorization

Cognito groups are the source of truth for roles:

| Cognito group   | Application role | Capabilities                                     |
| --------------- | ---------------- | ------------------------------------------------ |
| `Administrator` | `admin`          | Full access, including user/model administration |
| `PowerUser`     | `power_user`     | Premium model entitlements and higher limits    |
| `User`          | `user`           | Standard workspace access                        |

The `cognito:groups` claim is read from the ID token that is already verified
by `src/lib/auth/idp.ts`; the application does **not** call the AWS SDK on every
request. `src/lib/auth/roles.ts` maps groups to roles with explicit precedence
(`Administrator` > `PowerUser` > `User`). Users with no recognized group are
denied sign-in.

Group changes take effect at the user's next sign-in. Access can still be
revoked immediately: an administrator sets the local `access_status` to
`revoked`, which every request checks, and the same action calls Cognito
`AdminDisableUser` and `AdminUserGlobalSignOut` to prevent new sessions.

### Provision a workspace user

The recommended path is **Administration → Users → Invite user**. The app
creates the Cognito user, assigns the selected group, and stores the
application identity record. No password is stored in the application.

For CLI provisioning, create the Cognito user, add it to a group, and copy its
`sub`:

```bash
aws cognito-idp admin-create-user \
  --user-pool-id <user-pool-id> \
  --username user@example.com \
  --user-attributes Name=email,Value=user@example.com Name=email_verified,Value=true

aws cognito-idp admin-add-user-to-group \
  --user-pool-id <user-pool-id> \
  --username user@example.com \
  --group-name User

aws cognito-idp list-users \
  --user-pool-id <user-pool-id> \
  --filter 'email = "user@example.com"' \
  --query 'Users[0].Attributes[?Name==`sub`].Value' \
  --output text
```

For the CDK DynamoDB backend, use the admin UI to invite users so the
application record is created along with the Cognito user. For the local
PostgreSQL backend, provision the `users` row as described in
[backend/README.md](backend/README.md).

## Scripts

| Command                       | Purpose                                            |
| ----------------------------- | -------------------------------------------------- |
| `npm run dev`                 | Local development server                           |
| `npm run build` / `npm start` | Production build and serve                         |
| `npm run typecheck`           | TypeScript validation                              |
| `npm run lint`                | ESLint (Next.js config)                            |
| `npm test`                    | Contract, journey, security, and AI-behavior tests |
| `npm run test:e2e`            | Playwright smoke test                              |
| `npm run db:migrate`          | Apply PostgreSQL migrations for the legacy path    |
| `npm run backend:cdk:deploy`  | Deploy the serverless AWS backend                  |

## Configuring AI models and access

The model picker is populated from application data, not from `.env`.
`GET /api/models` returns only models that are:

1. Globally available.
2. At or below the caller's role (`min_role`).

Administrators manage both flags in **Administration → Model access**. Model
access is enforced again in `ChatService`, so a restricted model cannot be
used by submitting its ID directly to `/api/chat`.

Environment variables have different roles:

- `AI_DEFAULT_MODEL` selects the initial model when that model is available.
- `AI_FALLBACK_MODELS` is the failover order used when the requested model
  fails before producing output.
- `AI_GATEWAY_API_KEY` / `AI_GATEWAY_BASE_URL` configure the gateway itself.

### AI usage reports and the Vercel subscription requirement

Application-recorded usage is available in **Administration → AI usage** and
through `GET /api/admin/usage`. It is tenant-scoped, contains token counts and
latency (never prompt content), and is authoritative for role-based limits.

Requests are also tagged for **Vercel AI Gateway Custom Reporting** with the
internal user ID, organization, environment, and feature tags. The AI Gateway
reporting API provides spend/token breakdowns by model, user, tag, provider,
and credential type.

> **Important limitation:** the Vercel AI Gateway Custom Reporting API requires
> a **Vercel Pro or Enterprise plan**. This project does not currently use a
> Vercel Pro subscription, so gateway-generated reports are not enabled. The
> built-in application usage reports continue to work on any plan because they
> use application-owned records. If the project upgrades to Pro/Enterprise,
> gateway reports can be queried from the admin backend; do not expose the
> gateway API key or account-wide report data to the browser.

The AI SDK's `getSpendReport()` / `GET https://ai-gateway.vercel.sh/v1/report`
can be used after upgrading. Report responses should be cached server-side
rather than fetched on every dashboard render.

## Architecture

See [docs/architecture.md](docs/architecture.md) for the module map, security
boundaries, and data model. See [docs/validation.md](docs/validation.md) for the
V1–V5 validation guide and AI-behavior rubric.

### DynamoDB key design

The serverless store uses a single table with these primary entities:

- `ORG#<org>#USER#<id>` / `PROFILE` — application identity mirror.
- `ORG#<org>#USER#<id>` / `USAGE_PERIOD#YYYY-MM` — atomic usage aggregate.
- `ORG#<org>#CONVERSATION#<id>` / `META` — conversation metadata.
- `ORG#<org>#CONVERSATION#<id>` / `MESSAGE#...` — chronological messages.
- `ORG#<org>` / `BRAND`, `AUDIT#...`, `USAGE#...` — tenant configuration,
  security events, and usage records.
- `MODELS` / `MODEL#<id>` — global model catalog and entitlements.

`GSI1` indexes user conversation lists and per-user usage. `GSI2` indexes the
organization's user list. A strongly consistent `IDP#<subject>` alias item
maps the verified IdP subject to the application user at sign-in.
Authorization-critical user and alias reads use strongly consistent
`GetItem`; GSIs are eventually consistent and are not used for the access
decision.

## Project layout

```text
src/
  app/                 # App Router pages + API route handlers
  components/          # Workspace, chat, admin, branding UI
  lib/
    auth/              # JWT, OIDC, group/role mapping, Cognito directory
    ai-gateway.ts      # AI SDK/Gateway attribution and streaming
    aws-credentials.ts # Vercel OIDC → IAM role (no static keys)
  server/
    db/                # DataStore contract, DynamoDB + in-memory stores
    models/            # Entity definitions and validation
    services/          # Chat, conversation, branding, admin, audit services
    middleware/        # RBAC
  styles/              # White-label theming
tests/
  integration/         # Contract tests, journeys, security, AI-behavior rubric
  unit/                # Role, entitlement, usage, and directory tests
  e2e/                 # Playwright smoke
  helpers/             # In-memory fakes and request helpers
```

## Backend deployment options

Use [backend/README.md](backend/README.md) to choose between:

- a simulated local PostgreSQL database with sample data;
- the AWS CDK **serverless** backend (DynamoDB, S3, Cognito groups, IAM role);
- existing customer-managed resources through `.env`.

The CDK path creates AWS resources and may incur charges. Supply
`--vercel-team <team-slug>` and `--vercel-project <project-name>` to create the
Vercel-OIDC-trusted runtime role.

## Testing without cloud dependencies

The `DataStore`, `AiGateway`, `ObjectStorage`, and `IdentityDirectory`
boundaries have in-memory implementations. Tests inject them through
`createContainer()`, so contract, journey, security, RBAC, usage, and
AI-behavior suites exercise the real route handlers without AWS or network
access. The DynamoDB store is exercised through an in-memory DynamoDB command
double.

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Compliance notes

- Every tenant-scoped query takes `org_id`; cross-tenant reads return the same
  "not available" response as missing resources.
- RBAC is enforced at the route boundary; admin endpoints require
  `role=admin`. Model entitlements are enforced server-side as well as in the UI.
- Audit records contain only actor, action, resource, and timestamp. Usage
  records contain IDs and token counts, never prompts or message content.
- Logs redact secrets, tokens, credentials, email, and message content.
- Branding is configuration: no vendor branding is rendered, and invalid or
  incomplete branding falls back to a neutral theme.
- No long-lived AWS access keys or database passwords are required by the
  serverless deployment.
