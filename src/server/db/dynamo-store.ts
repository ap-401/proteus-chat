import { DynamoDBClient, type DynamoDBClientConfig } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { awsSdkCredentials, requireDynamoTable } from "@/lib/aws-credentials";
import { config } from "@/lib/config";
import type { AuditRecord } from "@/server/models/audit";
import type { Attachment } from "@/server/models/attachment";
import type { BrandConfiguration } from "@/server/models/brand-configuration";
import type { Conversation } from "@/server/models/conversation";
import type { Message } from "@/server/models/message";
import type { Model } from "@/server/models/model";
import type { AccessStatus, User } from "@/server/models/user";
import type { UsagePeriod, UsageRecord } from "@/server/models/usage";
import type { DataStore } from "./store";

type Item = Record<string, unknown>;

const MODEL = "MODEL";
const CONVERSATION = "CONVERSATION";
const MESSAGE = "MESSAGE";
const AUDIT = "AUDIT";
const USAGE = "USAGE";

function orgPrefix(orgId: string): string {
  return `ORG#${orgId}`;
}

function userPk(orgId: string, id: string): string {
  return `${orgPrefix(orgId)}#USER#${id}`;
}

function conversationPk(orgId: string, id: string): string {
  return `${orgPrefix(orgId)}#CONVERSATION#${id}`;
}

function conversationSortKey(updatedAt: string, id: string): string {
  return `CONVERSATION#${updatedAt}#${id}`;
}
export class DynamoDbStore implements DataStore {
  private readonly client: DynamoDBDocumentClient;
  private readonly table: string;

  constructor(client?: DynamoDBDocumentClient, table?: string) {
    this.table = table ?? requireDynamoTable();
    if (client) {
      this.client = client;
    } else {
      const options: DynamoDBClientConfig = {
        region: config.AWS_REGION,
        credentials: awsSdkCredentials(),
      };
      this.client = DynamoDBDocumentClient.from(new DynamoDBClient(options), {
        marshallOptions: { removeUndefinedValues: true },
      });
    }
  }

  private async get(pk: string, sk: string, consistent = false): Promise<Item | null> {
    const response = await this.client.send(
      new GetCommand({
        TableName: this.table,
        Key: { pk, sk },
        ConsistentRead: consistent,
      }),
    );
    return (response.Item as Item | undefined) ?? null;
  }

  private async put(item: Item): Promise<void> {
    await this.client.send(new PutCommand({ TableName: this.table, Item: item }));
  }

  private async delete(pk: string, sk: string): Promise<void> {
    await this.client.send(new DeleteCommand({ TableName: this.table, Key: { pk, sk } }));
  }

  private async query(
    keyConditionExpression: string,
    values: Record<string, unknown>,
    options: {
      index?: "GSI1" | "GSI2";
      ascending?: boolean;
      limit?: number;
      beginsWith?: string;
    } = {},
  ): Promise<Item[]> {
    const names: Record<string, string> = {};
    const expressionValues: Record<string, unknown> = { ...values };
    let condition = keyConditionExpression;
    if (options.beginsWith !== undefined) {
      names["#sk"] = options.index === "GSI1" ? "gsi1sk" : options.index === "GSI2" ? "gsi2sk" : "sk";
      expressionValues[":skPrefix"] = options.beginsWith;
      condition += " AND begins_with(#sk, :skPrefix)";
    }
    const expressionAttributeNames = {
      ...names,
      ...(options.index
        ? { ["#pk"]: options.index === "GSI1" ? "gsi1pk" : "gsi2pk" }
        : {}),
    };
    const response = await this.client.send(
      new QueryCommand({
        TableName: this.table,
        IndexName: options.index,
        KeyConditionExpression: condition,
        // DynamoDB rejects an empty ExpressionAttributeNames map. Base-table
        // queries that use neither aliases nor an index must omit the field.
        ...(Object.keys(expressionAttributeNames).length > 0
          ? { ExpressionAttributeNames: expressionAttributeNames }
          : {}),
        ExpressionAttributeValues: expressionValues,
        ScanIndexForward: options.ascending ?? true,
        Limit: options.limit,
      }),
    );
    return (response.Items as Item[] | undefined) ?? [];
  }

  private mapUser(item: Item): User {
    return {
      id: item.id as string,
      org_id: item.org_id as string,
      idp_subject: item.idp_subject as string,
      email: item.email as string,
      display_name: item.display_name as string,
      role: item.role as User["role"],
      access_status: item.access_status as AccessStatus,
      created_at: item.created_at as string,
      updated_at: item.updated_at as string,
    };
  }

  private mapModel(item: Item): Model {
    return {
      id: item.id as string,
      display_name: item.display_name as string,
      provider: item.provider as string,
      available: Boolean(item.available),
      min_role: (item.min_role as Model["min_role"] | undefined) ?? "user",
    };
  }

  private mapConversation(item: Item): Conversation {
    return {
      id: item.id as string,
      org_id: item.org_id as string,
      user_id: item.user_id as string,
      title: (item.title as string | null) ?? null,
      model_id: item.model_id as string,
      created_at: item.created_at as string,
      updated_at: item.updated_at as string,
    };
  }

  private mapMessage(item: Item): Message {
    return {
      id: item.id as string,
      conversation_id: item.conversation_id as string,
      org_id: item.org_id as string,
      author: item.author as Message["author"],
      content: item.content as string,
      model_id: (item.model_id as string | null) ?? null,
      attachments: (item.attachments as Message["attachments"]) ?? [],
      created_at: item.created_at as string,
    };
  }

  private mapAttachment(item: Item): Attachment {
    return {
      id: item.id as string,
      org_id: item.org_id as string,
      user_id: item.user_id as string,
      file_name: item.file_name as string,
      content_type: item.content_type as string,
      size_bytes: Number(item.size_bytes),
      storage_key: item.storage_key as string,
      kind: item.kind as Attachment["kind"],
      created_at: item.created_at as string,
    };
  }

  private mapBrand(item: Item): BrandConfiguration {
    return {
      org_id: item.org_id as string,
      workspace_name: item.workspace_name as string,
      logo_s3_key: (item.logo_s3_key as string | null) ?? null,
      theme_tokens: item.theme_tokens as BrandConfiguration["theme_tokens"],
      updated_at: item.updated_at as string,
      updated_by: item.updated_by as string,
    };
  }

  private mapAudit(item: Item): AuditRecord {
    return {
      id: item.id as string,
      org_id: item.org_id as string,
      actor_id: item.actor_id as string,
      action: item.action as AuditRecord["action"],
      resource: (item.resource as string | null) ?? null,
      created_at: item.created_at as string,
    };
  }

  private mapUsage(item: Item): UsageRecord {
    return {
      id: item.id as string,
      org_id: item.org_id as string,
      user_id: item.user_id as string,
      conversation_id: item.conversation_id as string,
      message_id: item.message_id as string,
      model_id: item.model_id as string,
      input_tokens: Number(item.input_tokens ?? 0),
      output_tokens: Number(item.output_tokens ?? 0),
      total_tokens: Number(item.total_tokens ?? 0),
      latency_ms: Number(item.latency_ms ?? 0),
      period: item.period as string,
      created_at: item.created_at as string,
    };
  }

  // ----- Users -----

  async getUserById(orgId: string, id: string): Promise<User | null> {
    // Strongly consistent: the local access_status kill switch must be
    // immediate even if a GSI is briefly stale.
    const item = await this.get(userPk(orgId, id), "PROFILE", true);
    return item && item.org_id === orgId ? this.mapUser(item) : null;
  }

  async getUserByIdpSubject(orgId: string, idpSubject: string): Promise<User | null> {
    // A dedicated alias item makes sign-in strongly consistent. The GSI is
    // eventually consistent and must not decide whether a just-provisioned
    // user can sign in.
    const alias = await this.get(orgPrefix(orgId), `IDP#${idpSubject}`, true);
    if (!alias || typeof alias.user_id !== "string") return null;
    return this.getUserById(orgId, alias.user_id);
  }

  async listUsers(orgId: string): Promise<User[]> {
    const items = await this.query(
      "#pk = :pk",
      { ":pk": orgPrefix(orgId) },
      { index: "GSI2", beginsWith: "USER#" },
    );
    return items
      .filter((item) => item.entity === "USER")
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((item) => this.mapUser(item));
  }

  async createUser(user: User): Promise<User> {
    await this.put(this.userItem(user));
    await this.put(this.idpAliasItem(user));
    return { ...user };
  }

  private idpAliasItem(user: User): Item {
    return {
      pk: orgPrefix(user.org_id),
      sk: `IDP#${user.idp_subject}`,
      entity: "IDP_ALIAS",
      org_id: user.org_id,
      user_id: user.id,
      idp_subject: user.idp_subject,
    };
  }

  async updateUserAccess(
    orgId: string,
    id: string,
    status: AccessStatus,
  ): Promise<User | null> {
    const existing = await this.getUserById(orgId, id);
    if (!existing) return null;
    const updated: User = {
      ...existing,
      access_status: status,
      updated_at: new Date().toISOString(),
    };
    await this.put(this.userItem(updated));
    await this.put(this.idpAliasItem(updated));
    return updated;
  }

  async updateUserRole(orgId: string, id: string, role: User["role"]): Promise<User | null> {
    const existing = await this.getUserById(orgId, id);
    if (!existing) return null;
    const updated: User = { ...existing, role, updated_at: new Date().toISOString() };
    await this.put(this.userItem(updated));
    await this.put(this.idpAliasItem(updated));
    return updated;
  }

  async syncUserIdentity(
    orgId: string,
    id: string,
    identity: { email: string; displayName: string; role: User["role"] },
  ): Promise<User | null> {
    const existing = await this.getUserById(orgId, id);
    if (!existing) return null;
    const updated: User = {
      ...existing,
      email: identity.email,
      display_name: identity.displayName,
      role: identity.role,
      updated_at: new Date().toISOString(),
    };
    await this.put(this.userItem(updated));
    await this.put(this.idpAliasItem(updated));
    return updated;
  }

  private userItem(user: User): Item {
    return {
      pk: userPk(user.org_id, user.id),
      sk: "PROFILE",
      entity: "USER",
      ...user,
      gsi2pk: orgPrefix(user.org_id),
      gsi2sk: `USER#${user.created_at}#${user.id}`,
    };
  }

  // ----- Models -----

  async listAvailableModels(): Promise<Model[]> {
    const models = await this.listAllModels();
    return models.filter((model) => model.available).map((model) => ({ ...model }));
  }

  async listAllModels(): Promise<Model[]> {
    const items = await this.query("pk = :pk", { ":pk": "MODELS" });
    return items
      .map((item) => this.mapModel(item))
      .sort((a, b) => a.display_name.localeCompare(b.display_name));
  }

  async getModel(id: string): Promise<Model | null> {
    const item = await this.get("MODELS", `MODEL#${id}`, true);
    return item ? this.mapModel(item) : null;
  }

  async upsertModel(model: Model): Promise<Model> {
    await this.put({ pk: "MODELS", sk: `MODEL#${model.id}`, entity: MODEL, ...model });
    return { ...model };
  }

  // ----- Conversations -----

  async createConversation(conversation: Conversation): Promise<Conversation> {
    await this.put(this.conversationItem(conversation));
    return { ...conversation };
  }

  private conversationItem(conversation: Conversation): Item {
    return {
      pk: conversationPk(conversation.org_id, conversation.id),
      sk: "META",
      entity: CONVERSATION,
      ...conversation,
      gsi1pk: `${orgPrefix(conversation.org_id)}#USER#${conversation.user_id}`,
      gsi1sk: conversationSortKey(conversation.updated_at, conversation.id),
    };
  }

  async getConversation(orgId: string, id: string): Promise<Conversation | null> {
    const item = await this.get(conversationPk(orgId, id), "META", true);
    return item && item.org_id === orgId ? this.mapConversation(item) : null;
  }

  async listConversations(orgId: string, userId: string): Promise<Conversation[]> {
    const items = await this.query(
      "#pk = :pk",
      { ":pk": `${orgPrefix(orgId)}#USER#${userId}` },
      { index: "GSI1", ascending: false, beginsWith: "CONVERSATION#" },
    );
    return items
      .filter((item) => item.entity === CONVERSATION)
      .map((item) => this.mapConversation(item));
  }

  async updateConversation(
    orgId: string,
    id: string,
    patch: Partial<Pick<Conversation, "title" | "model_id" | "updated_at">>,
  ): Promise<Conversation | null> {
    const existing = await this.getConversation(orgId, id);
    if (!existing) return null;
    const updated: Conversation = {
      ...existing,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.model_id !== undefined ? { model_id: patch.model_id } : {}),
      updated_at: patch.updated_at ?? new Date().toISOString(),
    };
    await this.put(this.conversationItem(updated));
    return updated;
  }

  // ----- Messages -----

  async createMessage(message: Message): Promise<Message> {
    await this.put({
      pk: conversationPk(message.org_id, message.conversation_id),
      sk: `MESSAGE#${message.created_at}#${message.id}`,
      entity: MESSAGE,
      ...message,
    });
    return { ...message };
  }

  async listMessages(orgId: string, conversationId: string): Promise<Message[]> {
    const items = await this.query(
      "pk = :pk",
      { ":pk": conversationPk(orgId, conversationId) },
      { ascending: true, beginsWith: "MESSAGE#" },
    );
    return items
      .filter((item) => item.entity === MESSAGE)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((item) => this.mapMessage(item));
  }

  // ----- Attachments -----

  async createAttachment(attachment: Attachment): Promise<Attachment> {
    await this.put({
      pk: orgPrefix(attachment.org_id),
      sk: `ATTACHMENT#${attachment.id}`,
      entity: "ATTACHMENT",
      ...attachment,
    });
    return { ...attachment };
  }

  async getAttachment(orgId: string, id: string): Promise<Attachment | null> {
    const item = await this.get(orgPrefix(orgId), `ATTACHMENT#${id}`, true);
    return item && item.org_id === orgId ? this.mapAttachment(item) : null;
  }

  // ----- Brand -----

  async getBrand(orgId: string): Promise<BrandConfiguration | null> {
    const item = await this.get(orgPrefix(orgId), "BRAND", true);
    return item && item.org_id === orgId ? this.mapBrand(item) : null;
  }

  async upsertBrand(brand: BrandConfiguration): Promise<BrandConfiguration> {
    await this.put({ pk: orgPrefix(brand.org_id), sk: "BRAND", entity: "BRAND", ...brand });
    return { ...brand, theme_tokens: { ...brand.theme_tokens } };
  }

  // ----- Audit -----

  async createAudit(record: AuditRecord): Promise<AuditRecord> {
    await this.put({
      pk: orgPrefix(record.org_id),
      sk: `AUDIT#${record.created_at}#${record.id}`,
      entity: AUDIT,
      ...record,
    });
    return { ...record };
  }

  async listAudit(orgId: string, limit: number): Promise<AuditRecord[]> {
    const items = await this.query(
      "pk = :pk",
      { ":pk": orgPrefix(orgId) },
      { ascending: false, limit, beginsWith: "AUDIT#" },
    );
    return items
      .filter((item) => item.entity === AUDIT)
      .map((item) => this.mapAudit(item))
      .slice(0, limit);
  }

  // ----- Usage -----

  async createUsage(record: UsageRecord): Promise<UsageRecord> {
    await this.put({
      pk: orgPrefix(record.org_id),
      sk: `USAGE#${record.period}#${record.created_at}#${record.id}`,
      entity: USAGE,
      ...record,
      gsi1pk: `${orgPrefix(record.org_id)}#USER#${record.user_id}`,
      gsi1sk: `USAGE#${record.period}#${record.created_at}#${record.id}`,
    });
    return { ...record };
  }

  async getUsagePeriod(
    orgId: string,
    userId: string,
    period: string,
  ): Promise<UsagePeriod | null> {
    const item = await this.get(
      `${orgPrefix(orgId)}#USER#${userId}`,
      `USAGE_PERIOD#${period}`,
      true,
    );
    if (!item) return null;
    return {
      org_id: orgId,
      user_id: userId,
      period,
      input_tokens: Number(item.input_tokens ?? 0),
      output_tokens: Number(item.output_tokens ?? 0),
      total_tokens: Number(item.total_tokens ?? 0),
      request_count: Number(item.request_count ?? 0),
    };
  }

  async addUsageToPeriod(record: UsageRecord): Promise<UsagePeriod> {
    const response = await this.client.send(
      new UpdateCommand({
        TableName: this.table,
        Key: {
          pk: `${orgPrefix(record.org_id)}#USER#${record.user_id}`,
          sk: `USAGE_PERIOD#${record.period}`,
        },
        UpdateExpression:
          "SET org_id = :org, user_id = :user, #period = :period, " +
          "input_tokens = if_not_exists(input_tokens, :zero) + :input, " +
          "output_tokens = if_not_exists(output_tokens, :zero) + :output, " +
          "total_tokens = if_not_exists(total_tokens, :zero) + :total, " +
          "request_count = if_not_exists(request_count, :zero) + :one",
        ExpressionAttributeNames: { "#period": "period" },
        ExpressionAttributeValues: {
          ":org": record.org_id,
          ":user": record.user_id,
          ":period": record.period,
          ":zero": 0,
          ":input": record.input_tokens,
          ":output": record.output_tokens,
          ":total": record.total_tokens,
          ":one": 1,
        },
        ReturnValues: "ALL_NEW",
      }),
    );
    const item = response.Attributes as Item;
    return {
      org_id: record.org_id,
      user_id: record.user_id,
      period: record.period,
      input_tokens: Number(item.input_tokens ?? 0),
      output_tokens: Number(item.output_tokens ?? 0),
      total_tokens: Number(item.total_tokens ?? 0),
      request_count: Number(item.request_count ?? 0),
    };
  }

  async listUsage(orgId: string, period: string, userId?: string): Promise<UsageRecord[]> {
    const items = await this.query(
      userId ? "#pk = :pk" : "pk = :pk",
      { ":pk": userId ? `${orgPrefix(orgId)}#USER#${userId}` : orgPrefix(orgId) },
      {
        index: userId ? "GSI1" : undefined,
        ascending: true,
        beginsWith: `USAGE#${period}#`,
      },
    );
    return items
      .filter((item) => item.entity === USAGE)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((item) => this.mapUsage(item));
  }

  async consumeUsage(
    record: UsageRecord,
    limits: { monthlyRequests: number | null; monthlyTokens: number | null },
  ): Promise<UsagePeriod> {
    const conditions: string[] = [];
    const values: Record<string, unknown> = {
      ":org": record.org_id,
      ":user": record.user_id,
      ":period": record.period,
      ":zero": 0,
      ":input": record.input_tokens,
      ":output": record.output_tokens,
      ":total": record.total_tokens,
      ":one": 1,
    };
    if (limits.monthlyRequests !== null) {
      // Adding one request must keep the count at or below the limit.
      conditions.push("(attribute_not_exists(request_count) OR request_count < :requestLimit)");
      values[":requestLimit"] = limits.monthlyRequests;
    }
    if (limits.monthlyTokens !== null) {
      conditions.push(
        "(attribute_not_exists(total_tokens) OR total_tokens <= :maxExistingTokens)",
      );
      values[":maxExistingTokens"] = limits.monthlyTokens - record.total_tokens;
    }

    try {
      const response = await this.client.send(
        new UpdateCommand({
          TableName: this.table,
          Key: {
            pk: `${orgPrefix(record.org_id)}#USER#${record.user_id}`,
            sk: `USAGE_PERIOD#${record.period}`,
          },
          UpdateExpression:
            "SET org_id = :org, user_id = :user, #period = :period, " +
            "input_tokens = if_not_exists(input_tokens, :zero) + :input, " +
            "output_tokens = if_not_exists(output_tokens, :zero) + :output, " +
            "total_tokens = if_not_exists(total_tokens, :zero) + :total, " +
            "request_count = if_not_exists(request_count, :zero) + :one",
          ConditionExpression: conditions.length > 0 ? conditions.join(" AND ") : undefined,
          ExpressionAttributeNames: { "#period": "period" },
          ExpressionAttributeValues: values,
          ReturnValues: "ALL_NEW",
        }),
      );
      const item = response.Attributes as Item;
      return {
        org_id: record.org_id,
        user_id: record.user_id,
        period: record.period,
        input_tokens: Number(item.input_tokens ?? 0),
        output_tokens: Number(item.output_tokens ?? 0),
        total_tokens: Number(item.total_tokens ?? 0),
        request_count: Number(item.request_count ?? 0),
      };
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) {
        const limitError = new Error("Monthly usage limit exceeded");
        limitError.name = "UsageLimitExceeded";
        throw limitError;
      }
      throw error;
    }
  }

  async deleteConversationForTests(orgId: string, id: string): Promise<void> {
    await this.delete(conversationPk(orgId, id), "META");
  }
}