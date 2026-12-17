export type AuditAction =
  | "sign_in"
  | "access_granted"
  | "access_revoked"
  | "model_switched"
  | "brand_updated"
  | "model_updated";

/**
 * Security-relevant activity record (FR-012). Deliberately contains no
 * secrets or PII beyond the actor reference and action (Gate II).
 */
export interface AuditRecord {
  id: string;
  org_id: string;
  actor_id: string;
  action: AuditAction;
  resource: string | null;
  created_at: string;
}

export function toPublicAuditRecord(record: AuditRecord): AuditRecord {
  return {
    id: record.id,
    org_id: record.org_id,
    actor_id: record.actor_id,
    action: record.action,
    resource: record.resource,
    created_at: record.created_at,
  };
}