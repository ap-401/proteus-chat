# Validation Guide

## Automated validation

```bash
npm test            # all contract, journey, security, AI-behavior tests
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run build       # production build
```

`tests/integration/test_quickstart_validation.ts` implements V1–V5 from
[quickstart.md](../specs/001-enterprise-ai-workspace/quickstart.md) against the
real route handlers and services with in-memory infrastructure.

## Manual validation against a deployed environment

Prerequisites: configured `.env` (IdP, AI Gateway, RDS, S3), migrations applied
(`npm run db:migrate`), and at least one provisioned active user per role.

| Scenario | Check |
|----------|-------|
| V1 secure access + chat | Sign in via the IdP; a response streams. Revoked/unknown users are denied. |
| V2 conversation history | The conversation appears newest-first and reopens in order; empty state works. |
| V3 model choice | Only available models are offered; switching preserves history and records `model_switched`. |
| V4 white-label branding | Admin applies name/logo/colors; no vendor branding appears; invalid input falls back to neutral. |
| V5 administration + audit | Admin revokes access; the user is denied; `access_revoked` is retrievable; non-admin is blocked. |

Success criteria SC-001 (sign-in + first message < 2 min), SC-002 (first token
< 5 s in ≥95% of runs), SC-003 (history task completion), SC-004 (branding in
< 10 min), and SC-005 (audit retrievable) are measured against the deployed
environment.

## AI-behavior regression rubric (constitution gate)

Run before merge: `npx vitest run tests/integration/test_ai_behavior.ts`.

| Behavior | Assertion |
|----------|-----------|
| Tool calls | The model's tool calls are surfaced in the completion. |
| Provider failover | A degraded primary fails over before output; no failover occurs after partial output. |
| Streaming | Tokens arrive progressively and in order; final content matches the stream. |
| Cost attribution | Token usage, latency, and serving model are recorded on every assistant message. |

## Security review checklist

- RBAC enforced on every admin route; non-admin receives 403.
- Tenant isolation: every store call is `org_id`-scoped; foreign resources are
  indistinguishable from missing ones.
- No secrets/PII in logs, errors, or audit records.
- JWTs are stateless, validated per request, and access status is re-checked.
- Branding input is validated; logos are stored in the customer's S3.