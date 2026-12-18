import { describe, expect, it } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { toErrorResponse } from "@/lib/errors";
import { describeError, redact } from "@/lib/logging";
import { signSession, verifySession } from "@/lib/auth";
import { createTestContext, jsonRequest, readSse, requestAs } from "../helpers/context";
import { GET as listConversations } from "@/app/api/conversations/route";

describe("security hardening review", () => {
  it("redacts secrets and PII from structured logs", () => {
    const redacted = redact({
      password: "hunter2",
      authorization: "Bearer abc",
      email: "person@example.com",
      content: "sensitive prompt",
      orgId: "org-a",
      nested: { api_key: "key", safe: "value" },
    });
    expect(redacted).toEqual({
      password: "[redacted]",
      authorization: "[redacted]",
      email: "[redacted]",
      content: "[redacted]",
      orgId: "org-a",
      nested: { api_key: "[redacted]", safe: "value" },
    });
  });

  it("does not expose internal details in error responses", async () => {
    const response = toErrorResponse(new Error("connection string postgres://secret@host/db"));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toEqual({
      error: { code: "internal_error", message: "The request could not be completed" },
    });
    expect(JSON.stringify(body)).not.toContain("secret");
  });

  it("keeps provider error diagnostics safe for logs", () => {
    const error = Object.assign(new Error("provider echoed sensitive prompt"), {
      code: "invalid_request_error",
      statusCode: 400,
      url: "https://ai-gateway.vercel.sh/v1/ai/language-model?api_key=secret",
    });
    const described = describeError(error);
    expect(described).toEqual({
      name: "Error",
      code: "invalid_request_error",
      statusCode: 400,
      endpoint: "https://ai-gateway.vercel.sh/v1/ai/language-model",
    });
    expect(JSON.stringify(described)).not.toContain("secret");
    expect(JSON.stringify(described)).not.toContain("sensitive prompt");
  });

  it("rejects forged or tampered session tokens", async () => {
    const ctx = await createTestContext();
    const token = await signSession({
      sub: ctx.alice.id,
      org_id: ctx.alice.org_id,
      role: "user",
      email: ctx.alice.email,
      display_name: ctx.alice.display_name,
    });
    expect(await verifySession(`${token}tampered`)).toBeNull();

    const response = await listConversations(
      await requestAs(null, "/api/conversations", {
        headers: { cookie: `proteus_session=${token}tampered` },
      }),
    );
    expect(response.status).toBe(401);
  });

  it("enforces tenant isolation on chat and history", async () => {
    const ctx = await createTestContext({ reply: "Tenant scoped." });
    const response = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Tenant A data",
      }),
    );
    const events = await readSse(response);
    const text = events
      .filter((e) => e.type === "token")
      .map((e) => e.token)
      .join("");
    expect(text).toBe("Tenant scoped.");

    const foreign = await listConversations(await requestAs(ctx.mallory, "/api/conversations"));
    expect(await foreign.json()).toEqual({ conversations: [] });
  });

  it("does not accept a JWT issued for a different org's user", async () => {
    const ctx = await createTestContext();
    // Mallory's token claims org B; Alice's user id is org A.
    const forged = await signSession({
      sub: ctx.alice.id,
      org_id: "org-b",
      role: "user",
      email: ctx.alice.email,
      display_name: ctx.alice.display_name,
    });
    const response = await listConversations(
      await requestAs(null, "/api/conversations", {
        headers: { cookie: `proteus_session=${forged}` },
      }),
    );
    expect(response.status).toBe(403);
  });
});
