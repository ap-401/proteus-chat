import { NotFoundError } from "@/lib/errors";
import type { DataStore } from "@/server/db/store";
import { toPublicUser, type AccessStatus, type User } from "@/server/models/user";
import type { AuditService } from "./audit-service";

/** Administration: access management and audit retrieval (FR-011, FR-012). */
export class AdminService {
  constructor(
    private readonly store: DataStore,
    private readonly audit: AuditService,
  ) {}

  async listUsers(orgId: string): Promise<Array<Omit<User, "idp_subject">>> {
    const users = await this.store.listUsers(orgId);
    return users.map(toPublicUser);
  }

  async setAccessStatus(
    orgId: string,
    actorId: string,
    userId: string,
    status: AccessStatus,
  ): Promise<Omit<User, "idp_subject">> {
    const updated = await this.store.updateUserAccess(orgId, userId, status);
    if (!updated) {
      throw new NotFoundError("Not available");
    }
    await this.audit.record({
      orgId,
      actorId,
      action: status === "active" ? "access_granted" : "access_revoked",
      resource: `user:${updated.id}`,
    });
    return toPublicUser(updated);
  }
}