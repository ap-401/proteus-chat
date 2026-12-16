# Quickstart (Validation Guide): Enterprise AI Workspace

Phase 1 output for `/speckit.plan`. A validation/run guide proving the feature works
end-to-end once implemented. It references [contracts/api.md](./contracts/api.md) and
[data-model.md](./data-model.md) rather than duplicating them, and deliberately omits
implementation code (that belongs to `tasks.md` / the implement phase).

> **Note**: the repository is greenfield — no application code exists yet. Commands below
> are the validation targets; exact script names are finalized during `/speckit.implement`.

## Prerequisites

- A TypeScript/Next.js toolchain (Node.js per the pinned version from `plan.md`).
- Access to a deployed Vercel environment (or local dev server) for the app.
- An organization identity provider available for the sign-in handoff (test IdP is fine).
- AWS data-plane credentials for RDS Postgres and S3 (or local equivalents for a dry run).
- AI Gateway configured with at least one reachable model provider (e.g., Bedrock).

## Setup

1. Install dependencies. *(command finalized in implement — e.g. `npm install`)*
2. Configure environment: IdP federation, AI Gateway provider(s), RDS/S3 connection,
   data-residency region. *(values finalized in implement)*
3. Apply the data model to the store. *(migration command finalized in implement; shapes in
   [data-model.md](./data-model.md))*
4. Start the app locally or deploy the preview. *(dev/deploy command finalized in implement)*

## Run & validate

Each scenario maps to a user story and the success criteria in [spec.md](./spec.md).

### V1 — Secure access + first AI conversation (P1)

- **Do**: sign in with valid organization credentials, then send a message.
- **Expect**: you reach the workspace and an AI response streams back (FR-001, FR-003,
  FR-004). An unauthenticated/revoked user is denied and sees no workspace content
  (FR-002).
- **Proves**: the core loop works and the security boundary holds.

### V2 — Conversation history (P2)

- **Do**: after V1, open the conversation list, then reopen the conversation.
- **Expect**: the conversation appears and reopens with its messages in order (FR-005,
  FR-006). A user with no conversations sees an empty state.
- **Proves**: persistence and ownership enforcement (FR-013).

### V3 — Model choice & switching (P2)

- **Do**: list available models, start a conversation on one model, switch to another, and
  send another message.
- **Expect**: only available models are offered (FR-007); the conversation continues on the
  new model without losing history (FR-008); a `model_switched` audit entry is recorded.
- **Proves**: portability + observability (Gate V).

### V4 — White-label branding (P3)

- **Do**: as an admin, apply a workspace name/logo/colors, then load the workspace.
- **Expect**: the organization's brand is displayed and no third-party vendor branding
  appears (FR-009, FR-010). Invalid/incomplete branding falls back to a neutral default.
- **Proves**: white-labeling is configuration, not a code fork (Gate III).

### V5 — Administration & audit (P3)

- **Do**: as an admin, revoke a user's access, then view the audit trail.
- **Expect**: the revoked user is denied (FR-011); the audit trail shows the
  `access_revoked` action and is retrievable by admins (FR-012, SC-005); audit records
  contain no secrets/PII beyond the actor reference (Gate II).
- **Proves**: governance + privacy wiring.

## Success-criteria checks

| Criterion | How to validate |
|-----------|-----------------|
| SC-001 sign-in + first message < 2 min | Time the V1 flow end-to-end |
| SC-002 AI response begins < 5s (≥95%) | Measure first streamed token across a sample of V1/V3 runs |
| SC-003 90% find/reopen a conversation | Task-completion review of the V2 flow |
| SC-004 branding applied & visible < 10 min | Time the V4 flow |
| SC-005 audit retrievable | Confirm V5 audit query returns the recorded actions |

## AI-behavior regression (constitution gate)

Before merge, run the AI-behavior rubric covering tool calls, provider failover, streaming,
and cost attribution (constitution: Development Workflow & Quality Gates). Confirm a
degraded provider fails over without losing the conversation (Gate V + edge cases).

## Expected outcome

All five scenarios (V1–V5) pass, the success-criteria checks are met, and the AI-behavior
regression is green — demonstrating the initial build delivers the core enterprise AI
workspace loop securely, privately, white-labelably, and portably.