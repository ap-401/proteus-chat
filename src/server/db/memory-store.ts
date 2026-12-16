import type { AuditRecord } from "@/server/models/audit";
import type { BrandConfiguration } from "@/server/models/brand-configuration";
import type { Conversation } from "@/server/models/conversation";
import type { Message } from "@/server/models/message";
import type { Model } from "@/server/models/model";
import type { AccessStatus, User } from "@/server/models/user";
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
  private brands = new Map<string, BrandConfiguration>();
  private audits = new Map<string, AuditRecord>();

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

  async listAvailableModels(): Promise<Model[]> {
    return [...this.models.values()]
      .filter((m) => m.available)
      .sort((a, b) => a.display_name.localeCompare(b.display_name))
      .map((m) => ({ ...m }));
  }

  async getModel(id: string): Promise<Model | null> {
    const model = this.models.get(id);
    return model ? { ...model } : null;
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
}