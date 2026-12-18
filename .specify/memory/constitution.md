# Proteus Chat Constitution

Proteus Chat is an enterprise AI workspace: a white-labelable, cloud-native AI
workspace for enterprise customers. These principles govern every feature, plan,
and implementation decision.

## Core Principles

### I. Security & Compliance First (NON-NEGOTIABLE)

Proteus Chat is a security boundary for sensitive enterprise data.

- Every feature MUST enforce data residency, role-based access control (RBAC),
  and audit logging.
- Compliance requirements (e.g., HIPAA, SOC 2) are design constraints that MUST
  be evaluated at each review; they MUST NOT be retrofitted after the fact.

Rationale: an enterprise AI workspace handles regulated data. A security or
compliance failure is business-ending, so these rules are non-negotiable.

### II. Privacy by Design & Data Minimization

User data and AI inputs/outputs are protected and minimized.

- Only what a feature needs MUST be retained; nothing is kept "just in case."
- Customer data MUST NOT be used for training without explicit, documented
  consent.
- Secrets and PII MUST NOT be emitted to logs, traces, or error messages.

Rationale: AI workloads multiply the data-exposure surface. Minimization reduces
breach impact and compliance burden.

### III. White-Label & Brand Integrity

Customer identity and branding are first-class.

- The product MUST be themeable and white-labelable with no forced vendor
  branding.
- Brand, name, and visual identity are configuration, not code forks.

Rationale: the licensing wall (inability to rebrand at scale) is what prompted
this project. White-labeling is a core requirement, not a nicety.

### IV. Cloud-Native & Cost Efficiency

The system is built for cloud-native, serverless operation.

- Pay-per-use, scale-to-zero primitives are preferred over always-on resources.
- Every persistent compute or storage resource MUST justify its cost; idle cost
  is waste.

Rationale: the legacy monolith burned cost 24/7. Cost efficiency is a core
differentiator and a customer requirement.

### V. Model Portability & Observability

Model access is provider-agnostic and observable.

- Model access MUST flow through a gateway that provides routing, failover, and
  spend attribution.
- No single model provider is permitted to lock in the application layer.
- Every AI interaction MUST be observable (cost, latency, run trace) for
  debugging and chargeback.

Rationale: enterprises need model flexibility plus cost and resilience
governance. Observability enables cost attribution and trust.

## Technology & Architecture Constraints

- **Application plane (Vercel):** Next.js for rendering; AI SDK for streaming,
  tools, and the agent loop; AI Gateway for model routing, failover, and spend;
  Workflows for durable background execution when a use case needs it; Fluid
  Compute for active-CPU billing.
- **Data plane (AWS, system of record):** DynamoDB (serverless system of
  record, with RDS Postgres for local/simulated development), S3
  (files/artifacts), and Cognito (identity). These remain in the customer's
  cloud.
- **Boundary:** Vercel owns the application + AI orchestration; AWS owns the
  stored data, identity, and model provider. In this demo, the boundary is
  crossed over TLS to AWS public service endpoints authenticated by short-lived
  Vercel OIDC federation to an IAM role; no AWS resources are made public and
  no static keys are used. Production deployments that require private
  networking use Vercel Secure Compute (VPC peering / static egress IPs) or AWS
  PrivateLink/VPC endpoints; the demo does not claim that topology.
- **Inference path:** Model calls are brokered by Vercel AI Gateway, which
  routes to Amazon Bedrock. Prompts and responses therefore transit Vercel's
  AI Gateway; stored application data stays in AWS. Bedrock provider
  credentials are configured in AI Gateway, not in the runtime IAM role.
- **Identity:** enterprise IdP (Okta / Entra / LDAP) to stateless JWT; no
  sticky sessions.
- **Real-time:** streaming HTTP/SSE for model output. Bidirectional real-time
  (e.g., multi-user channels) requires an explicit design decision.

## Development Workflow & Quality Gates

- **SDD cycle:** specify -> plan -> tasks -> implement, with review gates at
  each stage.
- **AI-behavior testing:** a test set / rubric for tool calls, provider
  failover, streaming, and cost attribution; a regression check runs before
  merge.
- **Compliance review:** every PR/review verifies constitution compliance;
  complexity must be justified.
- **Decision comments:** deliberate architectural decisions are commented in the
  repo.

## Governance

This constitution supersedes all other development practices for Proteus Chat.

**Amendment procedure:** amendments require documented rationale, approval, and
a migration plan for existing work. Amend by updating this file and bumping the
version per the versioning policy below.

**Versioning policy:** this constitution follows semantic versioning. MAJOR:
backward-incompatible governance/principle removals or redefinitions. MINOR: new
principle/section added or materially expanded guidance. PATCH: clarifications,
wording, typo fixes, and non-semantic refinements.

**Compliance review:** all PRs and reviews MUST verify compliance with this
constitution. Deviations require an explicit, documented waiver. Complexity must
be justified. Use this file for runtime development guidance.

**Version**: 1.0.0 | **Ratified**: 2026-12-13 | **Last Amended**: 2026-12-13