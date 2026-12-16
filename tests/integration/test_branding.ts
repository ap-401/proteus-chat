import { beforeEach, describe, expect, it } from "vitest";
import { NEUTRAL_THEME, NEUTRAL_WORKSPACE_NAME } from "@/server/models/brand-configuration";
import { createTestContext, type TestContext } from "../helpers/context";

describe("journey: white-label branding", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  it("applies organization branding without vendor branding", async () => {
    const { brand, fallback } = await ctx.container.branding.apply(
      ctx.admin.org_id,
      ctx.admin.id,
      {
        workspace_name: "Initech",
        theme_tokens: {
          primary_color: "#123456",
          background_color: "#fafafa",
          text_color: "#222222",
        },
      },
    );
    expect(fallback).toBe(false);
    expect(brand.workspace_name).toBe("Initech");

    const effective = await ctx.container.branding.getEffective(ctx.admin.org_id);
    expect(effective.brand.workspace_name).toBe("Initech");
    expect(effective.brand.theme_tokens.primary_color).toBe("#123456");
    expect(JSON.stringify(effective.brand).toLowerCase()).not.toContain("proteus");
  });

  it("uses the neutral default when stored branding is invalid", async () => {
    await ctx.store.upsertBrand({
      org_id: ctx.admin.org_id,
      workspace_name: "",
      logo_s3_key: null,
      theme_tokens: { primary_color: "bad" } as never,
      updated_at: new Date().toISOString(),
      updated_by: ctx.admin.id,
    });
    const effective = await ctx.container.branding.getEffective(ctx.admin.org_id);
    expect(effective.fallback).toBe(true);
    expect(effective.brand.workspace_name).toBe(NEUTRAL_WORKSPACE_NAME);
    expect(effective.brand.theme_tokens).toEqual(NEUTRAL_THEME);
  });

  it("falls back to neutral for invalid admin input", async () => {
    const result = await ctx.container.branding.apply(ctx.admin.org_id, ctx.admin.id, {
      workspace_name: "",
      theme_tokens: null,
    });
    expect(result.fallback).toBe(true);
    expect(result.brand.workspace_name).toBe(NEUTRAL_WORKSPACE_NAME);
  });
});