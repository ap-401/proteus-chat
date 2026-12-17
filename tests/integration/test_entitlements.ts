import { beforeEach, describe, expect, it } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { GET as listModels } from "@/app/api/models/route";
import { createTestContext, jsonRequest, readSse, requestAs, type TestContext } from "../helpers/context";

describe("role-based model entitlements", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ reply: "Entitled response." });
    const premium = await ctx.store.getModel("anthropic/claude-sonnet-4.5");
    if (premium) {
      await ctx.store.upsertModel({ ...premium, min_role: "power_user" });
    }
  });

  it("hides models above the caller's role", async () => {
    const response = await listModels(await requestAs(ctx.alice, "/api/models"));
    const body = await response.json();
    const ids = body.models.map((model: { id: string }) => model.id);
    expect(ids).not.toContain("anthropic/claude-sonnet-4.5");
    expect(ids).toContain("amazon/nova-pro");
  });

  it("offers premium models to power users", async () => {
    const response = await listModels(await requestAs(ctx.powerUser, "/api/models"));
    const body = await response.json();
    const ids = body.models.map((model: { id: string }) => model.id);
    expect(ids).toContain("anthropic/claude-sonnet-4.5");
  });

  it("rejects a restricted model in chat even when submitted directly", async () => {
    const response = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "anthropic/claude-sonnet-4.5",
        message: "Use the premium model",
      }),
    );
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error.code).toBe("model_unavailable");
    expect(JSON.stringify(body)).not.toContain("Claude Sonnet 4.5 (anthropic/claude-sonnet-4.5)");
  });

  it("allows a power user to chat with a premium model", async () => {
    const response = await chat(
      await jsonRequest(ctx.powerUser, "/api/chat", {
        model_id: "anthropic/claude-sonnet-4.5",
        message: "Use the premium model",
      }),
    );
    expect(response.status).toBe(200);
    const events = await readSse(response);
    const done = events.find((event) => event.type === "done");
    expect(done?.model_id).toBe("anthropic/claude-sonnet-4.5");
  });

  it("records authoritative usage for the completed turn", async () => {
    const response = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Meter this turn",
      }),
    );
    expect(response.status).toBe(200);
    await readSse(response);

    const period = new Date().toISOString().slice(0, 7);
    const records = await ctx.store.listUsage(ctx.alice.org_id, period);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      user_id: ctx.alice.id,
      model_id: "amazon/nova-pro",
      total_tokens: expect.any(Number),
      input_tokens: expect.any(Number),
      output_tokens: expect.any(Number),
    });
    const aggregate = await ctx.store.getUsagePeriod(ctx.alice.org_id, ctx.alice.id, period);
    expect(aggregate).toMatchObject({ request_count: 1 });
    expect(aggregate?.total_tokens).toBe(records[0].total_tokens);
  });
});