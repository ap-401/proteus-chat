import { config } from "@/lib/config";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import type { DataStore } from "@/server/db/store";
import { assertUserActive, isAdmin, type User } from "@/server/models/user";
import { hasRole, type Role } from "./roles";
import { verifySession } from "./jwt";

export interface AuthContext {
  user: User;
  orgId: string;
  token: string;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function extractSessionToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim();
  }
  return readCookie(request, config.AUTH_COOKIE_NAME);
}

/**
 * Authenticate a request via stateless JWT, then enforce that the mapped user
 * still exists, belongs to the same org, and has active access (FR-001/FR-002).
 */
export async function authenticate(request: Request, store: DataStore): Promise<AuthContext> {
  const token = extractSessionToken(request);
  if (!token) throw new UnauthorizedError();
  const claims = await verifySession(token);
  if (!claims) throw new UnauthorizedError("Your session is invalid or has expired");

  const user = await store.getUserById(claims.org_id, claims.sub);
  assertUserActive(user);
  if (user.org_id !== claims.org_id) throw new ForbiddenError();
  return { user, orgId: claims.org_id, token };
}

/** RBAC guard for administration endpoints (FR-011, FR-013). */
export function requireAdmin(context: AuthContext): void {
  if (!isAdmin(context.user)) {
    throw new ForbiddenError("Administrator access is required");
  }
}

/** RBAC guard for a specific set of roles. */
export function requireRole(context: AuthContext, ...roles: Role[]): void {
  if (!roles.includes(context.user.role)) {
    throw new ForbiddenError("You do not have access to this capability");
  }
}

/** RBAC guard using the role hierarchy (admin > power_user > user). */
export function requireMinimumRole(context: AuthContext, required: Role): void {
  if (!hasRole(context.user.role, required)) {
    throw new ForbiddenError("You do not have access to this capability");
  }
}

/** RBAC guard for regular-user surfaces. */
export function requireUser(context: AuthContext): void {
  assertUserActive(context.user);
}