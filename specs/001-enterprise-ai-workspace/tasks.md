---
description: "Task list for Enterprise AI Workspace implementation"
---

# Tasks: Enterprise AI Workspace

**Input**: Design documents from `/specs/001-enterprise-ai-workspace/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: Included at the user's request. Each user story gets a contract test for its
endpoint(s) and an integration test for its journey, written test-first per the Spec Kit
template. The constitution-mandated AI-behavior regression check is retained as a
cross-cutting quality gate in the final phase.

**Organization**: Tasks are grouped by user story to enable independent implementation and
testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US5)
- Exact file paths are included in descriptions

## Path Conventions

Single full-stack Next.js project (App Router), per plan.md: `src/` and `tests/` at the
repository root. `src/app` holds routes/layouts/API endpoints, `src/server` holds models
and services, `src/lib` holds integration/auth/config, `src/styles` holds white-label
theming. Tests live under `tests/integration/` (contract + journey tests).

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and basic structure

- [X] T001 Create project directory structure per plan.md (`src/app`, `src/components`, `src/lib`, `src/server`, `src/styles`, `tests/unit`, `tests/integration`, `tests/e2e`)
- [X] T002 Initialize TypeScript / Next.js (App Router) project with dependencies (Next.js, React, AI SDK, AI Gateway client, Postgres driver, S3 client, test runner) in `package.json`, `tsconfig.json`, `next.config.*`
- [X] T003 [P] Configure linting and formatting (ESLint, Prettier) in `.eslintrc.*` and `.prettierrc`
- [X] T004 [P] Configure environment configuration management (IdP federation, AI Gateway providers, RDS/S3 connections, data-residency region) in `src/lib/config.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 Set up database schema and migrations framework (Postgres) with connection + migration tooling in `src/server/db`
- [X] T006 [P] Implement User model in `src/server/models/user.ts` — per data-model.md: `User.role` (enum: `user` | `admin`) and `User.access_status` (enum: `active` | `revoked`); no workspace-local password is stored
- [X] T007 Implement authentication framework (IdP federation → stateless JWT validation) in `src/lib/auth` (depends on T006)
- [X] T008 Implement RBAC middleware enforcing `role`-based access in `src/server/middleware/rbac.ts` (depends on T007)
- [X] T009 [P] Implement tenant-isolation helper scoping every query by `org_id` in `src/server/tenant.ts`
- [X] T010 [P] Set up AI Gateway integration (model routing + failover client) in `src/lib/ai-gateway.ts`
- [X] T011 [P] Configure error-handling and logging infrastructure that excludes secrets/PII in `src/lib/errors.ts` and `src/lib/logging.ts`
- [X] T012 [P] Implement Audit record model and audit service in `src/server/models/audit.ts` and `src/server/services/audit-service.ts` — per data-model.md: `Audit record.action` (enum/string) and `Audit record.resource` (optional)

**Checkpoint**: Foundation ready — user story implementation can now begin

---

## Phase 3: User Story 1 - Secure Access and First AI Conversation (Priority: P1) 🎯 MVP

**Goal**: Sign in with organization credentials, send a message, and receive a streamed AI response.

**Independent Test**: Sign in with valid credentials → reach the workspace → send a message
→ receive a streamed response; an unauthenticated or revoked user is denied and sees no
workspace content.

### Tests for User Story 1

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T013 [P] [US1] Contract test for the chat (streaming) endpoint `POST /api/chat` (SSE request/response shape + streaming behavior per contracts/api.md) in `tests/integration/test_chat_contract.ts`
- [X] T014 [P] [US1] Integration test for the secure-access + first-conversation journey (sign in → send message → streamed response; unauthenticated/revoked user denied) in `tests/integration/test_first_conversation.ts`

### Implementation for User Story 1

- [X] T015 [P] [US1] Implement Conversation model in `src/server/models/conversation.ts` — per data-model.md: `Conversation.title` (optional), `user_id` ownership, `model_id` reference
- [X] T016 [P] [US1] Implement Message model in `src/server/models/message.ts` — per data-model.md: `Message.author` (enum: `user` | `assistant`) and `Message.model_id` (nullable; set for `assistant` messages)
- [X] T017 [P] [US1] Implement Model model in `src/server/models/model.ts` — per data-model.md: `Model.available` (boolean) gates which models are offered
- [X] T018 [US1] Implement chat service (AI SDK + AI Gateway streaming, persists user/assistant messages) in `src/server/services/chat-service.ts` (depends on T010, T015, T016, T017)
- [X] T019 [US1] Implement streaming chat endpoint (SSE) in `src/app/api/chat/route.ts` (depends on T018)
- [X] T020 [US1] Implement sign-in flow (IdP redirect + callback → JWT; denies `access_status = revoked` users) in `src/app/(auth)` (depends on T006, T007)
- [X] T021 [US1] Wire `sign_in` and `model_switched` audit recording into sign-in and chat in `src/server/services` (depends on T012, T018, T020)

**Checkpoint**: User Story 1 is fully functional and testable independently (MVP)

---

## Phase 4: User Story 2 - Conversation History (Priority: P2)

**Goal**: View past conversations and reopen them with their messages.

**Independent Test**: After a chat, the conversation appears in the history and reopens with
messages in order; a user with no conversations sees an empty state; a user cannot open
another user's conversation.

### Tests for User Story 2

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T022 [P] [US2] Contract test for the conversations endpoints `GET /api/conversations` and `GET /api/conversations/{id}` (per contracts/api.md) in `tests/integration/test_conversations_contract.ts`
- [X] T023 [P] [US2] Integration test for the conversation-history journey (conversation appears in history, reopens with messages in order, empty state, no cross-user access) in `tests/integration/test_conversation_history.ts`

### Implementation for User Story 2

- [X] T024 [US2] Implement conversation-history service (ownership-scoped list + read) in `src/server/services/conversation-service.ts` (depends on T015, T016)
- [X] T025 [P] [US2] Implement conversation-list endpoint in `src/app/api/conversations/route.ts` (depends on T024)
- [X] T026 [P] [US2] Implement conversation-read endpoint in `src/app/api/conversations/[id]/route.ts` (depends on T024)
- [X] T027 [US2] Implement conversation list + reopen UI in `src/app/(workspace)` (depends on T025, T026)

**Checkpoint**: User Stories 1 and 2 both work independently

---

## Phase 5: User Story 3 - Model Choice (Priority: P2)

**Goal**: Choose from available models and switch models without losing history.

**Independent Test**: List available models, start a conversation on one, switch to another,
and send a message — the conversation continues on the new model without losing history;
unavailable models are not offered.

### Tests for User Story 3

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T028 [P] [US3] Contract test for the models endpoint `GET /api/models` (available models only, per contracts/api.md) in `tests/integration/test_models_contract.ts`
- [X] T029 [P] [US3] Integration test for the model-choice journey (list models, switch mid-conversation without losing history, unavailable models hidden) in `tests/integration/test_model_choice.ts`

### Implementation for User Story 3

- [X] T030 [P] [US3] Implement model-list endpoint (available models only) in `src/app/api/models/route.ts` (depends on T017)
- [X] T031 [US3] Implement model-switching logic (update `Conversation.model_id`, preserve history, record `model_switched` audit) in `src/server/services/chat-service.ts` (depends on T018)
- [X] T032 [US3] Implement model-choice and switching UI in `src/components` and `src/app/(workspace)` (depends on T030, T031)

**Checkpoint**: User Stories 1–3 are independently functional

---

## Phase 6: User Story 4 - White-Label Branding (Priority: P3)

**Goal**: An admin applies branding and the workspace displays it with no vendor branding.

**Independent Test**: As an admin, apply a workspace name/logo/colors, then load the
workspace — the organization's brand is displayed and no third-party vendor branding
appears; invalid/incomplete branding falls back to a neutral default.

### Tests for User Story 4

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T033 [P] [US4] Contract test for the admin branding endpoint `PUT /api/admin/brand` (per contracts/api.md) in `tests/integration/test_brand_contract.ts`
- [X] T034 [P] [US4] Integration test for the white-label branding journey (org brand shown, no vendor branding, neutral fallback on invalid branding) in `tests/integration/test_branding.ts`

### Implementation for User Story 4

- [X] T035 [P] [US4] Implement Brand configuration model in `src/server/models/brand-configuration.ts` — per data-model.md: `Brand configuration.logo_s3_key` (optional) and `theme_tokens`
- [X] T036 [US4] Implement branding service (apply branding, S3 logo, neutral fallback) in `src/server/services/branding-service.ts` (depends on T035)
- [X] T037 [P] [US4] Implement admin branding endpoint in `src/app/api/admin/brand/route.ts` (depends on T036)
- [X] T038 [US4] Implement white-label theming and admin branding UI in `src/styles` and `src/app/admin` (depends on T037)

**Checkpoint**: User Stories 1–4 are independently functional

---

## Phase 7: User Story 5 - Administration and Audit (Priority: P3)

**Goal**: An admin manages user access and reviews the audit trail.

**Independent Test**: As an admin, revoke a user's access — the revoked user is denied; the
audit trail shows the `access_revoked` action and is retrievable by admins; audit records
contain no secrets/PII; a non-admin cannot access administration.

### Tests for User Story 5

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T039 [P] [US5] Contract test for the administration endpoints `GET /api/admin/users`, `PATCH /api/admin/users/{id}`, and `GET /api/admin/audit` (per contracts/api.md) in `tests/integration/test_admin_contract.ts`
- [X] T040 [P] [US5] Integration test for the administration + audit journey (revoke access → denied, audit trail shows `access_revoked`, admin-retrievable, no secrets/PII, non-admin blocked) in `tests/integration/test_administration.ts`

### Implementation for User Story 5

- [X] T041 [P] [US5] Implement admin user-management endpoint (grant/revoke access; records `access_granted`/`access_revoked` audit) in `src/app/api/admin/users/route.ts` (depends on T006, T008, T012)
- [X] T042 [P] [US5] Implement audit-trail endpoint (admin-only query) in `src/app/api/admin/audit/route.ts` (depends on T012)
- [X] T043 [US5] Implement admin UI (user management + audit trail) in `src/app/admin` (depends on T041, T042)

**Checkpoint**: All user stories are independently functional

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [X] T044 [P] Run the AI-behavior regression rubric (tool calls, provider failover, streaming, cost attribution) before merge, per constitution quality gates
- [X] T045 [P] Security-hardening review (verify RBAC, tenant isolation, no secrets/PII in logs) across all stories
- [X] T046 [P] Documentation updates in `docs/`
- [X] T047 Run quickstart.md validation (V1–V5 scenarios) end-to-end

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories
- **User Stories (Phases 3–7)**: All depend on Foundational completion
  - US1 (P1) has no story dependencies
  - US2 (P2) integrates with US1 (Conversation, Message) but is independently testable
  - US3 (P2) integrates with US1 (Model) but is independently testable
  - US4 (P3) and US5 (P3) depend only on Foundational (admin auth, User, Audit)
- **Polish (Phase 8)**: Depends on all desired user stories being complete

### User Story Dependencies

- **US1 (P1)**: After Foundational — no dependencies on other stories (MVP)
- **US2 (P2)**: After Foundational + US1 entities; independently testable
- **US3 (P2)**: After Foundational + US1 Model; independently testable
- **US4 (P3)**: After Foundational — independent of US1–US3
- **US5 (P3)**: After Foundational — independent of US1–US4

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Models before services
- Services before endpoints
- Endpoints before UI/integration
- Story complete before moving to the next priority

### Parallel Opportunities

- Setup: T003, T004 run in parallel
- Foundational: T006, T009, T010, T011, T012 run in parallel (after T005)
- Each story: its contract test and integration test run in parallel (distinct files); its
  models run in parallel (distinct files)
- US2: T025, T026 run in parallel (distinct endpoints)
- US5: T041, T042 run in parallel (distinct endpoints)
- Polish: T044, T045, T046 run in parallel

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (distinct files, written first and expected to FAIL):
Task: "Contract test for the chat (streaming) endpoint in tests/integration/test_chat_contract.ts"
Task: "Integration test for the secure-access + first-conversation journey in tests/integration/test_first_conversation.ts"

# Launch all US1 models together (distinct files):
Task: "Implement Conversation model in src/server/models/conversation.ts"
Task: "Implement Message model in src/server/models/message.ts"
Task: "Implement Model model in src/server/models/model.ts"

# Then the chat service → endpoint → sign-in flow (sequential):
Task: "Implement chat service in src/server/services/chat-service.ts"
Task: "Implement streaming chat endpoint in src/app/api/chat/route.ts"
Task: "Implement sign-in flow in src/app/(auth)"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL — blocks all stories)
3. Complete Phase 3: User Story 1 (tests first, then implementation)
4. **STOP and VALIDATE**: Test User Story 1 independently (sign in → chat → streamed response)
5. Deploy/demo if ready

### Incremental Delivery

1. Setup + Foundational → foundation ready
2. Add US1 → test independently → deploy/demo (MVP!)
3. Add US2 → test independently → deploy/demo
4. Add US3 → test independently → deploy/demo
5. Add US4, US5 → test independently → deploy/demo
6. Each story adds value without breaking previous stories

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together
2. Once Foundational is done:
   - Developer A: US1 (then US2, US3 build on it)
   - Developer B: US4 (independent)
   - Developer C: US5 (independent)
3. Stories complete and integrate independently

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps a task to its user story for traceability
- Each user story is independently completable and testable
- Tests are written first and must FAIL before implementation (test-first)
- Constrained fields are cited to `data-model.md` (`Entity.field`) in the implementing task
- Commit after each task or logical group
- Stop at any checkpoint to validate a story independently
- Avoid: vague tasks, same-file conflicts, cross-story dependencies that break independence