import { randomUUID } from "node:crypto";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { getIdentityDirectory, type IdentityDirectory } from "@/lib/auth/directory";
import { COGNITO_GROUPS, isRole, type Role } from "@/lib/auth/roles";
import type { DataStore } from "@/server/db/store";
import { toPublicUser, type AccessStatus, type User } from "@/server/models/user";
import type { Model } from "@/server/models/model";
import type { AuditService } from "./audit-service";

/** Administration: access management, identity, and audit retrieval (FR-011, FR-012). */
export class AdminService {
  constructor(
    private readonly store: DataStore,
    private readonly audit: AuditService,
    private readonly directory: IdentityDirectory = getIdentityDirectory(),
  ) {}

  async listUsers(orgId: string): Promise<Array<Omit<User, "idp_subject">>> {
    const users = await this.store.listUsers(orgId);
    return users.map(toPublicUser);
  }

  async createUser(
    orgId: string,
    actorId: string,
    input: { email: string; displayName: string; role: Role },
  ): Promise<Omit<User, "idp_subject">> {
    if (!isRole(input.role)) throw new ValidationError("Invalid role");
    const email = input.email.trim().toLowerCase();
    if (!email.includes("@")) throw new ValidationError("A valid email is required");

    const existing = await this.store.listUsers(orgId);
    if (existing.some((user) => user.email.toLowerCase() === email)) {
      throw new ConflictError("A user with that email already exists", "user_exists");
    }

    const directoryUser = await this.directory.createUser({
      email,
      displayName: input.displayName.trim() || email,
      role: input.role,
    });
    const now = new Date().toISOString();
    const user: User = {
      id: randomUUID(),
      org_id: orgId,
      idp_subject: directoryUser.subject,
      email: directoryUser.email || email,
      display_name: directoryUser.displayName || input.displayName.trim() || email,
      role: input.role,
      access_status: "active",
      created_at: now,
      updated_at: now,
    };
    await this.store.createUser(user);
    await this.audit.record({
      orgId,
      actorId,
      action: "access_granted",
      resource: `user:${user.id}`,
    });
    return toPublicUser(user);
  }

  async setAccessStatus(
    orgId: string,
    actorId: string,
    userId: string,
    status: AccessStatus,
  ): Promise<Omit<User, "idp_subject">> {
    const existing = await this.store.getUserById(orgId, userId);
    if (!existing) throw new NotFoundError("Not available");

    if (status === "revoked" && existing.role === "admin") {
      await this.assertAnotherAdminExists(orgId, userId);
    }

    const updated = await this.store.updateUserAccess(orgId, userId, status);
    if (!updated) throw new NotFoundError("Not available");

    // The local kill switch above takes effect immediately. Cognito is also
    // updated so disabled users cannot start new sessions. If the management
    // API is unavailable the local revocation still protects the application;
    // the failure is surfaced to the caller for retry.
    await this.directory.setEnabled(existing.idp_subject, status === "active");

    await this.audit.record({
      orgId,
      actorId,
      action: status === "active" ? "access_granted" : "access_revoked",
      resource: `user:${updated.id}`,
    });
    return toPublicUser(updated);
  }

  async setUserRole(
    orgId: string,
    actorId: string,
    userId: string,
    role: Role,
  ): Promise<Omit<User, "idp_subject">> {
    if (!isRole(role)) throw new ValidationError("Invalid role");
    const existing = await this.store.getUserById(orgId, userId);
    if (!existing) throw new NotFoundError("Not available");
    if (existing.role === "admin" && role !== "admin") {
      await this.assertAnotherAdminExists(orgId, userId);
    }

    await this.directory.setRole(existing.idp_subject, role);
    const updated = await this.store.updateUserRole(orgId, userId, role);
    if (!updated) throw new NotFoundError("Not available");
    await this.audit.record({
      orgId,
      actorId,
      action: "access_granted",
      resource: `user:${updated.id}:role:${COGNITO_GROUPS[role]}`,
    });
    return toPublicUser(updated);
  }

  private async assertAnotherAdminExists(orgId: string, excludingUserId: string): Promise<void> {
    const users = await this.store.listUsers(orgId);
    const anotherAdmin = users.some(
      (user) =>
        user.id !== excludingUserId && user.role === "admin" && user.access_status === "active",
    );
    if (!anotherAdmin) {
      throw new ConflictError(
        "At least one active administrator must remain",
        "last_administrator",
      );
    }
  }

  // ----- Models -----

  async listModels(): Promise<Model[]> {
    return this.store.listAllModels();
  }

  async upsertModel(input: Model): Promise<Model> {
    if (!input.id.trim()) throw new ValidationError("Model id is required");
    if (!isRole(input.min_role)) throw new ValidationError("Invalid minimum role");
    return this.store.upsertModel({
      id: input.id.trim(),
      display_name: input.display_name.trim() || input.id.trim(),
      provider: input.provider.trim() || "unknown",
      available: Boolean(input.available),
      min_role: input.min_role,
    });
  }
}