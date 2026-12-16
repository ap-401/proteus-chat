import { beforeEach, describe, expect, it } from "vitest";
import { PUT as updateBrand } from "@/app/api/admin/brand/route";
import { GET as getBrand } from "@/app/api/brand/route";
import { GET as getLogo } from "@/app/api/brand/logo/route";
import { NEUTRAL_WORKSPACE_NAME } from "@/server/models/brand-configuration";
import { createTestContext, jsonRequest, requestAs, type TestContext } from "../helpers/context";

describe("contract: PUT /api/admin/brand", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  it("lets an admin apply branding and records an audit entry", async () => {
    const response = await updateBrand(
      await jsonRequest(
        ctx.admin,
        "/api/admin/brand",
        {
          workspace_name: "Acme Workspace",
          theme_tokens: {
            primary_color: "#112233",
            background_color: "#ffffff",
            text_color: "#101010",
            accent_color: "#445566",
          },
        },
        "PUT",
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.fallback).toBe(false);
    expect(body.brand).toMatchObject({
      org_id: ctx.admin.org_id,
      workspace_name: "Acme Workspace",
      theme_tokens: {
        primary_color: "#112233",
        background_color: "#ffffff",
        text_color: "#101010",
        accent_color: "#445566",
      },
    });

    const audit = await ctx.store.listAudit(ctx.admin.org_id, 10);
    expect(audit.some((a) => a.action === "brand_updated" && a.actor_id === ctx.admin.id)).toBe(
      true,
    );
  });

  it("rejects non-admin users", async () => {
    const response = await updateBrand(
      await jsonRequest(
        ctx.alice,
        "/api/admin/brand",
        { workspace_name: "Hacked", theme_tokens: {} },
        "PUT",
      ),
    );
    expect(response.status).toBe(403);
  });

  it("falls back to neutral defaults for invalid or incomplete branding", async () => {
    const response = await updateBrand(
      await jsonRequest(
        ctx.admin,
        "/api/admin/brand",
        {
          workspace_name: "   ",
          theme_tokens: { primary_color: "not-a-color" },
        },
        "PUT",
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.fallback).toBe(true);
    expect(body.brand.workspace_name).toBe(NEUTRAL_WORKSPACE_NAME);
    expect(body.brand.theme_tokens.primary_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("stores a logo in object storage and serves it to the tenant", async () => {
    const logoBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const form = new FormData();
    form.set("workspace_name", "Acme");
    form.set(
      "theme_tokens",
      JSON.stringify({
        primary_color: "#112233",
        background_color: "#ffffff",
        text_color: "#101010",
      }),
    );
    form.set("logo", new File([logoBytes], "logo.png", { type: "image/png" }));

    const putResponse = await updateBrand(
      await requestAs(ctx.admin, "/api/admin/brand", { method: "PUT", body: form }),
    );
    expect(putResponse.status).toBe(200);
    const putBody = await putResponse.json();
    expect(putBody.logo_url).toBe("/api/brand/logo");
    expect(putBody.brand.logo_s3_key).toContain(`brands/${ctx.admin.org_id}/`);

    const logoResponse = await getLogo(await requestAs(ctx.alice, "/api/brand/logo"));
    expect(logoResponse.status).toBe(200);
    expect(logoResponse.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await logoResponse.arrayBuffer())).toEqual(logoBytes);
  });
});

describe("contract: GET /api/brand", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  it("returns neutral, vendor-free branding when none is configured", async () => {
    const response = await getBrand(await requestAs(ctx.alice, "/api/brand"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.fallback).toBe(true);
    expect(body.brand.workspace_name).toBe(NEUTRAL_WORKSPACE_NAME);
    expect(JSON.stringify(body).toLowerCase()).not.toContain("proteus");
  });

  it("returns the applied organization brand", async () => {
    await ctx.container.branding.apply(ctx.admin.org_id, ctx.admin.id, {
      workspace_name: "Globex",
      theme_tokens: {
        primary_color: "#010203",
        background_color: "#ffffff",
        text_color: "#111111",
      },
    });
    const response = await getBrand(await requestAs(ctx.alice, "/api/brand"));
    const body = await response.json();
    expect(body.fallback).toBe(false);
    expect(body.brand.workspace_name).toBe("Globex");
  });
});