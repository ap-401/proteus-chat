# API Contracts: Enterprise AI Workspace

Phase 1 output for `/speckit.plan`. The interfaces Proteus Chat exposes to users. All
contracts are scoped to the authenticated organization (`org_id`) and enforce RBAC per the
Proteus Chat constitution (v1.0.0). Shapes reference [data-model.md](../data-model.md).

## Cross-cutting rules

- **Auth**: every request below (except the sign-in handoff) MUST carry a valid stateless
  JWT identifying the user and their organization, issued via the organization's identity
  provider. Requests without a valid JWT are rejected (FR-001, FR-002).
- **RBAC**: `role = admin` is required for the Administration endpoints; regular users are
  restricted to their own data (FR-011, FR-013).
- **Tenant isolation**: every query is scoped by `org_id`; cross-org access is denied
  (Gate I).
- **Errors**: failures return a clear, user-safe message and MUST NOT leak secrets or PII
  (Gate II). Unavailable resources return an actionable alternative where applicable.

---

## 1. Sign-in handoff

- **Flow**: the workspace redirects the user to the organization's IdP; on success the user
  returns with an assertion the workspace validates into a stateless JWT.
- **Contract**: a valid assertion MUST map to a `User` with `access_status = active`; a
  revoked or unknown user is denied (FR-002). No workspace-local password exists.

## 2. Chat (streaming)

- **Endpoint**: `POST /api/chat`
- **Auth**: valid JWT (regular user).
- **Request**:
  - `conversation_id` (optional) — existing thread; omitted starts a new one.
  - `model_id` — the `Model` powering this turn (FR-007).
  - `message` — the user's prompt (text).
- **Response**: a `text/event-stream` (SSE) stream of the AI response, delivered
  progressively (FR-004, Gate: streaming HTTP/SSE).
- **Side effects**:
  - Persists the user `Message` and, on completion, the `assistant` `Message` with its
    `model_id` (observability / chargeback, Gate V).
  - Creates or updates the `Conversation` (`updated_at` advances).
  - Records a `model_switched` Audit record when `model_id` differs from the thread's
    current model (FR-008).
- **Errors**:
  - Model unavailable → inform the user and offer an available alternative (edge case).
  - Provider degradation → the request fails over per the AI Gateway; the conversation and
    messages are preserved (edge case).

## 3. Conversations

- **List**: `GET /api/conversations`
  - **Auth**: valid JWT. **Response**: the caller's conversations (id, title, model,
    updated_at), newest-first (FR-006). Empty list → empty-state UI (acceptance scenario 3).
- **Read**: `GET /api/conversations/{id}`
  - **Auth**: valid JWT; caller MUST own the conversation (FR-013).
  - **Response**: the conversation with its messages in order (author, content, model,
    created_at).
- **Not-found / not-owned**: a single indistinguishable "not available" response (avoids
  leaking existence of other tenants' data).

## 4. Models

- **List**: `GET /api/models`
  - **Auth**: valid JWT.
  - **Response**: models with `available = true` (display_name, provider), the set a user
    may choose from (FR-007).

## 5. Administration (role = admin only)

- **List users**: `GET /api/admin/users`
  - **Response**: users with role and access_status (FR-011).
- **Grant / revoke access**: `PATCH /api/admin/users/{id}`
  - **Request**: `access_status` = `active` | `revoked`.
  - **Side effect**: records an `access_granted` / `access_revoked` Audit record (FR-011,
    FR-012).
- **Audit trail**: `GET /api/admin/audit`
  - **Response**: security-relevant Audit records, newest-first, retrievable by admins
    (FR-012, SC-005). Records never include secrets or PII beyond the actor reference
    (Gate II).
- **Update branding**: `PUT /api/admin/brand`
  - **Request**: `workspace_name`, optional `logo` (stored in S3), `theme_tokens`.
  - **Side effect**: applies white-label branding; no vendor branding is shown when
    branding is present (FR-009, FR-010). Records a `brand_updated` Audit record.
  - **Invalid/incomplete branding**: fall back to a neutral default (edge case).

---

## Contract-to-requirement traceability

| Contract | Requirements / gates |
|----------|----------------------|
| Sign-in handoff | FR-001, FR-002; Gate I |
| Chat (streaming) | FR-003, FR-004, FR-007, FR-008; Gates II, V |
| Conversations | FR-005, FR-006, FR-013 |
| Models | FR-007; Gate V |
| Administration | FR-009, FR-010, FR-011, FR-012; Gates I, II, III |