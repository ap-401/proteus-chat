import { describe, expect, it } from "vitest";
import { ChatService, type ChatServiceDeps } from "@/server/services/chat-service";
import { AuditService } from "@/server/services/audit-service";
import { InMemoryStore } from "@/server/db/memory-store";
import type { AiGateway } from "@/lib/ai-gateway";
import { makeUser, TEST_MODELS } from "../helpers/fixtures";

function gateway(): AiGateway {
  return {
    async streamChat() {
      return {
        text: "ok",
        modelId: "amazon/nova-pro",
        usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
        toolCalls: [],
        latencyMs: 1,
      };
    },
  };
}

function service(
  limits: { monthlyRequests: number | null; monthlyTokens: number | null },
): { chat: ChatService; store: InMemoryStore; user: ReturnType<typeof makeUser> } {
  const store = new InMemoryStore();
  store.seedModels(TEST_MODELS);
  const user = makeUser({ org_id: "org-a", role: "user" });
  const deps: ChatServiceDeps = {
    store,
    gateway: gateway(),
    audit: new AuditService(store),
    usageLimitsFor: () => limits,
  };
  return { chat: new ChatService(deps), store, user };
}

describe("usage limit preflight", () => {
  it("blocks a new turn when the monthly request limit is reached", async () => {
    const { chat, store, user } = service({ monthlyRequests: 1, monthlyTokens: null });
    const period = new Date().toISOString().slice(0, 7);
    await store.addUsageToPeriod({
      id: "usage-1",
      org_id: user.org_id,
      user_id: user.id,
      conversation_id: "conversation-1",
      message_id: "message-1",
      model_id: "amazon/nova-pro",
      input_tokens: 1,
      output_tokens: 1,
      total_tokens: 2,
      latency_ms: 1,
      period,
      created_at: new Date().toISOString(),
    });

    await expect(
      chat.prepare({
        orgId: user.org_id,
        userId: user.id,
        role: user.role,
        modelId: "amazon/nova-pro",
        message: "Hello",
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "usage_limit_exceeded",
    });
  });

  it("blocks a new turn when the monthly token limit is reached", async () => {
    const { chat, store, user } = service({ monthlyRequests: null, monthlyTokens: 10 });
    const period = new Date().toISOString().slice(0, 7);
    await store.addUsageToPeriod({
      id: "usage-1",
      org_id: user.org_id,
      user_id: user.id,
      conversation_id: "conversation-1",
      message_id: "message-1",
      model_id: "amazon/nova-pro",
      input_tokens: 5,
      output_tokens: 5,
      total_tokens: 10,
      latency_ms: 1,
      period,
      created_at: new Date().toISOString(),
    });

    await expect(
      chat.prepare({
        orgId: user.org_id,
        userId: user.id,
        role: user.role,
        modelId: "amazon/nova-pro",
        message: "Hello",
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "usage_limit_exceeded",
    });
  });

  it("allows a turn when no limits are configured", async () => {
    const { chat, user } = service({ monthlyRequests: null, monthlyTokens: null });
    const prepared = await chat.prepare({
      orgId: user.org_id,
      userId: user.id,
      role: user.role,
      modelId: "amazon/nova-pro",
      message: "Hello",
    });
    expect(prepared.modelId).toBe("amazon/nova-pro");
  });
});