import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as listUsers } from "@/app/api/admin/users/route";
import { PATCH as updateUser } from "@/app/api/admin/users/[id]/route";
import { GET as getAudit } from "@/app/api/admin/audit/route";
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

  it("scopes administration to the caller's organization", async () => {
    const response = await getAudit(await requestAs(ctx.mallory, "/api/admin/audit"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.audit).toEqual([]);
  });
});