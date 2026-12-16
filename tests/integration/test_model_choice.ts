import { beforeEach, describe, expect, it } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { GET as listModels } from "@/app/api/models/route";
import {
  createTestContext,
  jsonRequest,
  readSse,
  requestAs,
  type TestContext,
} from "../helpers/context";

describe("journey: model choice and switching", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ reply: "Model response." });
  });

  it("switches models mid-conversation without losing history", async () => {
    const modelsResponse = await listModels(await requestAs(ctx.alice, "/api/models"));
    const models = (await modelsResponse.json()).models as Array<{ id: string }>;
    expect(models.length).toBeGreaterThan(1);

    const firstResponse = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Start on Nova",
      }),
    );
    const firstDone = (await readSse(firstResponse)).find((e) => e.type === "done");
    const conversationId = firstDone?.conversation_id as string;

    const secondResponse = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        conversation_id: conversationId,
        model_id: "amazon/nova-lite",
        message: "Continue on Nova Lite",
      }),
    );
    const secondEvents = await readSse(secondResponse);
    expect(secondEvents.find((e) => e.type === "done")?.model_id).toBe("amazon/nova-lite");

    const conversation = await ctx.store.getConversation(ctx.alice.org_id, conversationId);
    expect(conversation?.model_id).toBe("amazon/nova-lite");

    const messages = await ctx.store.listMessages(ctx.alice.org_id, conversationId);
    expect(messages.map((m) => m.content)).toEqual([
      "Start on Nova",
      "Model response.",
      "Continue on Nova Lite",
      "Model response.",
    ]);
    expect(messages[3].model_id).toBe("amazon/nova-lite");

    const audit = await ctx.store.listAudit(ctx.alice.org_id, 20);
    expect(
      audit.some(
        (a) =>
          a.action === "model_switched" &&
          a.resource?.includes("from:amazon/nova-pro:to:amazon/nova-lite"),
      ),
    ).toBe(true);
  });

  it("does not offer unavailable models", async () => {
    const response = await listModels(await requestAs(ctx.alice, "/api/models"));
    const body = await response.json();
    expect(body.models.map((m: { id: string }) => m.id)).not.toContain(
      "amazon/titan-text-express",
    );
  });
});