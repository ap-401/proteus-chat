import { ForbiddenError } from "@/lib/errors";
import { hasRole, isRole, roleFromGroups, type Role } from "@/lib/auth/roles";

export type { Role } from "@/lib/auth/roles";
export { hasRole, isRole, roleFromGroups };

export type AccessStatus = "active" | "revoked";

/**
 * Enterprise employee. Identity is sourced from the organization's IdP;
 * no workspace-local password is stored (Gate I, spec Assumptions).
 */
export interface User {
  id: string;
  org_id: string;
  idp_subject: string;
  email: string;
  display_name: string;
  role: Role;
  access_status: AccessStatus;
  created_at: string;
  updated_at: string;
}

export function isUserActive(user: User): boolean {
  return user.access_status === "active";
}

export function isAdmin(user: User): boolean {
  return user.role === "admin";
}

/** FR-001/FR-002: revoked or unknown users must not reach the workspace. */
export function assertUserActive(user: User | null): asserts user is User {
  if (!user) {
    throw new ForbiddenError("Your account is not provisioned for this workspace");
  }
  if (!isUserActive(user)) {
    throw new ForbiddenError("Your access has been revoked");
  }
}

/** Public projection used by APIs (never exposes the IdP subject). */
export function toPublicUser(user: User): Omit<User, "idp_subject"> {
  const rest: Partial<User> = { ...user };
  delete rest.idp_subject;
  return rest as Omit<User, "idp_subject">;
}