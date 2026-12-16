import { beforeEach, describe, expect, it } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { GET as listConversations } from "@/app/api/conversations/route";
import { GET as readConversation } from "@/app/api/conversations/[id]/route";
import {
  createTestContext,
  jsonRequest,
  paramsFor,
  readSse,
  requestAs,
  type TestContext,
} from "../helpers/context";

describe("journey: conversation history", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ reply: "A persisted answer." });
  });

  it("shows a new conversation in history and reopens it with messages in order", async () => {
    const chatResponse = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Remember this",
      }),
    );
    const done = (await readSse(chatResponse)).find((e) => e.type === "done");
    const conversationId = done?.conversation_id as string;

    const listResponse = await listConversations(
      await requestAs(ctx.alice, "/api/conversations"),
    );
    const list = await listResponse.json();
    expect(list.conversations).toHaveLength(1);
    expect(list.conversations[0]).toMatchObject({
      id: conversationId,
      title: "Remember this",
    });

    const detailResponse = await readConversation(
      await requestAs(ctx.alice, `/api/conversations/${conversationId}`),
      paramsFor(conversationId),
    );
    const detail = await detailResponse.json();
    expect(detail.messages.map((m: { author: string }) => m.author)).toEqual([
      "user",
      "assistant",
    ]);
    expect(detail.messages[1].content).toBe("A persisted answer.");
  });

  it("shows an empty history before the first conversation", async () => {
    const response = await listConversations(await requestAs(ctx.bob, "/api/conversations"));
    expect(await response.json()).toEqual({ conversations: [] });
  });
});