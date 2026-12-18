import { Pool, type QueryResultRow } from "pg";
import { config } from "@/lib/config";
import type { AuditRecord } from "@/server/models/audit";
import type { Attachment } from "@/server/models/attachment";
import type { BrandConfiguration, ThemeTokens } from "@/server/models/brand-configuration";
import type { Conversation } from "@/server/models/conversation";
import type { Message } from "@/server/models/message";
import type { Model } from "@/server/models/model";
import type { AccessStatus, Role, User } from "@/server/models/user";
import type { UsagePeriod, UsageRecord } from "@/server/models/usage";
import type { DataStore } from "./store";
import { databaseSslConfig } from "./ssl";

interface UserRow extends QueryResultRow {
  id: string;
  org_id: string;
  idp_subject: string;
  email: string;
  display_name: string;
  role: Role;
  access_status: AccessStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ConversationRow extends QueryResultRow {
  id: string;
  org_id: string;
  user_id: string;
  title: string | null;
  model_id: string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface MessageRow extends QueryResultRow {
  id: string;
  conversation_id: string;
  org_id: string;
  author: "user" | "assistant";
  content: string;
  model_id: string | null;
  attachments: Message["attachments"] | null;
  created_at: Date | string;
}

interface AttachmentRow extends QueryResultRow {
  id: string;
  org_id: string;
  user_id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  storage_key: string;
  kind: Attachment["kind"];
  created_at: Date | string;
}

interface BrandRow extends QueryResultRow {
  org_id: string;
  workspace_name: string;
  logo_s3_key: string | null;
  theme_tokens: ThemeTokens;
  updated_at: Date | string;
  updated_by: string;
}

interface AuditRow extends QueryResultRow {
  id: string;
  org_id: string;
  actor_id: string;
  action: AuditRecord["action"];
  resource: string | null;
  created_at: Date | string;
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    org_id: row.org_id,
    idp_subject: row.idp_subject,
    email: row.email,
    display_name: row.display_name,
    role: row.role,
    access_status: row.access_status,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    org_id: row.org_id,
    user_id: row.user_id,
    title: row.title,
    model_id: row.model_id,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapMessage(row: MessageRow): Message {
  return {
    id: row.id,
    conversation_id: row.conversation_id,
    org_id: row.org_id,
    author: row.author,
    content: row.content,
    model_id: row.model_id,
    attachments: row.attachments ?? [],
    created_at: iso(row.created_at),
  };
}

function mapAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    org_id: row.org_id,
    user_id: row.user_id,
    file_name: row.file_name,
    content_type: row.content_type,
    size_bytes: Number(row.size_bytes),
    storage_key: row.storage_key,
    kind: row.kind,
    created_at: iso(row.created_at),
  };
}

function mapBrand(row: BrandRow): BrandConfiguration {
  return {
    org_id: row.org_id,
    workspace_name: row.workspace_name,
    logo_s3_key: row.logo_s3_key,
    theme_tokens: row.theme_tokens,
    updated_at: iso(row.updated_at),
    updated_by: row.updated_by,
  };
}

function mapAudit(row: AuditRow): AuditRecord {
  return {
    id: row.id,
    org_id: row.org_id,
    actor_id: row.actor_id,
    action: row.action,
    resource: row.resource,
    created_at: iso(row.created_at),
  };
}

export class PostgresStore implements DataStore {
  constructor(private readonly pool: Pool) {}

  async getUserById(orgId: string, id: string): Promise<User | null> {
    const { rows } = await this.pool.query<UserRow>(
      "SELECT * FROM users WHERE org_id = $1 AND id = $2",
      [orgId, id],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async getUserByIdpSubject(orgId: string, idpSubject: string): Promise<User | null> {
    const { rows } = await this.pool.query<UserRow>(
      "SELECT * FROM users WHERE org_id = $1 AND idp_subject = $2",
      [orgId, idpSubject],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async listUsers(orgId: string): Promise<User[]> {
    const { rows } = await this.pool.query<UserRow>(
      "SELECT * FROM users WHERE org_id = $1 ORDER BY created_at ASC",
      [orgId],
    );
    return rows.map(mapUser);
  }

  async createUser(user: User): Promise<User> {
    const { rows } = await this.pool.query<UserRow>(
      `INSERT INTO users (id, org_id, idp_subject, email, display_name, role, access_status, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        user.id,
        user.org_id,
        user.idp_subject,
        user.email,
        user.display_name,
        user.role,
        user.access_status,
        user.created_at,
        user.updated_at,
      ],
    );
    return mapUser(rows[0]);
  }

  async updateUserAccess(
    orgId: string,
    id: string,
    status: AccessStatus,
  ): Promise<User | null> {
    const { rows } = await this.pool.query<UserRow>(
      `UPDATE users SET access_status = $3, updated_at = now()
       WHERE org_id = $1 AND id = $2 RETURNING *`,
      [orgId, id, status],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async updateUserRole(orgId: string, id: string, role: Role): Promise<User | null> {
    const { rows } = await this.pool.query<UserRow>(
      `UPDATE users SET role = $3, updated_at = now()
       WHERE org_id = $1 AND id = $2 RETURNING *`,
      [orgId, id, role],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async syncUserIdentity(
    orgId: string,
    id: string,
    identity: { email: string; displayName: string; role: Role },
  ): Promise<User | null> {
    const { rows } = await this.pool.query<UserRow>(
      `UPDATE users SET email = $3, display_name = $4, role = $5, updated_at = now()
       WHERE org_id = $1 AND id = $2 RETURNING *`,
      [orgId, id, identity.email, identity.displayName, identity.role],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async listAvailableModels(): Promise<Model[]> {
    const models = await this.listAllModels();
    return models.filter((model) => model.available);
  }

  async listAllModels(): Promise<Model[]> {
    const { rows } = await this.pool.query<QueryResultRow & Model>(
      "SELECT id, display_name, provider, available, min_role FROM models ORDER BY display_name ASC",
    );
    return rows.map((row) => this.mapModel(row));
  }

  async getModel(id: string): Promise<Model | null> {
    const { rows } = await this.pool.query<QueryResultRow & Model>(
      "SELECT id, display_name, provider, available, min_role FROM models WHERE id = $1",
      [id],
    );
    const row = rows[0];
    return row ? this.mapModel(row) : null;
  }

  async upsertModel(model: Model): Promise<Model> {
    const { rows } = await this.pool.query<QueryResultRow & Model>(
      `INSERT INTO models (id, display_name, provider, available, min_role)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         provider = EXCLUDED.provider,
         available = EXCLUDED.available,
         min_role = EXCLUDED.min_role
       RETURNING id, display_name, provider, available, min_role`,
      [model.id, model.display_name, model.provider, model.available, model.min_role],
    );
    return this.mapModel(rows[0]);
  }

  private mapModel(row: QueryResultRow & Model): Model {
    return {
      id: row.id,
      display_name: row.display_name,
      provider: row.provider,
      available: row.available,
      min_role: row.min_role as Model["min_role"],
    };
  }

  async createConversation(conversation: Conversation): Promise<Conversation> {
    const { rows } = await this.pool.query<ConversationRow>(
      `INSERT INTO conversations (id, org_id, user_id, title, model_id, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        conversation.id,
        conversation.org_id,
        conversation.user_id,
        conversation.title,
        conversation.model_id,
        conversation.created_at,
        conversation.updated_at,
      ],
    );
    return mapConversation(rows[0]);
  }

  async getConversation(orgId: string, id: string): Promise<Conversation | null> {
    const { rows } = await this.pool.query<ConversationRow>(
      "SELECT * FROM conversations WHERE org_id = $1 AND id = $2",
      [orgId, id],
    );
    return rows[0] ? mapConversation(rows[0]) : null;
  }

  async listConversations(orgId: string, userId: string): Promise<Conversation[]> {
    const { rows } = await this.pool.query<ConversationRow>(
      `SELECT * FROM conversations WHERE org_id = $1 AND user_id = $2
       ORDER BY updated_at DESC`,
      [orgId, userId],
    );
    return rows.map(mapConversation);
  }

  async updateConversation(
    orgId: string,
    id: string,
    patch: Partial<Pick<Conversation, "title" | "model_id" | "updated_at">>,
  ): Promise<Conversation | null> {
    const sets: string[] = [];
    const values: unknown[] = [orgId, id];
    if (patch.title !== undefined) {
      values.push(patch.title);
      sets.push(`title = $${values.length}`);
    }
    if (patch.model_id !== undefined) {
      values.push(patch.model_id);
      sets.push(`model_id = $${values.length}`);
    }
    values.push(patch.updated_at ?? new Date().toISOString());
    sets.push(`updated_at = $${values.length}`);
    const { rows } = await this.pool.query<ConversationRow>(
      `UPDATE conversations SET ${sets.join(", ")} WHERE org_id = $1 AND id = $2 RETURNING *`,
      values,
    );
    return rows[0] ? mapConversation(rows[0]) : null;
  }

  async createMessage(message: Message): Promise<Message> {
    const { rows } = await this.pool.query<MessageRow>(
      `INSERT INTO messages (id, conversation_id, org_id, author, content, model_id, attachments, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        message.id,
        message.conversation_id,
        message.org_id,
        message.author,
        message.content,
        message.model_id,
        JSON.stringify(message.attachments ?? []),
        message.created_at,
      ],
    );
    return mapMessage(rows[0]);
  }

  async listMessages(orgId: string, conversationId: string): Promise<Message[]> {
    const { rows } = await this.pool.query<MessageRow>(
      `SELECT * FROM messages WHERE org_id = $1 AND conversation_id = $2
       ORDER BY created_at ASC`,
      [orgId, conversationId],
    );
    return rows.map(mapMessage);
  }

  async createAttachment(attachment: Attachment): Promise<Attachment> {
    const { rows } = await this.pool.query<AttachmentRow>(
      `INSERT INTO attachments (
         id, org_id, user_id, file_name, content_type, size_bytes,
         storage_key, kind, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        attachment.id,
        attachment.org_id,
        attachment.user_id,
        attachment.file_name,
        attachment.content_type,
        attachment.size_bytes,
        attachment.storage_key,
        attachment.kind,
        attachment.created_at,
      ],
    );
    return mapAttachment(rows[0]);
  }

  async getAttachment(orgId: string, id: string): Promise<Attachment | null> {
    const { rows } = await this.pool.query<AttachmentRow>(
      "SELECT * FROM attachments WHERE org_id = $1 AND id = $2",
      [orgId, id],
    );
    return rows[0] ? mapAttachment(rows[0]) : null;
  }

  async getBrand(orgId: string): Promise<BrandConfiguration | null> {
    const { rows } = await this.pool.query<BrandRow>(
      "SELECT * FROM brand_configurations WHERE org_id = $1",
      [orgId],
    );
    return rows[0] ? mapBrand(rows[0]) : null;
  }

  async upsertBrand(brand: BrandConfiguration): Promise<BrandConfiguration> {
    const { rows } = await this.pool.query<BrandRow>(
      `INSERT INTO brand_configurations (org_id, workspace_name, logo_s3_key, theme_tokens, updated_at, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (org_id) DO UPDATE SET
         workspace_name = EXCLUDED.workspace_name,
         logo_s3_key = EXCLUDED.logo_s3_key,
         theme_tokens = EXCLUDED.theme_tokens,
         updated_at = EXCLUDED.updated_at,
         updated_by = EXCLUDED.updated_by
       RETURNING *`,
      [
        brand.org_id,
        brand.workspace_name,
        brand.logo_s3_key,
        JSON.stringify(brand.theme_tokens),
        brand.updated_at,
        brand.updated_by,
      ],
    );
    return mapBrand(rows[0]);
  }

  async createAudit(record: AuditRecord): Promise<AuditRecord> {
    const { rows } = await this.pool.query<AuditRow>(
      `INSERT INTO audit_records (id, org_id, actor_id, action, resource, created_at)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [
        record.id,
        record.org_id,
        record.actor_id,
        record.action,
        record.resource,
        record.created_at,
      ],
    );
    return mapAudit(rows[0]);
  }

  async listAudit(orgId: string, limit: number): Promise<AuditRecord[]> {
    const { rows } = await this.pool.query<AuditRow>(
      `SELECT * FROM audit_records WHERE org_id = $1
       ORDER BY created_at DESC LIMIT $2`,
      [orgId, limit],
    );
    return rows.map(mapAudit);
  }

  // ----- AI usage -----

  async createUsage(record: UsageRecord): Promise<UsageRecord> {
    await this.pool.query(
      `INSERT INTO ai_usage (
         id, org_id, user_id, conversation_id, message_id, model_id,
         input_tokens, output_tokens, total_tokens, latency_ms, period, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        record.id,
        record.org_id,
        record.user_id,
        record.conversation_id,
        record.message_id,
        record.model_id,
        record.input_tokens,
        record.output_tokens,
        record.total_tokens,
        record.latency_ms,
        record.period,
        record.created_at,
      ],
    );
    return { ...record };
  }

  async getUsagePeriod(
    orgId: string,
    userId: string,
    period: string,
  ): Promise<UsagePeriod | null> {
    const { rows } = await this.pool.query<UsagePeriod>(
      `SELECT org_id, user_id, period, input_tokens, output_tokens, total_tokens, request_count
       FROM ai_usage_periods WHERE org_id = $1 AND user_id = $2 AND period = $3`,
      [orgId, userId, period],
    );
    return rows[0] ?? null;
  }

  async addUsageToPeriod(record: UsageRecord): Promise<UsagePeriod> {
    const { rows } = await this.pool.query<UsagePeriod>(
      `INSERT INTO ai_usage_periods (
         org_id, user_id, period, input_tokens, output_tokens, total_tokens, request_count
       ) VALUES ($1,$2,$3,$4,$5,$6,1)
       ON CONFLICT (org_id, user_id, period) DO UPDATE SET
         input_tokens = ai_usage_periods.input_tokens + EXCLUDED.input_tokens,
         output_tokens = ai_usage_periods.output_tokens + EXCLUDED.output_tokens,
         total_tokens = ai_usage_periods.total_tokens + EXCLUDED.total_tokens,
         request_count = ai_usage_periods.request_count + 1
       RETURNING org_id, user_id, period, input_tokens, output_tokens, total_tokens, request_count`,
      [
        record.org_id,
        record.user_id,
        record.period,
        record.input_tokens,
        record.output_tokens,
        record.total_tokens,
      ],
    );
    return rows[0];
  }

  async listUsage(orgId: string, period: string, userId?: string): Promise<UsageRecord[]> {
    const { rows } = await this.pool.query<UsageRecord>(
      `SELECT id, org_id, user_id, conversation_id, message_id, model_id,
              input_tokens, output_tokens, total_tokens, latency_ms, period, created_at
       FROM ai_usage
       WHERE org_id = $1 AND period = $2 AND ($3::text IS NULL OR user_id = $3)
       ORDER BY created_at ASC`,
      [orgId, period, userId ?? null],
    );
    return rows;
  }

  async consumeUsage(
    record: UsageRecord,
    limits: { monthlyRequests: number | null; monthlyTokens: number | null },
  ): Promise<UsagePeriod> {
    const current = await this.getUsagePeriod(record.org_id, record.user_id, record.period);
    const requests = (current?.request_count ?? 0) + 1;
    const tokens = (current?.total_tokens ?? 0) + record.total_tokens;
    if (
      (limits.monthlyRequests !== null && requests > limits.monthlyRequests) ||
      (limits.monthlyTokens !== null && tokens > limits.monthlyTokens)
    ) {
      const error = new Error("Monthly usage limit exceeded");
      error.name = "UsageLimitExceeded";
      throw error;
    }
    return this.addUsageToPeriod(record);
  }
}

let singleton: PostgresStore | null = null;

export function getPostgresStore(): PostgresStore {
  if (!singleton) {
    if (!config.DATABASE_URL) {
      throw new Error("DATABASE_URL is not configured");
    }
    const pool = new Pool({
      connectionString: config.DATABASE_URL,
      max: 5,
      ssl: databaseSslConfig(),
    });
    singleton = new PostgresStore(pool);
  }
  return singleton;
}