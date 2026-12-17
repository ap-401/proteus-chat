# Validation Guide

## Automated validation

```bash
npm test            # contract, journey, security, RBAC, usage, and AI-behavior tests
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run build       # production build
npm run test:e2e    # Playwright smoke test
```

`tests/integration/test_quickstart_validation.ts` implements V1–V5 from
[quickstart.md](../specs/001-enterprise-ai-workspace/quickstart.md) against the
real route handlers and services with in-memory infrastructure.

The suite also covers:

- Cognito group → role mapping and multi-group precedence.
- Rejection of users with no recognized group.
- Role hierarchy and model entitlements, including direct `/api/chat` bypass
  attempts.
- Cognito directory management and immediate local revocation.
- DynamoDB key design, tenant isolation, and atomic usage counters using an
  in-memory DynamoDB command double.
- AI Gateway attribution and tag limits.
- Tenant-scoped usage reports and usage-limit preflight checks.

## Manual validation against a deployed environment

Prerequisites: configured `.env` (IdP, AI Gateway, DynamoDB, S3), the CDK
stack deployed, and at least one provisioned active user per role. For the
DynamoDB backend, seed the first admin and model catalog with
`npm run db:bootstrap:dynamodb`.

| Scenario | Check |
|----------|-------|
| V1 secure access + chat | Sign in via Cognito; a response streams. Revoked, unknown, or ungrouped users are denied. |
| V2 conversation history | The conversation appears newest-first and reopens in order; empty state works. |
| V3 model choice | Only available models at/below the user's role are offered; switching preserves history and records `model_switched`. |
| V4 white-label branding | Admin applies name/logo/colors; no vendor branding appears; invalid input falls back to neutral. |
| V5 administration + audit | Admin revokes access; the user is denied; `access_revoked` is retrievable; non-admin is blocked. |
| V6 model entitlements | Admin raises a model's minimum role; a regular user can no longer see or use it. |
| V7 usage reporting | A chat produces token usage in **Administration → AI usage**; another tenant cannot see it. |

Success criteria SC-001 (sign-in + first message < 2 min), SC-002 (first token
< 5 s in ≥95% of runs), SC-003 (history task completion), SC-004 (branding in
< 10 min), and SC-005 (audit retrievable) are measured against the deployed
environment.

> **Reporting limitation:** AI Gateway Custom Reporting requires Vercel
> Pro/Enterprise. This project does not currently subscribe, so only the
> application-owned usage reports are enabled. See the README for details.

## AI-behavior regression rubric (constitution gate)

Run before merge: `npx vitest run tests/integration/test_ai_behavior.ts`.

| Behavior | Assertion |
|----------|-----------|
| Tool calls | The model's tool calls are surfaced in the completion. |
| Provider failover | A degraded primary fails over before output; no failover occurs after partial output. |
| Streaming | Tokens arrive progressively and in order; final content matches the stream. |
| Cost attribution | Token usage, latency, and serving model are recorded on every assistant message and usage record. |

## Security review checklist

- RBAC enforced on every admin route; non-admin receives 403.
- Model entitlements enforced on both listing and chat, not just hidden in UI.
- Tenant isolation: every store call is `org_id`-scoped; foreign resources are
  indistinguishable from missing ones.
- Local revocation is checked on every request and uses strongly consistent
  DynamoDB reads.
- No secrets/PII in logs, errors, audit records, or usage records.
- JWTs are stateless, validated per request, and access status is re-checked.
- Branding input is validated; logos are stored in the customer's S3.
- AWS access uses Vercel OIDC to assume an IAM role; no static access keys.
- Usage limits are enforced with atomic conditional writes in DynamoDB.