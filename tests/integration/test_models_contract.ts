import { beforeEach, describe, expect, it } from "vitest";
import { GET as listModels } from "@/app/api/models/route";
import { createTestContext, requestAs, type TestContext } from "../helpers/context";

describe("contract: GET /api/models", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  it("returns available models only", async () => {
    const response = await listModels(await requestAs(ctx.alice, "/api/models"));
    expect(response.status).toBe(200);
    const body = await response.json();
    const ids = body.models.map((m: { id: string }) => m.id);
    expect(ids).toContain("amazon/nova-pro");
    expect(ids).not.toContain("amazon/titan-text-express");
    expect(body.models[0]).not.toHaveProperty("available");
    expect(body.models[0]).toMatchObject({
      id: expect.any(String),
      display_name: expect.any(String),
      provider: "bedrock",
    });
  });

  it("requires authentication", async () => {
    const response = await listModels(await requestAs(null, "/api/models"));
    expect(response.status).toBe(401);
  });
});