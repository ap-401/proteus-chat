# Architecture

Implementation of [specs/001-enterprise-ai-workspace/plan.md](../specs/001-enterprise-ai-workspace/plan.md).

## Application shape

A single full-stack Next.js (App Router) deployable on Vercel:

- `src/app` — pages and API route handlers. Route groups `(auth)` and
  `(workspace)` separate sign-in and authenticated surfaces. `src/app/admin`
  is the administration surface.
- `src/server/services` — business logic (chat, history, branding, admin,
  audit). Routes stay thin: authenticate, authorize, validate, call a service.
- `src/server/db` — the `DataStore` contract. `PostgresStore` is the system of
  record; `InMemoryStore` is a faithful tenant-scoped fake for tests.
- `src/lib` — cross-cutting integrations: JWT sessions, OIDC federation,
  AI Gateway, S3 object storage, config, errors, redacted logging.

## Security boundaries (Gate I)

1. **Identity.** `src/lib/auth/idp.ts` performs generic OIDC authorization-code
   federation (discovery or explicit endpoints, JWKS validation). The callback
   maps the validated subject to a provisioned `User`; unknown or
   `access_status = revoked` users are denied. No workspace-local password
   exists.
2. **Stateless session.** `src/lib/auth/jwt.ts` issues an HS256 JWT with
   `sub`, `org_id`, `role`, and display claims. Every request re-validates the
   token and re-reads the user, so revocation takes effect immediately without
   sticky sessions.
3. **RBAC.** `authenticate()` and `requireAdmin()` run at every protected route.
   Regular users are restricted to their own data; administration requires
   `role = admin`.
4. **Tenant isolation.** Every `DataStore` method takes `orgId`; services and
   routes additionally assert ownership. Missing and foreign resources return
   the same 404 body to avoid leaking existence.
5. **Audit.** `AuditService` records `sign_in`, `access_granted`,
   `access_revoked`, `model_switched`, and `brand_updated` with only actor,
   action, resource, and timestamp.
6. **Privacy.** `src/lib/logging.ts` redacts secrets, tokens, credentials,
   email, and message content. Error responses expose only safe codes and
   messages; unknown failures become a generic 500.

## Data model

Schema: `src/server/db/migrations/001_init.sql`. Entities follow
[data-model.md](../specs/001-enterprise-ai-workspace/data-model.md): User,
Conversation, Message, Model, Brand configuration, Audit record. All
tenant-scoped rows carry `org_id`; assistant messages carry `model_id` for
observability and chargeback.

## AI integration (Gate V)

`src/lib/ai-gateway.ts` wraps the AI SDK's gateway provider:

- Model ids are data, not hard-wired providers.
- `streamChat` tries the requested model, then configured fallbacks. Failover
  happens only before any token reaches the caller, preventing duplicated or
  contradictory output.
- Every completion records model, token usage, latency, and tool calls in
  structured logs and on the persisted assistant message.
- The chat service persists the user message before streaming; provider
  failure cannot lose the conversation.

## White-label (Gate III)

`BrandConfiguration` is per-org configuration. `BrandingService` normalizes
admin input, stores logos in S3, and returns a neutral, vendor-free default
when branding is absent or invalid. Theme tokens become CSS custom properties
at render time; there is no code fork per customer.

## Testing strategy

- **Contract tests** invoke route handlers directly and assert request/response
  shapes, auth, RBAC, tenant isolation, and side effects.
- **Journey tests** cover the five user stories end-to-end.
- **Security tests** cover redaction, forged JWTs, cross-org access, and safe
  errors.
- **AI-behavior rubric** covers tool calls, failover, streaming, and cost
  attribution.
- **Quickstart validation** runs V1–V5 in one suite.
- **Playwright smoke** checks the sign-in surface renders without vendor
  branding.