import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as listConversations } from "@/app/api/conversations/route";
import { GET as readConversation } from "@/app/api/conversations/[id]/route";
import {
  createTestContext,
  paramsFor,
  requestAs,
  type TestContext,
} from "../helpers/context";

async function seedConversation(
  ctx: TestContext,
  userId: string,
  title: string,
  updatedAt: string,
): Promise<string> {
  const id = randomUUID();
  await ctx.store.createConversation({
    id,
    org_id: ctx.alice.org_id,
    user_id: userId,
    title,
    model_id: "amazon/nova-pro",
    created_at: updatedAt,
    updated_at: updatedAt,
  });
  return id;
}

describe("contract: GET /api/conversations", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  it("returns only the caller's conversations, newest first", async () => {
    const older = await seedConversation(ctx, ctx.alice.id, "Older", "2026-01-01T00:00:00.000Z");
    const newer = await seedConversation(ctx, ctx.alice.id, "Newer", "2026-02-01T00:00:00.000Z");
    await seedConversation(ctx, ctx.bob.id, "Bob's", "2026-03-01T00:00:00.000Z");

    const response = await listConversations(await requestAs(ctx.alice, "/api/conversations"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.conversations.map((c: { id: string }) => c.id)).toEqual([newer, older]);
    expect(body.conversations[0]).toMatchObject({
      title: "Newer",
      model_id: "amazon/nova-pro",
    });
  });

  it("returns an empty list for a user with no conversations", async () => {
    const response = await listConversations(await requestAs(ctx.bob, "/api/conversations"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ conversations: [] });
  });

  it("rejects unauthenticated requests", async () => {
    const response = await listConversations(await requestAs(null, "/api/conversations"));
    expect(response.status).toBe(401);
  });
});

describe("contract: GET /api/conversations/{id}", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  it("returns the conversation with messages in order", async () => {
    const conversationId = await seedConversation(
      ctx,
      ctx.alice.id,
      "Ordered",
      "2026-01-01T00:00:00.000Z",
    );
    await ctx.store.createMessage({
      id: randomUUID(),
      conversation_id: conversationId,
      org_id: ctx.alice.org_id,
      author: "user",
      content: "First",
      model_id: null,
      created_at: "2026-01-01T00:00:01.000Z",
    });
    await ctx.store.createMessage({
      id: randomUUID(),
      conversation_id: conversationId,
      org_id: ctx.alice.org_id,
      author: "assistant",
      content: "Second",
      model_id: "amazon/nova-pro",
      created_at: "2026-01-01T00:00:02.000Z",
    });

    const response = await readConversation(
      await requestAs(ctx.alice, `/api/conversations/${conversationId}`),
      paramsFor(conversationId),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.messages.map((m: { content: string }) => m.content)).toEqual([
      "First",
      "Second",
    ]);
    expect(body.messages[1].model_id).toBe("amazon/nova-pro");
  });

  it("returns the same not-available response for missing and foreign conversations", async () => {
    const conversationId = await seedConversation(
      ctx,
      ctx.alice.id,
      "Private",
      "2026-01-01T00:00:00.000Z",
    );

    const foreign = await readConversation(
      await requestAs(ctx.bob, `/api/conversations/${conversationId}`),
      paramsFor(conversationId),
    );
    const missing = await readConversation(
      await requestAs(ctx.bob, "/api/conversations/00000000-0000-0000-0000-000000000000"),
      paramsFor("00000000-0000-0000-0000-000000000000"),
    );

    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await foreign.json()).toEqual(await missing.json());
  });
});