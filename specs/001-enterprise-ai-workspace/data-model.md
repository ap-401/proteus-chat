# Data Model: Enterprise AI Workspace

Phase 1 output for `/speckit.plan`. Entities extracted from
[spec.md](./spec.md) (Key Entities) and shaped by the functional requirements and the
Proteus Chat constitution (v1.0.0). Persistence target is Amazon RDS Postgres (system of
record); blobs (e.g., brand logos) live in Amazon S3.

Conventions:
- Every tenant-scoped row carries `org_id` (the customer organization) to enforce the
  data-residency / RBAC boundary (Gate I).
- Timestamps are UTC instants.
- "Authored by reference" fields store the organization's identity-provider subject, not a
  workspace-local password (Gate I, spec Assumptions).

---

## User

An enterprise employee who accesses the workspace. Identity is sourced from the
organization's identity provider.

| Field | Type | Notes |
|-------|------|-------|
| `id` | identifier | Primary key. |
| `org_id` | identifier | Tenant boundary; all queries are scoped by it. |
| `idp_subject` | string | The user's subject at the organization's IdP (external identity reference). |
| `email` | string | Display/contact email; validated as a well-formed address. |
| `display_name` | string | Shown in the workspace and audit trail. |
| `role` | enum | `user` \| `admin`. Determines RBAC (FR-011, FR-013). |
| `access_status` | enum | `active` \| `revoked`. Admin-granted/revoked access (FR-011). |
| `created_at` / `updated_at` | timestamp | — |

**Validation / rules**
- A user MUST NOT reach the workspace unless `idp_subject` authenticates against the
  organization's IdP and `access_status = active` (FR-001, FR-002).
- Only `role = admin` may grant/revoke access or view the audit trail (FR-011, User Story 5).
- No workspace-local password is stored (spec Assumptions).

**State transitions**
- `access_status`: `active` → `revoked` (by an admin); `revoked` → `active` (re-granted by
  an admin). Each transition is recorded as an Audit record.

---

## Conversation

A thread of messages between a user and an AI assistant.

| Field | Type | Notes |
|-------|------|-------|
| `id` | identifier | Primary key. |
| `org_id` | identifier | Tenant boundary. |
| `user_id` | identifier | Owner; FK → User. A user sees only their own conversations. |
| `title` | string (optional) | Human-readable label. |
| `model_id` | identifier | The model currently powering the conversation; FK → Model (FR-007, FR-008). |
| `created_at` / `updated_at` | timestamp | `updated_at` advances as messages are added. |

**Validation / rules**
- Ownership is enforced: a user MUST NOT read or reopen a conversation they do not own
  (FR-013).
- `model_id` MUST reference an available Model (FR-007).

**State transitions**
- Created on first message; `updated_at` advances on each new message.

---

## Message

A single entry within a conversation — a user prompt or an AI response.

| Field | Type | Notes |
|-------|------|-------|
| `id` | identifier | Primary key. |
| `conversation_id` | identifier | FK → Conversation. |
| `org_id` | identifier | Tenant boundary. |
| `author` | enum | `user` \| `assistant`. |
| `content` | text | The prompt or response body. |
| `model_id` | identifier (nullable) | Set for `assistant` messages; FK → Model (observability / chargeback, Gate V). |
| `created_at` | timestamp | — |

**Validation / rules**
- `assistant` messages MUST record `model_id` so every AI interaction is observable
  (Gate V).
- Content is retained only as needed for the conversation (Gate II, FR-015); it is not
  used for training without explicit, documented consent (FR-014).

---

## Model

An available AI model that can power a conversation.

| Field | Type | Notes |
|-------|------|-------|
| `id` | identifier | Primary key. |
| `display_name` | string | Shown to users when choosing a model (FR-007). |
| `provider` | string | e.g. `bedrock`; reached through the AI Gateway (Gate V). |
| `available` | boolean | Availability flag; unavailable models are not offered (FR-007, edge case). |

**Validation / rules**
- Users choose only from models with `available = true` (FR-007).
- All model traffic flows through the AI Gateway (Gate V); no provider is hard-wired into
  the application layer.

---

## Brand configuration

The organization's white-label branding. Brand is configuration, not a code fork
(Gate III, FR-009, FR-010).

| Field | Type | Notes |
|-------|------|-------|
| `org_id` | identifier | One brand per organization; tenant boundary. |
| `workspace_name` | string | The name shown in place of any vendor name. |
| `logo_s3_key` | string (optional) | S3 object key for the logo (Gate: blobs in S3). |
| `theme_tokens` | structured | Colors / visual identity applied at render time. |
| `updated_at` / `updated_by` | timestamp / identifier | Who changed branding (admin). |

**Validation / rules**
- When branding is present, no third-party vendor branding is displayed (FR-010).
- Incomplete/invalid branding falls back to a neutral default (edge case).
- Only `role = admin` may modify branding (User Story 4).

---

## Audit record

A record of security-relevant activity (FR-012, Gate I).

| Field | Type | Notes |
|-------|------|-------|
| `id` | identifier | Primary key. |
| `org_id` | identifier | Tenant boundary. |
| `actor_id` | identifier | FK → User (who acted). |
| `action` | enum/string | e.g. `sign_in`, `access_granted`, `access_revoked`, `model_switched`, `brand_updated`. |
| `resource` | string (optional) | Affected resource reference (e.g., conversation or user id). |
| `created_at` | timestamp | — |

**Validation / rules**
- Audit records MUST capture security-relevant actions and be retrievable by admins
  (FR-012, SC-005).
- Audit records MUST NOT contain secrets or PII beyond the actor reference and action
  (Gate II).

---

## Relationships

```text
Org (implicit tenant boundary: org_id on every row)
 ├── User            1 ─── N Conversation   (owner)
 │     └── referenced by Audit record.actor_id   N ──┬── 1
 ├── Conversation    1 ─── N Message        (thread)
 │     └── Conversation.model_id   N ──┬── 1 Model
 │     └── Message.model_id        N ──┬── 1 Model   (assistant messages)
 ├── Model           1 ──┐
 ├── Brand configuration  1 ── 1 Org
 └── Audit record    N ── 1 User
```

- **User → Conversation**: one-to-many (ownership; enforced for FR-013).
- **Conversation → Message**: one-to-many (thread ordering by `created_at`).
- **Conversation → Model** and **Message → Model**: many-to-one (the powering model).
- **Brand configuration → Org**: one-to-one (white-label identity).
- **Audit record → User**: many-to-one (actor).

## State transitions summary

| Entity | Transition | Trigger |
|--------|-----------|---------|
| User | `active` → `revoked` | Admin revokes access (FR-011) |
| User | `revoked` → `active` | Admin re-grants access (FR-011) |
| Conversation | created → updated | New message added |
| Model | `available` toggled | Availability change (FR-007) |