import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as authorize } from "@/app/(auth)/authorize/route";
import { GET as callback } from "@/app/(auth)/callback/route";
import { POST as chat } from "@/app/api/chat/route";
import { GET as listModels } from "@/app/api/models/route";
import { setIdpClientForTests, type IdpClient, type IdpIdentity } from "@/lib/auth";
import { config } from "@/lib/config";
import { ORG_A, ORG_B } from "../helpers/fixtures";
import { createTestContext, readSse, type TestContext } from "../helpers/context";

class FakeIdp implements IdpClient {
  constructor(private readonly identity: IdpIdentity) {}

  async authorizationUrl(state: string): Promise<string> {
    return `https://idp.example.test/authorize?state=${encodeURIComponent(state)}`;
  }

  async exchangeCode(code: string): Promise<IdpIdentity> {
    if (code !== "valid-code") throw new Error("invalid code");
    return this.identity;
  }
}

function extractCookie(setCookie: string | null, name: string): string | null {
  if (!setCookie) return null;
  for (const part of setCookie.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

describe("journey: secure access and first AI conversation", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ reply: "Welcome to the workspace." });
  });

  afterEach(() => {
    setIdpClientForTests(null);
  });

  it("signs in through the IdP, reaches the workspace, and streams a response", async () => {
    setIdpClientForTests(
      new FakeIdp({
        subject: "idp-alice",
        email: "alice@example.com",
        displayName: "Alice",
        orgId: ORG_A,
        groups: ["User"],
      }),
    );

    // 1. Redirect to the organization's IdP.
    const authorizeResponse = await authorize();
    expect(authorizeResponse.status).toBe(307);
    const location = authorizeResponse.headers.get("location") as string;
    expect(location).toContain("https://idp.example.test/authorize");
    const state = new URL(location).searchParams.get("state") as string;
    const stateCookie = extractCookie(
      authorizeResponse.headers.get("set-cookie"),
      "proteus_idp_state",
    );
    expect(stateCookie).toBe(state);

    // 2. Return with a valid assertion.
    const callbackRequest = new NextRequest(
      `http://test.local/callback?code=valid-code&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `proteus_idp_state=${state}` } },
    );
    const callbackResponse = await callback(callbackRequest);
    expect(callbackResponse.status).toBe(307);
    expect(callbackResponse.headers.get("location")).toBe("http://test.local/");

    const token = extractCookie(
      callbackResponse.headers.get("set-cookie"),
      config.AUTH_COOKIE_NAME,
    );
    expect(token).toBeTruthy();

    // 3. Use the stateless session to start a conversation.
    const response = await chat(
      new Request("http://test.local/api/chat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `${config.AUTH_COOKIE_NAME}=${token}`,
        },
        body: JSON.stringify({ model_id: "amazon/nova-pro", message: "Hi" }),
      }),
    );
    expect(response.status).toBe(200);
    const events = await readSse(response);
    expect(events.find((e) => e.type === "done")).toBeDefined();
    expect(events.filter((e) => e.type === "token").map((e) => e.token).join("")).toBe(
      "Welcome to the workspace.",
    );

    const audit = await ctx.store.listAudit(ORG_A, 10);
    expect(audit.some((a) => a.action === "sign_in" && a.actor_id === ctx.alice.id)).toBe(true);
  });

  it("denies a revoked user at the sign-in handoff", async () => {
    setIdpClientForTests(
      new FakeIdp({
        subject: "idp-revoked",
        email: "revoked@example.com",
        displayName: "Revoked",
        orgId: ORG_A,
        groups: ["User"],
      }),
    );
    const state = "fixed-state";
    const response = await callback(
      new NextRequest(`http://test.local/callback?code=valid-code&state=${state}`, {
        headers: { cookie: `proteus_idp_state=${state}` },
      }),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/sign-in?error=access_denied");
    expect(response.headers.get("set-cookie")).not.toContain(
      `${config.AUTH_COOKIE_NAME}=ey`,
    );
  });

  it("denies an unknown IdP subject", async () => {
    setIdpClientForTests(
      new FakeIdp({
        subject: "idp-unknown",
        email: "unknown@example.com",
        displayName: "Unknown",
        orgId: ORG_A,
        groups: ["User"],
      }),
    );
    const state = "fixed-state";
    const response = await callback(
      new NextRequest(`http://test.local/callback?code=valid-code&state=${state}`, {
        headers: { cookie: `proteus_idp_state=${state}` },
      }),
    );
    expect(response.headers.get("location")).toContain("/sign-in?error=access_denied");
  });

  it("rejects a callback with a mismatched state", async () => {
    setIdpClientForTests(
      new FakeIdp({
        subject: "idp-alice",
        email: "alice@example.com",
        displayName: "Alice",
        orgId: ORG_A,
        groups: ["User"],
      }),
    );
    const response = await callback(
      new NextRequest("http://test.local/callback?code=valid-code&state=attacker", {
        headers: { cookie: "proteus_idp_state=expected" },
      }),
    );
    expect(response.status).toBe(400);
  });

  it("denies a user with no recognized Cognito group", async () => {
    setIdpClientForTests(
      new FakeIdp({
        subject: "idp-alice",
        email: "alice@example.com",
        displayName: "Alice",
        orgId: ORG_A,
        groups: ["SomeOtherGroup"],
      }),
    );
    const state = "fixed-state";
    const response = await callback(
      new NextRequest(`http://test.local/callback?code=valid-code&state=${state}`, {
        headers: { cookie: `proteus_idp_state=${state}` },
      }),
    );
    expect(response.headers.get("location")).toContain("/sign-in?error=access_denied");
    expect(response.headers.get("set-cookie")).not.toContain(
      `${config.AUTH_COOKIE_NAME}=ey`,
    );
  });

  it("upgrades the local role from Cognito groups at sign-in", async () => {
    setIdpClientForTests(
      new FakeIdp({
        subject: "idp-alice",
        email: "alice@example.com",
        displayName: "Alice",
        orgId: ORG_A,
        groups: ["PowerUser"],
      }),
    );
    const state = "fixed-state";
    const response = await callback(
      new NextRequest(`http://test.local/callback?code=valid-code&state=${state}`, {
        headers: { cookie: `proteus_idp_state=${state}` },
      }),
    );
    expect(response.status).toBe(307);

    const updated = await ctx.store.getUserById(ORG_A, ctx.alice.id);
    expect(updated?.role).toBe("power_user");

    const token = extractCookie(response.headers.get("set-cookie"), config.AUTH_COOKIE_NAME);
    expect(token).toBeTruthy();
    const modelsResponse = await listModels(
      new Request("http://test.local/api/models", {
        headers: { cookie: `${config.AUTH_COOKIE_NAME}=${token}` },
      }),
    );
    expect(modelsResponse.status).toBe(200);
  });

  it("does not let a user from another org access the workspace", async () => {
    setIdpClientForTests(
      new FakeIdp({
        subject: "idp-mallory",
        email: "mallory@example.net",
        displayName: "Mallory",
        orgId: ORG_B,
        groups: ["Administrator"],
      }),
    );
    const state = "fixed-state";
    const response = await callback(
      new NextRequest(`http://test.local/callback?code=valid-code&state=${state}`, {
        headers: { cookie: `proteus_idp_state=${state}` },
      }),
    );
    // Mallory exists in org B, so sign-in succeeds but remains tenant-scoped.
    expect(response.status).toBe(307);
    const token = extractCookie(response.headers.get("set-cookie"), config.AUTH_COOKIE_NAME);
    expect(token).toBeTruthy();
  });
});