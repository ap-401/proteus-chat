import { NotFoundError } from "@/lib/errors";

/**
 * Tenant-isolation helpers (Gate I).
 *
 * Every tenant-scoped query is already scoped by org_id in the DataStore.
 * These helpers add a second, explicit check at the service/route boundary so
 * a cross-org reference is indistinguishable from a missing resource.
 */

export interface TenantContext {
  orgId: string;
}

export function assertSameTenant(
  resourceOrgId: string | null | undefined,
  orgId: string,
): void {
  if (!resourceOrgId || resourceOrgId !== orgId) {
    // Same response for missing and foreign resources: do not leak existence.
    throw new NotFoundError("Not available");
  }
}

export function scopeToTenant<T extends { org_id: string }>(rows: T[], orgId: string): T[] {
  return rows.filter((row) => row.org_id === orgId);
}