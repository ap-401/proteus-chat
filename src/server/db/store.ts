import type { AuditRecord } from "@/server/models/audit";
import type { Attachment } from "@/server/models/attachment";
import type { BrandConfiguration } from "@/server/models/brand-configuration";
import type { Conversation } from "@/server/models/conversation";
import type { Message } from "@/server/models/message";
import type { Model } from "@/server/models/model";
import type { AccessStatus, User } from "@/server/models/user";
import type { UsagePeriod, UsageRecord } from "@/server/models/usage";

/**
 * Persistence contract for the workspace.
 *
 * Every tenant-scoped operation takes `orgId` explicitly so tenant isolation
 * is enforced at the data-access boundary (Gate I). Implementations exist for
 * Amazon DynamoDB (serverless system of record), Amazon RDS Postgres (local
 * development), and an in-memory store used by tests.
 */
export interface DataStore {
  // Users
  getUserById(orgId: string, id: string): Promise<User | null>;
  getUserByIdpSubject(orgId: string, idpSubject: string): Promise<User | null>;
  listUsers(orgId: string): Promise<User[]>;
  createUser(user: User): Promise<User>;
  updateUserAccess(orgId: string, id: string, status: AccessStatus): Promise<User | null>;
  updateUserRole(orgId: string, id: string, role: User["role"]): Promise<User | null>;
  syncUserIdentity(
    orgId: string,
    id: string,
    identity: { email: string; displayName: string; role: User["role"] },
  ): Promise<User | null>;

  // Models (global catalog)
  listAvailableModels(): Promise<Model[]>;
  listAllModels(): Promise<Model[]>;
  getModel(id: string): Promise<Model | null>;
  upsertModel(model: Model): Promise<Model>;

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

  // Attachments
  createAttachment(attachment: Attachment): Promise<Attachment>;
  getAttachment(orgId: string, id: string): Promise<Attachment | null>;

  // Brand configuration
  getBrand(orgId: string): Promise<BrandConfiguration | null>;
  upsertBrand(brand: BrandConfiguration): Promise<BrandConfiguration>;

  // Audit
  createAudit(record: AuditRecord): Promise<AuditRecord>;
  listAudit(orgId: string, limit: number): Promise<AuditRecord[]>;

  // AI usage
  createUsage(record: UsageRecord): Promise<UsageRecord>;
  getUsagePeriod(orgId: string, userId: string, period: string): Promise<UsagePeriod | null>;
  /** Atomically add a usage record to the period aggregate. */
  addUsageToPeriod(record: UsageRecord): Promise<UsagePeriod>;
  listUsage(orgId: string, period: string, userId?: string): Promise<UsageRecord[]>;
  /** Atomically add usage and fail when a configured limit would be exceeded. */
  consumeUsage(
    record: UsageRecord,
    limits: { monthlyRequests: number | null; monthlyTokens: number | null },
  ): Promise<UsagePeriod>;
}