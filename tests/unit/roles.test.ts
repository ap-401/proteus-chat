import { describe, expect, it } from "vitest";
import {
  COGNITO_GROUPS,
  hasRole,
  isRole,
  roleFromGroups,
  roleLabel,
} from "@/lib/auth/roles";

describe("role/group mapping", () => {
  it("maps each Cognito group to its application role", () => {
    expect(roleFromGroups(["Administrator"])).toBe("admin");
    expect(roleFromGroups(["PowerUser"])).toBe("power_user");
    expect(roleFromGroups(["User"])).toBe("user");
  });

  it("uses explicit precedence when a user belongs to multiple groups", () => {
    expect(roleFromGroups(["User", "PowerUser"])).toBe("power_user");
    expect(roleFromGroups(["User", "PowerUser", "Administrator"])).toBe("admin");
    expect(roleFromGroups(["Unrelated", "User"])).toBe("user");
  });

  it("denies users without a recognized group", () => {
    expect(roleFromGroups([])).toBeNull();
    expect(roleFromGroups(["SomeOtherGroup"])).toBeNull();
  });

  it("exposes stable Cognito group names", () => {
    expect(COGNITO_GROUPS).toEqual({
      admin: "Administrator",
      power_user: "PowerUser",
      user: "User",
    });
  });

  it("enforces role hierarchy", () => {
    expect(hasRole("admin", "admin")).toBe(true);
    expect(hasRole("admin", "power_user")).toBe(true);
    expect(hasRole("admin", "user")).toBe(true);
    expect(hasRole("power_user", "admin")).toBe(false);
    expect(hasRole("power_user", "power_user")).toBe(true);
    expect(hasRole("power_user", "user")).toBe(true);
    expect(hasRole("user", "power_user")).toBe(false);
    expect(hasRole("user", "user")).toBe(true);
  });

  it("validates role values and labels", () => {
    expect(isRole("user")).toBe(true);
    expect(isRole("power_user")).toBe(true);
    expect(isRole("admin")).toBe(true);
    expect(isRole("superuser")).toBe(false);
    expect(isRole(null)).toBe(false);
    expect(roleLabel("power_user")).toBe("Power User");
    expect(roleLabel("admin")).toBe("Administrator");
    expect(roleLabel("user")).toBe("User");
  });
});