import { randomUUID } from "node:crypto";
import type { DataStore } from "@/server/db/store";
import type { AuditAction, AuditRecord } from "@/server/models/audit";

export interface RecordAuditInput {
  orgId: string;
  actorId: string;
  action: AuditAction;
  resource?: string | null;
}

/** Centralized audit recording (Gate I, FR-012). */
export class AuditService {
  constructor(private readonly store: DataStore) {}

  async record(input: RecordAuditInput): Promise<AuditRecord> {
    return this.store.createAudit({
      id: randomUUID(),
      org_id: input.orgId,
      actor_id: input.actorId,
      action: input.action,
      resource: input.resource ?? null,
      created_at: new Date().toISOString(),
    });
  }

  async list(orgId: string, limit = 100): Promise<AuditRecord[]> {
    const bounded = Math.min(Math.max(limit, 1), 500);
    return this.store.listAudit(orgId, bounded);
  }
}