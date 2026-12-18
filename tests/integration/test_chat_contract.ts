import { beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/chat/route";
import {
  createTestContext,
  jsonRequest,
  readSse,
  requestAs,
  type TestContext,
} from "../helpers/context";

describe("contract: POST /api/chat", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ reply: "Hello there, friend." });
  });

  it("streams an SSE response and persists both messages", async () => {
    const response = await POST(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Hello",
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");

    const events = await readSse(response);
    const tokens = events.filter((e) => e.type === "token").map((e) => e.token);
    expect(tokens.join("")).toBe("Hello there, friend.");

    const done = events.find((e) => e.type === "done");
    expect(done).toBeDefined();
    expect(done?.model_id).toBe("amazon/nova-pro");
    expect(typeof done?.conversation_id).toBe("string");
    expect(done?.usage).toMatchObject({ totalTokens: expect.any(Number) });

    const conversationId = done?.conversation_id as string;
    const messages = await ctx.store.listMessages(ctx.alice.org_id, conversationId);
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ author: "user", content: "Hello", model_id: null });
    expect(messages[1]).toMatchObject({
      author: "assistant",
      content: "Hello there, friend.",
      model_id: "amazon/nova-pro",
    });
  });

  it("rejects unauthenticated requests without workspace content", async () => {
    const response = await POST(
      await jsonRequest(null, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Hello",
      }),
    );
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error.code).toBe("unauthorized");
    expect(JSON.stringify(body)).not.toContain("Hello there");
  });

  it("denies revoked users", async () => {
    const response = await POST(
      await jsonRequest(ctx.revoked, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Hello",
      }),
    );
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe("forbidden");
  });

  it("returns an actionable alternative when a model is unavailable", async () => {
    const response = await POST(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/titan-text-express",
        message: "Hello",
      }),
    );
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error.code).toBe("model_unavailable");
    expect(body.error.message).toContain("Try");
  });

  it("records model_switched when the conversation model changes", async () => {
    const first = await POST(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "First",
      }),
    );
    const firstDone = (await readSse(first)).find((e) => e.type === "done");
    const conversationId = firstDone?.conversation_id as string;

    const second = await POST(
      await jsonRequest(ctx.alice, "/api/chat", {
        conversation_id: conversationId,
        model_id: "anthropic/claude-sonnet-4.5",
        message: "Second",
      }),
    );
    expect(second.status).toBe(200);
    await readSse(second);

    const conversation = await ctx.store.getConversation(ctx.alice.org_id, conversationId);
    expect(conversation?.model_id).toBe("anthropic/claude-sonnet-4.5");

    const audit = await ctx.store.listAudit(ctx.alice.org_id, 20);
    const switchRecord = audit.find((a) => a.action === "model_switched");
    expect(switchRecord).toBeDefined();
    expect(switchRecord?.resource).toContain(conversationId);
  });

  it("does not allow a user to post into another user's conversation", async () => {
    const first = await POST(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Private",
      }),
    );
    const done = (await readSse(first)).find((e) => e.type === "done");
    const conversationId = done?.conversation_id as string;

    const response = await POST(
      await jsonRequest(ctx.bob, "/api/chat", {
        conversation_id: conversationId,
        model_id: "amazon/nova-pro",
        message: "Intrusion",
      }),
    );
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error.code).toBe("not_found");
  });

  it("keeps the user message when the provider fails", async () => {
    const failing = await createTestContext({ failModels: ["amazon/nova-pro"] });
    const response = await POST(
      await jsonRequest(failing.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Persist me",
      }),
    );
    expect(response.status).toBe(200);
    const events = await readSse(response);
    const errorEvent = events.find((e) => e.type === "error");
    expect(errorEvent).toBeDefined();
    expect(errorEvent?.error).toMatchObject({
      code: "internal_error",
      message: "The request could not be completed",
    });
    const conversationId = response.headers.get("x-conversation-id") as string;
    const messages = await failing.store.listMessages(failing.alice.org_id, conversationId);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ author: "user", content: "Persist me" });
  });

  it("rejects requests with a malformed body", async () => {
    const response = await POST(
      await requestAs(ctx.alice, "/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "not json",
      }),
    );
    expect(response.status).toBe(400);
  });
});
