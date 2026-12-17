import { describe, expect, it } from "vitest";
import { requireAdmin, requireMinimumRole, requireRole } from "@/lib/auth/session";
import type { AuthContext } from "@/lib/auth/session";
import { makeUser, ORG_A } from "../helpers/fixtures";

function context(role: "user" | "power_user" | "admin"): AuthContext {
  return {
    user: makeUser({ org_id: ORG_A, role }),
    orgId: ORG_A,
    token: "test-token",
  };
}

describe("RBAC guards", () => {
  it("allows only admins through requireAdmin", () => {
    expect(() => requireAdmin(context("admin"))).not.toThrow();
    expect(() => requireAdmin(context("power_user"))).toThrow(/Administrator/);
    expect(() => requireAdmin(context("user"))).toThrow(/Administrator/);
  });

  it("matches explicit roles", () => {
    expect(() => requireRole(context("power_user"), "admin", "power_user")).not.toThrow();
    expect(() => requireRole(context("user"), "admin", "power_user")).toThrow(/access/);
  });

  it("enforces hierarchy for minimum roles", () => {
    expect(() => requireMinimumRole(context("admin"), "power_user")).not.toThrow();
    expect(() => requireMinimumRole(context("power_user"), "power_user")).not.toThrow();
    expect(() => requireMinimumRole(context("user"), "power_user")).toThrow(/access/);
    expect(() => requireMinimumRole(context("user"), "user")).not.toThrow();
  });
});