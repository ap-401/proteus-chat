import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { DynamoDbStore } from "@/server/db/dynamo-store";
import type { Model } from "@/server/models/model";
import { makeUser } from "../helpers/fixtures";
import { FakeDynamoDocumentClient } from "../helpers/fake-dynamodb";

const TABLE = "test-table";
const ORG = "org-a";

function makeModel(overrides: Partial<Model> = {}): Model {
  return {
    id: "amazon/nova-pro",
    display_name: "Amazon Nova Pro",
    provider: "bedrock",
    available: true,
    min_role: "user",
    ...overrides,
  };
}

describe("DynamoDbStore", () => {
  let client: FakeDynamoDocumentClient;
  let store: DynamoDbStore;

  beforeEach(() => {
    client = new FakeDynamoDocumentClient();
    store = new DynamoDbStore(client as never, TABLE);
  });

  it("creates and reads users with strongly consistent authorization reads", async () => {
    const user = makeUser({ org_id: ORG });
    await store.createUser(user);

    const byId = await store.getUserById(ORG, user.id);
    expect(byId).toMatchObject({ id: user.id, idp_subject: user.idp_subject });

    const bySubject = await store.getUserByIdpSubject(ORG, user.idp_subject);
    expect(bySubject?.id).toBe(user.id);

    expect(await store.getUserById("org-b", user.id)).toBeNull();
    expect(await store.getUserByIdpSubject(ORG, "unknown")).toBeNull();
  });

  it("lists users tenant-scoped and updates role/access/identity", async () => {
    const alice = makeUser({ org_id: ORG, role: "user" });
    const mallory = makeUser({ org_id: "org-b", role: "admin" });
    await store.createUser(alice);
    await store.createUser(mallory);

    expect((await store.listUsers(ORG)).map((user) => user.id)).toEqual([alice.id]);

    expect((await store.updateUserRole(ORG, alice.id, "power_user"))?.role).toBe("power_user");
    expect((await store.updateUserAccess(ORG, alice.id, "revoked"))?.access_status).toBe(
      "revoked",
    );
    const synced = await store.syncUserIdentity(ORG, alice.id, {
      email: "new@example.com",
      displayName: "New Name",
      role: "admin",
    });
    expect(synced).toMatchObject({
      email: "new@example.com",
      display_name: "New Name",
      role: "admin",
    });
    expect(await store.updateUserRole("org-b", alice.id, "admin")).toBeNull();
  });

  it("manages models with availability and role entitlements", async () => {
    const standard = makeModel();
    const premium = makeModel({
      id: "anthropic/claude-sonnet-4.5",
      display_name: "Claude Sonnet 4.5",
      min_role: "power_user",
    });
    await store.upsertModel(standard);
    await store.upsertModel(premium);

    expect((await store.listAvailableModels()).map((model) => model.id)).toEqual([
      "amazon/nova-pro",
      "anthropic/claude-sonnet-4.5",
    ]);
    expect(await store.getModel(premium.id)).toMatchObject({ min_role: "power_user" });

    await store.upsertModel({ ...standard, available: false });
    expect((await store.listAvailableModels()).map((model) => model.id)).toEqual([
      "anthropic/claude-sonnet-4.5",
    ]);
  });

  it("persists conversations and messages with tenant isolation", async () => {
    const user = makeUser({ org_id: ORG });
    await store.createUser(user);
    const conversationId = randomUUID();
    const now = new Date().toISOString();
    await store.createConversation({
      id: conversationId,
      org_id: ORG,
      user_id: user.id,
      title: "Hello",
      model_id: "amazon/nova-pro",
      created_at: now,
      updated_at: now,
    });

    const listed = await store.listConversations(ORG, user.id);
    expect(listed.map((conversation) => conversation.id)).toEqual([conversationId]);

    await store.createMessage({
      id: randomUUID(),
      conversation_id: conversationId,
      org_id: ORG,
      author: "user",
      content: "Hello",
      model_id: null,
      created_at: now,
    });
    const messages = await store.listMessages(ORG, conversationId);
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toBe("Hello");

    expect(await store.getConversation("org-b", conversationId)).toBeNull();
    expect(await store.listMessages("org-b", conversationId)).toEqual([]);
  });

  it("persists attachment metadata with tenant isolation", async () => {
    const user = makeUser({ org_id: ORG });
    await store.createUser(user);
    const now = new Date().toISOString();
    const attachment = {
      id: randomUUID(),
      org_id: ORG,
      user_id: user.id,
      file_name: "notes.txt",
      content_type: "text/plain",
      size_bytes: 12,
      storage_key: `attachments/${ORG}/${user.id}/file`,
      kind: "text" as const,
      created_at: now,
    };
    await store.createAttachment(attachment);

    expect(await store.getAttachment(ORG, attachment.id)).toEqual(attachment);
    expect(await store.getAttachment("org-b", attachment.id)).toBeNull();
  });
  it("stores branding and audit records tenant-scoped", async () => {
    await store.upsertBrand({
      org_id: ORG,
      workspace_name: "Workspace",
      logo_s3_key: null,
      theme_tokens: {
        primary_color: "#000000",
        background_color: "#ffffff",
        text_color: "#111827",
        accent_color: "#2563eb",
        font_family: "sans-serif",
      },
      updated_at: new Date().toISOString(),
      updated_by: randomUUID(),
    });
    expect((await store.getBrand(ORG))?.workspace_name).toBe("Workspace");
    expect(await store.getBrand("org-b")).toBeNull();

    const now = new Date().toISOString();
    await store.createAudit({
      id: "a1",
      org_id: ORG,
      actor_id: "actor",
      action: "sign_in",
      resource: null,
      created_at: now,
    });
    await store.createAudit({
      id: "a2",
      org_id: "org-b",
      actor_id: "actor",
      action: "sign_in",
      resource: null,
      created_at: now,
    });
    const audit = await store.listAudit(ORG, 10);
    expect(audit).toHaveLength(1);
    expect(audit[0].id).toBe("a1");
  });

  it("records usage and updates per-period aggregates", async () => {
    const user = makeUser({ org_id: ORG });
    await store.createUser(user);
    const record = {
      id: randomUUID(),
      org_id: ORG,
      user_id: user.id,
      conversation_id: randomUUID(),
      message_id: randomUUID(),
      model_id: "amazon/nova-pro",
      input_tokens: 10,
      output_tokens: 20,
      total_tokens: 30,
      latency_ms: 100,
      period: "2026-12",
      created_at: "2026-12-16T00:00:00.000Z",
    };

    await store.createUsage(record);
    const period = await store.addUsageToPeriod(record);
    expect(period).toMatchObject({ total_tokens: 30, request_count: 1 });

    const second = await store.addUsageToPeriod({
      ...record,
      id: randomUUID(),
      input_tokens: 1,
      output_tokens: 2,
      total_tokens: 3,
    });
    expect(second).toMatchObject({ total_tokens: 33, request_count: 2 });

    const records = await store.listUsage(ORG, "2026-12");
    expect(records).toHaveLength(1);
    expect(records[0].total_tokens).toBe(30);
    expect(await store.listUsage(ORG, "2026-12", "other-user")).toEqual([]);
  });

  it("enforces usage limits atomically", async () => {
    const user = makeUser({ org_id: ORG });
    await store.createUser(user);
    const record = {
      id: randomUUID(),
      org_id: ORG,
      user_id: user.id,
      conversation_id: randomUUID(),
      message_id: randomUUID(),
      model_id: "amazon/nova-pro",
      input_tokens: 10,
      output_tokens: 20,
      total_tokens: 30,
      latency_ms: 100,
      period: "2026-12",
      created_at: "2026-12-16T00:00:00.000Z",
    };

    await store.consumeUsage(record, { monthlyRequests: 1, monthlyTokens: null });
    await expect(
      store.consumeUsage(
        { ...record, id: randomUUID() },
        { monthlyRequests: 1, monthlyTokens: null },
      ),
    ).rejects.toMatchObject({ name: "UsageLimitExceeded" });

    await expect(
      store.consumeUsage(
        { ...record, id: randomUUID(), total_tokens: 500 },
        { monthlyRequests: null, monthlyTokens: 100 },
      ),
    ).rejects.toMatchObject({ name: "UsageLimitExceeded" });
  });
});