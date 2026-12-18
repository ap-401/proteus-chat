import type { AuditRecord } from "@/server/models/audit";
import type { Attachment } from "@/server/models/attachment";
import type { BrandConfiguration } from "@/server/models/brand-configuration";
import type { Conversation } from "@/server/models/conversation";
import type { Message } from "@/server/models/message";
import type { Model } from "@/server/models/model";
import type { AccessStatus, User } from "@/server/models/user";
import type { UsagePeriod, UsageRecord } from "@/server/models/usage";
import type { DataStore } from "./store";

/**
 * In-memory DataStore used by tests and local dry runs.
 *
 * It mirrors the tenant-scoped contract of the Postgres store so contract and
 * journey tests exercise the same service logic without requiring AWS.
 */
export class InMemoryStore implements DataStore {
  private users = new Map<string, User>();
  private models = new Map<string, Model>();
  private conversations = new Map<string, Conversation>();
  private messages = new Map<string, Message>();
  private attachments = new Map<string, Attachment>();
  private brands = new Map<string, BrandConfiguration>();
  private audits = new Map<string, AuditRecord>();
  private usage = new Map<string, UsageRecord>();
  private usagePeriods = new Map<string, UsagePeriod>();

  seedModels(models: Model[]): void {
    for (const model of models) this.models.set(model.id, { ...model });
  }

  async getUserById(orgId: string, id: string): Promise<User | null> {
    const user = this.users.get(id);
    return user && user.org_id === orgId ? { ...user } : null;
  }

  async getUserByIdpSubject(orgId: string, idpSubject: string): Promise<User | null> {
    for (const user of this.users.values()) {
      if (user.org_id === orgId && user.idp_subject === idpSubject) return { ...user };
    }
    return null;
  }

  async listUsers(orgId: string): Promise<User[]> {
    return [...this.users.values()]
      .filter((u) => u.org_id === orgId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((u) => ({ ...u }));
  }

  async createUser(user: User): Promise<User> {
    this.users.set(user.id, { ...user });
    return { ...user };
  }

  async updateUserAccess(
    orgId: string,
    id: string,
    status: AccessStatus,
  ): Promise<User | null> {
    const user = this.users.get(id);
    if (!user || user.org_id !== orgId) return null;
    const updated: User = {
      ...user,
      access_status: status,
      updated_at: new Date().toISOString(),
    };
    this.users.set(id, updated);
    return { ...updated };
  }

  async updateUserRole(
    orgId: string,
    id: string,
    role: User["role"],
  ): Promise<User | null> {
    const user = this.users.get(id);
    if (!user || user.org_id !== orgId) return null;
    const updated: User = { ...user, role, updated_at: new Date().toISOString() };
    this.users.set(id, updated);
    return { ...updated };
  }

  async syncUserIdentity(
    orgId: string,
    id: string,
    identity: { email: string; displayName: string; role: User["role"] },
  ): Promise<User | null> {
    const user = this.users.get(id);
    if (!user || user.org_id !== orgId) return null;
    const updated: User = {
      ...user,
      email: identity.email,
      display_name: identity.displayName,
      role: identity.role,
      updated_at: new Date().toISOString(),
    };
    this.users.set(id, updated);
    return { ...updated };
  }

  async listAvailableModels(): Promise<Model[]> {
    return [...this.models.values()]
      .filter((m) => m.available)
      .sort((a, b) => a.display_name.localeCompare(b.display_name))
      .map((m) => ({ ...m }));
  }

  async listAllModels(): Promise<Model[]> {
    return [...this.models.values()]
      .sort((a, b) => a.display_name.localeCompare(b.display_name))
      .map((m) => ({ ...m }));
  }

  async getModel(id: string): Promise<Model | null> {
    const model = this.models.get(id);
    return model ? { ...model } : null;
  }

  async upsertModel(model: Model): Promise<Model> {
    this.models.set(model.id, { ...model });
    return { ...model };
  }

  async createConversation(conversation: Conversation): Promise<Conversation> {
    this.conversations.set(conversation.id, { ...conversation });
    return { ...conversation };
  }

  async getConversation(orgId: string, id: string): Promise<Conversation | null> {
    const conversation = this.conversations.get(id);
    return conversation && conversation.org_id === orgId ? { ...conversation } : null;
  }

  async listConversations(orgId: string, userId: string): Promise<Conversation[]> {
    return [...this.conversations.values()]
      .filter((c) => c.org_id === orgId && c.user_id === userId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((c) => ({ ...c }));
  }

  async updateConversation(
    orgId: string,
    id: string,
    patch: Partial<Pick<Conversation, "title" | "model_id" | "updated_at">>,
  ): Promise<Conversation | null> {
    const conversation = this.conversations.get(id);
    if (!conversation || conversation.org_id !== orgId) return null;
    const updated: Conversation = {
      ...conversation,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.model_id !== undefined ? { model_id: patch.model_id } : {}),
      updated_at: patch.updated_at ?? new Date().toISOString(),
    };
    this.conversations.set(id, updated);
    return { ...updated };
  }

  async createMessage(message: Message): Promise<Message> {
    this.messages.set(message.id, { ...message });
    return { ...message };
  }

  async listMessages(orgId: string, conversationId: string): Promise<Message[]> {
    return [...this.messages.values()]
      .filter((m) => m.org_id === orgId && m.conversation_id === conversationId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((m) => ({ ...m }));
  }

  async createAttachment(attachment: Attachment): Promise<Attachment> {
    this.attachments.set(attachment.id, { ...attachment });
    return { ...attachment };
  }

  async getAttachment(orgId: string, id: string): Promise<Attachment | null> {
    const attachment = this.attachments.get(id);
    return attachment && attachment.org_id === orgId ? { ...attachment } : null;
  }

  async getBrand(orgId: string): Promise<BrandConfiguration | null> {
    const brand = this.brands.get(orgId);
    return brand
      ? { ...brand, theme_tokens: { ...brand.theme_tokens } }
      : null;
  }

  async upsertBrand(brand: BrandConfiguration): Promise<BrandConfiguration> {
    this.brands.set(brand.org_id, {
      ...brand,
      theme_tokens: { ...brand.theme_tokens },
    });
    return { ...brand, theme_tokens: { ...brand.theme_tokens } };
  }

  async createAudit(record: AuditRecord): Promise<AuditRecord> {
    this.audits.set(record.id, { ...record });
    return { ...record };
  }

  async listAudit(orgId: string, limit: number): Promise<AuditRecord[]> {
    return [...this.audits.values()]
      .filter((a) => a.org_id === orgId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((a) => ({ ...a }));
  }

  async createUsage(record: UsageRecord): Promise<UsageRecord> {
    this.usage.set(record.id, { ...record });
    return { ...record };
  }

  async getUsagePeriod(
    orgId: string,
    userId: string,
    period: string,
  ): Promise<UsagePeriod | null> {
    const key = `${orgId}|${userId}|${period}`;
    const existing = this.usagePeriods.get(key);
    return existing ? { ...existing } : null;
  }

  async addUsageToPeriod(record: UsageRecord): Promise<UsagePeriod> {
    const key = `${record.org_id}|${record.user_id}|${record.period}`;
    const current = this.usagePeriods.get(key) ?? {
      org_id: record.org_id,
      user_id: record.user_id,
      period: record.period,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      request_count: 0,
    };
    const updated: UsagePeriod = {
      ...current,
      input_tokens: current.input_tokens + record.input_tokens,
      output_tokens: current.output_tokens + record.output_tokens,
      total_tokens: current.total_tokens + record.total_tokens,
      request_count: current.request_count + 1,
    };
    this.usagePeriods.set(key, updated);
    return { ...updated };
  }

  async listUsage(orgId: string, period: string, userId?: string): Promise<UsageRecord[]> {
    return [...this.usage.values()]
      .filter(
        (record) =>
          record.org_id === orgId &&
          record.period === period &&
          (!userId || record.user_id === userId),
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((record) => ({ ...record }));
  }

  async consumeUsage(
    record: UsageRecord,
    limits: { monthlyRequests: number | null; monthlyTokens: number | null },
  ): Promise<UsagePeriod> {
    const current = (await this.getUsagePeriod(record.org_id, record.user_id, record.period)) ?? {
      org_id: record.org_id,
      user_id: record.user_id,
      period: record.period,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      request_count: 0,
    };
    if (
      (limits.monthlyRequests !== null && current.request_count + 1 > limits.monthlyRequests) ||
      (limits.monthlyTokens !== null &&
        current.total_tokens + record.total_tokens > limits.monthlyTokens)
    ) {
      const error = new Error("Monthly usage limit exceeded");
      error.name = "UsageLimitExceeded";
      throw error;
    }
    return this.addUsageToPeriod(record);
  }
}