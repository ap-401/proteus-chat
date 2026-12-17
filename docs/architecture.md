# Architecture

Implementation of [specs/001-enterprise-ai-workspace/plan.md](../specs/001-enterprise-ai-workspace/plan.md),
with the serverless and Cognito-group evolution described in the project
README.

## Application shape

A single full-stack Next.js (App Router) deployable on Vercel:

- `src/app` — pages and API route handlers. Route groups `(auth)` and
  `(workspace)` separate sign-in and authenticated surfaces. `src/app/admin`
  is the administration surface.
- `src/server/services` — business logic (chat, history, branding, admin,
  audit, usage). Routes stay thin: authenticate, authorize, validate, call a
  service.
- `src/server/db` — the `DataStore` contract. `DynamoDbStore` is the
  serverless production system of record; `PostgresStore` remains for the
  simulated/development backend, and `InMemoryStore` is a faithful fake for
  tests.
- `src/lib` — cross-cutting integrations: JWT sessions, OIDC federation,
  Cognito group mapping and directory, AI Gateway, S3, AWS credentials,
  configuration, errors, and redacted logging.

## Security boundaries (Gate I)

1. **Identity.** `src/lib/auth/idp.ts` performs OIDC authorization-code
   federation (discovery or explicit endpoints, JWKS validation). The callback
   maps the validated subject to a provisioned `User` and maps the verified
   `cognito:groups` claim to an application role. Unknown, revoked, or
   ungrouped users are denied. No workspace-local password exists.
2. **Group-based RBAC.** `src/lib/auth/roles.ts` owns the Cognito group to role
   mapping: `Administrator` → `admin`, `PowerUser` → `power_user`, `User` →
   `user`. It enforces explicit precedence for multi-group users. The mapping
   is evaluated at sign-in; the role is mirrored in the local user record.
3. **Stateless session.** `src/lib/auth/jwt.ts` issues an HS256 JWT with `sub`,
   `org_id`, `role`, and display claims. Every request re-validates the token
   and re-reads the user, so local revocation takes effect immediately.
4. **RBAC and entitlements.** `authenticate()`, `requireAdmin()`, and
   `requireMinimumRole()` run at route boundaries. Model access is enforced in
   both `/api/models` and `ChatService`; admin routes require `role=admin`.
5. **Tenant isolation.** Every `DataStore` method takes `orgId`; services and
   routes additionally assert ownership. Missing and foreign resources return
   the same 404 body to avoid leaking existence. DynamoDB authorization reads
   use strongly consistent `GetItem` so local revocation is not delayed by an
   eventually consistent GSI.
6. **Audit and usage.** `AuditService` records security-relevant actions.
   Usage records contain actor/model/token metadata, never prompts or message
   content.
7. **Privacy.** `src/lib/logging.ts` redacts secrets, tokens, credentials,
   email, and message content. Error responses expose only safe codes and
   messages.

## AWS integration

- **Vercel OIDC → IAM role.** `src/lib/aws-credentials.ts` uses
  `@vercel/oidc-aws-credentials-provider` when `AWS_ROLE_ARN` is configured.
  Outside Vercel it falls back to the AWS SDK default credential chain.
- **Cognito management plane.** `src/lib/auth/directory.ts` wraps the Cognito
  admin APIs behind an `IdentityDirectory` interface. It is used only by
  authenticated admin operations to create users, assign groups, and
  enable/disable accounts. It is not on the request authentication path.
- **DynamoDB.** `src/server/db/dynamo-store.ts` implements `DataStore` with a
  single-table design, on-demand capacity, and IAM access. There is no
  database password or long-lived AWS access key.

## Reporting

Application-owned usage records support tenant-scoped reporting and role-based
limits. AI Gateway request attribution is supplied through
`providerOptions.gateway.user/tags`. The AI Gateway Custom Reporting API
requires **Vercel Pro or Enterprise**; this project does not currently
subscribe, so that API is not used. The built-in usage report works on any
plan.

## Data model

The DynamoDB implementation stores users, conversations, messages, model
entitlements, brand configuration, audit records, per-request usage, and
per-user/per-month usage aggregates. A strongly consistent `IDP#<subject>`
alias item resolves the verified IdP subject at sign-in; GSIs are not used for
that decision. The PostgreSQL migration files under
`src/server/db/migrations` mirror the same logical model for the development
backend.

## AI integration (Gate V)

`src/lib/ai-gateway.ts` wraps the AI SDK's gateway provider:

- Model ids are data, not hard-wired providers.
- `streamChat` tries the requested model, then configured fallbacks. Failover
  happens only before any token reaches the caller, preventing duplicated or
  contradictory output.
- Every completion records model, token usage, latency, and tool calls in
  structured logs and as an application-owned usage record.
- The chat service persists the user message before streaming; provider
  failure cannot lose the conversation.

## White-label (Gate III)

`BrandConfiguration` is per-org configuration. `BrandingService` normalizes
admin input, stores logos in S3, and returns a neutral, vendor-free default
when branding is absent or invalid. Theme tokens become CSS custom properties
at render time; there is no code fork per customer.

## Testing strategy

- **Contract tests** invoke route handlers directly and assert request/response
  shapes, auth, RBAC, model entitlements, tenant isolation, and side effects.
- **Journey tests** cover the five user stories end-to-end.
- **Security tests** cover redaction, forged JWTs, cross-org access, safe
  errors, and immediate revocation.
- **DynamoDB tests** exercise the store's key design, filtering, ordering,
  and atomic usage counters through an in-memory command double.
- **AI-behavior rubric** covers tool calls, failover, streaming, and cost
  attribution.
- **Playwright smoke** checks the sign-in surface renders without vendor
  branding.