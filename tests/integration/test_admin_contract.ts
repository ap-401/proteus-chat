import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as listUsers } from "@/app/api/admin/users/route";
import { PATCH as updateUser } from "@/app/api/admin/users/[id]/route";
import { GET as getAudit } from "@/app/api/admin/audit/route";
import { GET as listModels, PUT as upsertModel } from "@/app/api/admin/models/route";
import { GET as getUsage } from "@/app/api/admin/usage/route";
import { POST as createUser } from "@/app/api/admin/users/route";
import {
  createTestContext,
  jsonRequest,
  paramsFor,
  requestAs,
  type TestContext,
} from "../helpers/context";

describe("contract: administration endpoints", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  it("lists users for admins without exposing IdP subjects", async () => {
    const response = await listUsers(await requestAs(ctx.admin, "/api/admin/users"));
    expect(response.status).toBe(200);
    const body = await response.json();
    const ids = body.users.map((u: { id: string }) => u.id);
    expect(ids).toEqual(
      expect.arrayContaining([ctx.alice.id, ctx.admin.id, ctx.bob.id, ctx.revoked.id]),
    );
    expect(ids).not.toContain(ctx.mallory.id);
    expect(body.users[0]).not.toHaveProperty("idp_subject");
  });

  it("blocks non-admin users from administration", async () => {
    const usersResponse = await listUsers(await requestAs(ctx.alice, "/api/admin/users"));
    expect(usersResponse.status).toBe(403);
    const auditResponse = await getAudit(await requestAs(ctx.alice, "/api/admin/audit"));
    expect(auditResponse.status).toBe(403);
  });

  it("grants and revokes access with audit records", async () => {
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
    const revokedBody = await revoke.json();
    expect(revokedBody.user).toMatchObject({ id: ctx.bob.id, access_status: "revoked" });

    const grant = await updateUser(
      await jsonRequest(
        ctx.admin,
        `/api/admin/users/${ctx.bob.id}`,
        { access_status: "active" },
        "PATCH",
      ),
      paramsFor(ctx.bob.id),
    );
    expect(grant.status).toBe(200);
    expect((await grant.json()).user.access_status).toBe("active");

    const audit = await ctx.store.listAudit(ctx.admin.org_id, 20);
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(["access_revoked", "access_granted"]),
    );
    const revokedRecord = audit.find((a) => a.action === "access_revoked");
    expect(revokedRecord).toMatchObject({
      actor_id: ctx.admin.id,
      resource: `user:${ctx.bob.id}`,
    });
  });

  it("rejects an invalid access_status", async () => {
    const response = await updateUser(
      await jsonRequest(
        ctx.admin,
        `/api/admin/users/${ctx.bob.id}`,
        { access_status: "suspended" },
        "PATCH",
      ),
      paramsFor(ctx.bob.id),
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("invalid_request");
  });

  it("returns not-available for an unknown user id", async () => {
    const response = await updateUser(
      await jsonRequest(
        ctx.admin,
        `/api/admin/users/${randomUUID()}`,
        { access_status: "revoked" },
        "PATCH",
      ),
      paramsFor(randomUUID()),
    );
    expect(response.status).toBe(404);
  });

  it("returns audit records newest-first with only safe fields", async () => {
    await ctx.container.audit.record({
      orgId: ctx.admin.org_id,
      actorId: ctx.admin.id,
      action: "sign_in",
      resource: `user:${ctx.admin.id}`,
    });
    // Distinct timestamps so newest-first ordering is deterministic.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await ctx.container.audit.record({
      orgId: ctx.admin.org_id,
      actorId: ctx.admin.id,
      action: "brand_updated",
      resource: `brand:${ctx.admin.org_id}`,
    });

    const response = await getAudit(await requestAs(ctx.admin, "/api/admin/audit"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.audit.length).toBeGreaterThanOrEqual(2);
    expect(body.audit[0].action).toBe("brand_updated");
    expect(Object.keys(body.audit[0]).sort()).toEqual(
      ["id", "org_id", "actor_id", "action", "resource", "created_at"].sort(),
    );
  });

  it("creates a user through the directory and assigns a role", async () => {
    const response = await createUser(
      await jsonRequest(ctx.admin, "/api/admin/users", {
        email: "new.power@example.com",
        display_name: "New Power",
        role: "power_user",
      }),
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.user).toMatchObject({
      email: "new.power@example.com",
      display_name: "New Power",
      role: "power_user",
      access_status: "active",
    });
    expect(body.user).not.toHaveProperty("idp_subject");

    const stored = await ctx.store.listUsers(ctx.admin.org_id);
    expect(stored.some((user) => user.email === "new.power@example.com")).toBe(true);
  });

  it("rejects invalid user-creation input", async () => {
    const invalidEmail = await createUser(
      await jsonRequest(ctx.admin, "/api/admin/users", {
        email: "not-an-email",
        display_name: "Bad",
        role: "user",
      }),
    );
    expect(invalidEmail.status).toBe(400);

    const invalidRole = await createUser(
      await jsonRequest(ctx.admin, "/api/admin/users", {
        email: "ok@example.com",
        display_name: "Bad",
        role: "superuser",
      }),
    );
    expect(invalidRole.status).toBe(400);

    const duplicate = await createUser(
      await jsonRequest(ctx.admin, "/api/admin/users", {
        email: ctx.alice.email,
        display_name: "Duplicate",
        role: "user",
      }),
    );
    expect(duplicate.status).toBe(409);
  });

  it("changes a user's role and mirrors it locally", async () => {
    const response = await updateUser(
      await jsonRequest(
        ctx.admin,
        `/api/admin/users/${ctx.bob.id}`,
        { role: "power_user" },
        "PATCH",
      ),
      paramsFor(ctx.bob.id),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).user.role).toBe("power_user");
    expect((await ctx.store.getUserById(ctx.admin.org_id, ctx.bob.id))?.role).toBe("power_user");
  });

  it("rejects invalid combined role/access updates", async () => {
    const noFields = await updateUser(
      await jsonRequest(ctx.admin, `/api/admin/users/${ctx.bob.id}`, {}, "PATCH"),
      paramsFor(ctx.bob.id),
    );
    expect(noFields.status).toBe(400);

    const badRole = await updateUser(
      await jsonRequest(
        ctx.admin,
        `/api/admin/users/${ctx.bob.id}`,
        { role: "superuser" },
        "PATCH",
      ),
      paramsFor(ctx.bob.id),
    );
    expect(badRole.status).toBe(400);
  });

  it("prevents removing or disabling the last administrator", async () => {
    const revoke = await updateUser(
      await jsonRequest(
        ctx.admin,
        `/api/admin/users/${ctx.admin.id}`,
        { access_status: "revoked" },
        "PATCH",
      ),
      paramsFor(ctx.admin.id),
    );
    expect(revoke.status).toBe(409);
    const body = await revoke.json();
    expect(body.error.code).toBe("last_administrator");

    const demote = await updateUser(
      await jsonRequest(
        ctx.admin,
        `/api/admin/users/${ctx.admin.id}`,
        { role: "user" },
        "PATCH",
      ),
      paramsFor(ctx.admin.id),
    );
    expect(demote.status).toBe(409);
  });

  it("manages model entitlements", async () => {
    const before = await listModels(await requestAs(ctx.admin, "/api/admin/models"));
    expect(before.status).toBe(200);
    const model = (await before.json()).models.find(
      (entry: { id: string }) => entry.id === "amazon/nova-lite",
    );
    expect(model).toMatchObject({ min_role: "user" });

    const response = await upsertModel(
      await jsonRequest(
        ctx.admin,
        "/api/admin/models",
        { ...model, min_role: "power_user" },
        "PUT",
      ),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).model.min_role).toBe("power_user");

    const invalid = await upsertModel(
      await jsonRequest(
        ctx.admin,
        "/api/admin/models",
        { ...model, min_role: "superuser" },
        "PUT",
      ),
    );
    expect(invalid.status).toBe(400);

    const audit = await ctx.store.listAudit(ctx.admin.org_id, 20);
    expect(audit.some((record) => record.action === "model_updated")).toBe(true);
  });

  it("returns tenant-scoped usage reports", async () => {
    const now = new Date().toISOString();
    await ctx.store.createUsage({
      id: "usage-1",
      org_id: ctx.admin.org_id,
      user_id: ctx.alice.id,
      conversation_id: "conversation-1",
      message_id: "message-1",
      model_id: "amazon/nova-pro",
      input_tokens: 10,
      output_tokens: 20,
      total_tokens: 30,
      latency_ms: 100,
      period: now.slice(0, 7),
      created_at: now,
    });
    await ctx.store.createUsage({
      id: "usage-foreign",
      org_id: ctx.mallory.org_id,
      user_id: ctx.mallory.id,
      conversation_id: "conversation-2",
      message_id: "message-2",
      model_id: "amazon/nova-pro",
      input_tokens: 999,
      output_tokens: 999,
      total_tokens: 1998,
      latency_ms: 1,
      period: now.slice(0, 7),
      created_at: now,
    });

    const response = await getUsage(
      await requestAs(ctx.admin, `/api/admin/usage?period=${now.slice(0, 7)}`),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.period).toBe(now.slice(0, 7));
    expect(body.totals).toMatchObject({ total_tokens: 30, request_count: 1 });
    expect(body.records).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain("usage-foreign");
  });

  it("rejects non-admin access to model and usage administration", async () => {
    expect((await listModels(await requestAs(ctx.alice, "/api/admin/models"))).status).toBe(403);
    expect((await getUsage(await requestAs(ctx.alice, "/api/admin/usage"))).status).toBe(403);
    expect(
      (
        await createUser(
          await jsonRequest(ctx.alice, "/api/admin/users", {
            email: "x@example.com",
            display_name: "X",
            role: "user",
          }),
        )
      ).status,
    ).toBe(403);
  });

  it("scopes administration to the caller's organization", async () => {
    const response = await getAudit(await requestAs(ctx.mallory, "/api/admin/audit"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.audit).toEqual([]);
  });
});