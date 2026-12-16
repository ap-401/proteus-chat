import { beforeEach, describe, expect, it } from "vitest";
import { PATCH as updateUser } from "@/app/api/admin/users/[id]/route";
import { GET as getAudit } from "@/app/api/admin/audit/route";
import { GET as listConversations } from "@/app/api/conversations/route";
import {
  createTestContext,
  jsonRequest,
  paramsFor,
  requestAs,
  type TestContext,
} from "../helpers/context";

describe("journey: administration and audit", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  it("revokes access, denies the user, and exposes the audit trail to admins only", async () => {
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

    // The revoked user is immediately denied (stateless JWT, live access check).
    const denied = await listConversations(await requestAs(ctx.bob, "/api/conversations"));
    expect(denied.status).toBe(403);

    const auditResponse = await getAudit(await requestAs(ctx.admin, "/api/admin/audit"));
    expect(auditResponse.status).toBe(200);
    const body = await auditResponse.json();
    const revokedRecord = body.audit.find(
      (a: { action: string }) => a.action === "access_revoked",
    );
    expect(revokedRecord).toBeDefined();
    expect(revokedRecord.resource).toBe(`user:${ctx.bob.id}`);
    expect(revokedRecord.actor_id).toBe(ctx.admin.id);

    // No secrets or PII beyond the actor reference.
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain(ctx.bob.email);
    expect(serialized).not.toContain(ctx.bob.display_name);
    expect(serialized).not.toContain("idp_subject");

    // A regular user cannot access administration.
    const nonAdmin = await getAudit(await requestAs(ctx.alice, "/api/admin/audit"));
    expect(nonAdmin.status).toBe(403);
  });
});