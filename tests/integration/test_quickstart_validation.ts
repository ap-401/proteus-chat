import { beforeEach, describe, expect, it } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { GET as listConversations } from "@/app/api/conversations/route";
import { GET as readConversation } from "@/app/api/conversations/[id]/route";
import { PUT as updateBrand } from "@/app/api/admin/brand/route";
import { PATCH as updateUser } from "@/app/api/admin/users/[id]/route";
import { GET as getAudit } from "@/app/api/admin/audit/route";
import {
  createTestContext,
  jsonRequest,
  paramsFor,
  readSse,
  requestAs,
  type TestContext,
} from "../helpers/context";

/**
 * quickstart.md validation (T047): V1–V5 end-to-end against the same service
 * and route code used in production, with in-memory infrastructure.
 */
describe("quickstart validation (V1-V5)", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ reply: "Validated response." });
  });

  it("V1: secure access and first conversation", async () => {
    const started = performance.now();
    const response = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Hello",
      }),
    );
    expect(response.status).toBe(200);
    const events = await readSse(response);
    const elapsed = performance.now() - started;

    expect(events.filter((e) => e.type === "token").length).toBeGreaterThan(0);
    expect(events.find((e) => e.type === "done")).toBeDefined();
    // SC-001/SC-002 targets are far above local in-memory execution time.
    expect(elapsed).toBeLessThan(5_000);

    const denied = await chat(
      await jsonRequest(ctx.revoked, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Hello",
      }),
    );
    expect(denied.status).toBe(403);
  });

  it("V2: conversation history", async () => {
    const chatResponse = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "History check",
      }),
    );
    const done = (await readSse(chatResponse)).find((e) => e.type === "done");
    const conversationId = done?.conversation_id as string;

    const list = await (await listConversations(await requestAs(ctx.alice, "/api/conversations"))).json();
    expect(list.conversations[0].id).toBe(conversationId);

    const detail = await (
      await readConversation(
        await requestAs(ctx.alice, `/api/conversations/${conversationId}`),
        paramsFor(conversationId),
      )
    ).json();
    expect(detail.messages.map((m: { author: string }) => m.author)).toEqual([
      "user",
      "assistant",
    ]);

    const empty = await (
      await listConversations(await requestAs(ctx.bob, "/api/conversations"))
    ).json();
    expect(empty.conversations).toEqual([]);
  });

  it("V3: model choice and switching", async () => {
    const first = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "First model",
      }),
    );
    const conversationId = (await readSse(first)).find((e) => e.type === "done")
      ?.conversation_id as string;

    const second = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        conversation_id: conversationId,
        model_id: "amazon/nova-lite",
        message: "Second model",
      }),
    );
    await readSse(second);

    const conversation = await ctx.store.getConversation(ctx.alice.org_id, conversationId);
    expect(conversation?.model_id).toBe("amazon/nova-lite");
    const audit = await ctx.store.listAudit(ctx.alice.org_id, 10);
    expect(audit.some((a) => a.action === "model_switched")).toBe(true);
  });

  it("V4: white-label branding", async () => {
    const response = await updateBrand(
      await jsonRequest(
        ctx.admin,
        "/api/admin/brand",
        {
          workspace_name: "Validated Org",
          theme_tokens: {
            primary_color: "#0b3d91",
            background_color: "#ffffff",
            text_color: "#111827",
          },
        },
        "PUT",
      ),
    );
    expect(response.status).toBe(200);
    const effective = await ctx.container.branding.getEffective(ctx.alice.org_id);
    expect(effective.fallback).toBe(false);
    expect(effective.brand.workspace_name).toBe("Validated Org");
    expect(JSON.stringify(effective.brand).toLowerCase()).not.toContain("proteus");
  });

  it("V5: administration and audit", async () => {
    const revoke = await updateUser(
      await jsonRequest(
        ctx.admin,
        `/api/admin/users/${ctx.bob.id}`,
        { access_status: "revoked" },
        "PATCH",
      ),
      paramsFor(ctx.bob.id),
    );
    expect(revoke.status).toBe(200);

    const denied = await listConversations(await requestAs(ctx.bob, "/api/conversations"));
    expect(denied.status).toBe(403);

    const auditResponse = await getAudit(await requestAs(ctx.admin, "/api/admin/audit"));
    const body = await auditResponse.json();
    expect(body.audit.some((a: { action: string }) => a.action === "access_revoked")).toBe(true);
    expect(JSON.stringify(body)).not.toContain(ctx.bob.email);
  });
});