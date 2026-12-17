import { requireAdmin, requireMinimumRole, type AuthContext } from "@/lib/auth";
import type { Role } from "@/lib/auth/roles";

/**
 * RBAC middleware (T008) enforcing role-based access at the route boundary.
 * Regular users are restricted to their own data; admins may administer.
 */
export function enforceAdmin(context: AuthContext): void {
  requireAdmin(context);
}

export function enforceMinimumRole(context: AuthContext, role: Role): void {
  requireMinimumRole(context, role);
}

export function enforceSelfOrAdmin(context: AuthContext, ownerUserId: string): void {
  if (context.user.role === "admin") return;
  if (context.user.id !== ownerUserId) {
    requireAdmin(context); // throws a consistent forbidden error
  }
}