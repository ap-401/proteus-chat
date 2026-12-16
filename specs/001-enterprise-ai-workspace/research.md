# Research: Enterprise AI Workspace

Phase 0 output for `/speckit.plan`. Resolves the technical unknowns from the plan's
Technical Context. The Proteus Chat constitution (v1.0.0) already constrains the
application plane (Vercel) and data plane (AWS), so most decisions are confirmed rather
than open; each is recorded here with rationale and alternatives considered.

Format per command: **Decision / Rationale / Alternatives considered.**

---

## D1. Application framework — Next.js (App Router) on Vercel

- **Decision**: Full-stack Next.js (App Router) deployed to Vercel, using Fluid Compute.
- **Rationale**: The constitution's application plane names Next.js for rendering and
  Fluid Compute for active-CPU billing. Next.js unifies frontend and backend in one
  deployable unit, supports streaming responses (required for model output), and runs
  serverless (pay-per-use, scale-to-zero) — satisfying Gate IV.
- **Alternatives considered**: A separate frontend SPA + backend API service (rejected —
  two deployables and a CORS/auth boundary for no benefit at this scope); a non-Next.js
  framework (rejected — conflicts with the constitution).

## D2. AI integration — AI SDK + AI Gateway

- **Decision**: Use the Vercel AI SDK for streaming, tool calls, and the agent loop; route
  all model traffic through the Vercel AI Gateway.
- **Rationale**: The constitution requires model access to flow through a gateway that
  provides routing, failover, and spend attribution (Gate V), and forbids single-provider
  lock-in. The AI SDK is the constitution-named tool for streaming/tools/agent loop.
- **Alternatives considered**: Calling provider SDKs directly (rejected — creates
  provider lock-in and forfeits failover + spend attribution); a self-built routing layer
  (rejected — reinvents AI Gateway, adds cost and maintenance).

## D3. Model provider — Amazon Bedrock behind the gateway

- **Decision**: Amazon Bedrock is the primary model provider, reached through the AI
  Gateway; additional providers may be added behind the same gateway.
- **Rationale**: The constitution's data plane names Bedrock as the model provider and
  keeps it in the customer's cloud. Routing it through the gateway preserves Gate V
  (portability + observability) while honoring data-residency commitments.
- **Alternatives considered**: Non-AWS providers as primary (deferred — the gateway makes
  adding them a configuration change, not a redesign); direct Bedrock calls without the
  gateway (rejected — forfeits failover + spend attribution).

## D4. Data store — Amazon RDS Postgres

- **Decision**: Amazon RDS Postgres as the system of record for users, conversations,
  messages, models, brand configuration, and audit records.
- **Rationale**: The constitution names RDS Postgres as the data plane. The feature's
  entities (User, Conversation, Message, Model, Brand, Audit) are relational with clear
  relationships, which Postgres models well. It stays in the customer's cloud (data
  residency, Gate I).
- **Alternatives considered**: DynamoDB (rejected — relational integrity and audit queries
  favor a relational store here); Aurora Serverless (noted as a possible cost-optimization
  of the same engine, deferred — RDS Postgres is the constitution-named baseline).

## D5. File/artifact storage — Amazon S3

- **Decision**: Amazon S3 for files and artifacts (e.g., brand logos, uploaded assets).
- **Rationale**: The constitution names S3 for files/artifacts in the customer's cloud.
  Object storage is the cost-effective, durable fit for blobs.
- **Alternatives considered**: Storing blobs in the database (rejected — bloats the
  system of record and is cost-inefficient); a non-AWS store (rejected — data residency).

## D6. Identity — enterprise IdP federated to stateless JWT

- **Decision**: Authenticate users against the organization's existing identity provider
  (Okta / Entra / LDAP per the constitution) and issue stateless JWT; no sticky sessions.
- **Rationale**: The constitution's identity constraint. Users should not create separate
  workspace passwords (spec Assumptions). Stateless JWT avoids sticky sessions and fits
  serverless (Gate IV) and the security boundary (Gate I).
- **Alternatives considered**: Workspace-local passwords (rejected — poor UX and weaker
  security posture); server-side session store (rejected — sticky-state conflicts with
  serverless). **Open detail**: which IdP protocol to support first is a customer-specific
  choice; the design supports federation generically so the protocol is a configuration
  concern, not a redesign.

## D7. Real-time transport — streaming HTTP/SSE

- **Decision**: Stream model output over HTTP/SSE. Do not introduce bidirectional
  real-time (e.g., WebSockets / multi-user channels) in the initial build.
- **Rationale**: The constitution specifies streaming HTTP/SSE for model output and states
  that bidirectional real-time requires an explicit design decision. The initial build's
  stories (chat, history, models) are satisfied by one-way streaming.
- **Alternatives considered**: WebSockets (deferred — not needed for the initial build and
  requires an explicit decision per the constitution); polling (rejected — poor streaming UX).

## D8. Testing strategy — Vitest + Playwright + AI-behavior rubrics

- **Decision**: Vitest for unit/integration tests, Playwright for end-to-end tests, plus
  AI-behavior rubrics (tool calls, provider failover, streaming, cost attribution) with a
  regression check before merge.
- **Rationale**: The constitution's Development Workflow requires AI-behavior testing and a
  regression check before merge. Vitest/Playwright are mainstream, fast choices for a
  TypeScript/Next.js project.
- **Alternatives considered**: Jest (viable but slower to configure for modern ESM/Next.js);
  Cypress (viable E2E alternative; Playwright chosen for cross-browser + streaming coverage).

## D9. Persistence & audit boundaries (security/privacy wiring)

- **Decision**: Enforce RBAC and audit logging at the server-service layer; keep secrets
  and PII out of logs, traces, and error messages; retain only the data each feature needs.
- **Rationale**: Gates I and II are non-negotiable. Centralizing RBAC/audit in the
  server-service layer (`src/server/`) makes compliance testable and consistent.
- **Alternatives considered**: Scattering auth/audit checks in route handlers (rejected —
  inconsistent and hard to audit); logging full payloads for debugging (rejected — leaks
  PII/secrets, violates Gate II).

---

## Resolved-unknowns summary

No Technical Context field remains as NEEDS CLARIFICATION. The only genuinely
customer-specific open detail is **which IdP protocol is enabled first** (D6); it is a
configuration choice under a generic federation design and does not block planning.