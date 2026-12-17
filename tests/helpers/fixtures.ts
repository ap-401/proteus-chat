import { randomUUID } from "node:crypto";
import type { Model } from "@/server/models/model";
import type { User } from "@/server/models/user";

export const ORG_A = "org-a";
export const ORG_B = "org-b";

export const TEST_MODELS: Model[] = [
  {
    id: "amazon/nova-pro",
    display_name: "Amazon Nova Pro",
    provider: "bedrock",
    available: true,
    min_role: "user",
  },
  {
    id: "amazon/nova-lite",
    display_name: "Amazon Nova Lite",
    provider: "bedrock",
    available: true,
    min_role: "user",
  },
  {
    id: "anthropic/claude-sonnet-4.5",
    display_name: "Claude Sonnet 4.5",
    provider: "bedrock",
    available: true,
    min_role: "user",
  },
  {
    id: "amazon/titan-text-express",
    display_name: "Amazon Titan Text Express",
    provider: "bedrock",
    available: false,
    min_role: "user",
  },
];

export function makeUser(overrides: Partial<User> = {}): User {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    org_id: ORG_A,
    idp_subject: `idp-${randomUUID()}`,
    email: "user@example.com",
    display_name: "Test User",
    role: "user",
    access_status: "active",
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

export function makeModel(overrides: Partial<Model> = {}): Model {
  return { ...TEST_MODELS[0], ...overrides };
}