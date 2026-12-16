import type { AuditRecord } from "@/server/models/audit";
import type { BrandConfiguration } from "@/server/models/brand-configuration";
import type { Conversation } from "@/server/models/conversation";
import type { Message } from "@/server/models/message";
import type { Model } from "@/server/models/model";
import type { AccessStatus, User } from "@/server/models/user";

/**
 * Persistence contract for the workspace.
 *
 * Every tenant-scoped operation takes `orgId` explicitly so tenant isolation
 * is enforced at the data-access boundary (Gate I). Implementations exist for
 * Amazon RDS Postgres (system of record) and an in-memory store used by tests.
 */
export interface DataStore {
  // Users
  getUserById(orgId: string, id: string): Promise<User | null>;
  getUserByIdpSubject(orgId: string, idpSubject: string): Promise<User | null>;
  listUsers(orgId: string): Promise<User[]>;
  createUser(user: User): Promise<User>;
  updateUserAccess(orgId: string, id: string, status: AccessStatus): Promise<User | null>;

  // Models (global catalog)
  listAvailableModels(): Promise<Model[]>;
  getModel(id: string): Promise<Model | null>;

  // Conversations
  createConversation(conversation: Conversation): Promise<Conversation>;
  getConversation(orgId: string, id: string): Promise<Conversation | null>;
  listConversations(orgId: string, userId: string): Promise<Conversation[]>;
  updateConversation(
    orgId: string,
    id: string,
    patch: Partial<Pick<Conversation, "title" | "model_id" | "updated_at">>,
  ): Promise<Conversation | null>;

  // Messages
  createMessage(message: Message): Promise<Message>;
  listMessages(orgId: string, conversationId: string): Promise<Message[]>;

  // Brand configuration
  getBrand(orgId: string): Promise<BrandConfiguration | null>;
  upsertBrand(brand: BrandConfiguration): Promise<BrandConfiguration>;

  // Audit
  createAudit(record: AuditRecord): Promise<AuditRecord>;
  listAudit(orgId: string, limit: number): Promise<AuditRecord[]>;
}