import { randomUUID } from "node:crypto";
import type { AiGateway, ChatCompletion, AiMessage } from "@/lib/ai-gateway";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Role } from "@/lib/auth/roles";
import type { DataStore } from "@/server/db/store";
import { deriveTitle, isOwnedBy, type Conversation } from "@/server/models/conversation";
import { canUseModel, isModelAvailable } from "@/server/models/model";
import type { Message } from "@/server/models/message";
import { currentPeriod, usageLimitsFor } from "@/server/models/usage";
import type { AuditService } from "./audit-service";

export interface ChatServiceDeps {
  store: DataStore;
  gateway: AiGateway;
  audit: AuditService;
  /** Injectable for tests; defaults to the role-based policy. */
  usageLimitsFor?: (
    role: Role,
  ) => { monthlyRequests: number | null; monthlyTokens: number | null };
}

export interface SendMessageInput {
  orgId: string;
  userId: string;
  /** Role used for model entitlements and usage limits. */
  role: Role;
  conversationId?: string;
  modelId: string;
  message: string;
  onToken?: (token: string) => void;
}

export interface PreparedTurn {
  orgId: string;
  userId: string;
  role: Role;
  conversation: Conversation;
  userMessage: Message;
  modelId: string;
  content: string;
}

export interface SendMessageResult {
  conversation: Conversation;
  userMessage: Message;
  assistantMessage: Message;
  completion: ChatCompletion;
}

const MAX_MESSAGE_LENGTH = 16_000;

export class ChatService {
  constructor(private readonly deps: ChatServiceDeps) {}

  private async resolveModel(modelId: string, role: Role): Promise<string> {
    const model = await this.deps.store.getModel(modelId);
    if (isModelAvailable(model) && canUseModel(role, model)) return model.id;

    // Only suggest models this caller is actually entitled to use, and never
    // reveal restricted model names in error responses.
    const alternatives = (await this.deps.store.listAvailableModels()).filter((candidate) =>
      canUseModel(role, candidate),
    );
    const alternative = alternatives[0];
    throw new ConflictError(
      alternative
        ? `The selected model is unavailable. Try ${alternative.display_name} (${alternative.id}) instead.`
        : "No AI models are currently available. Please try again later.",
      "model_unavailable",
    );
  }

  private async resolveConversation(
    input: { orgId: string; userId: string; conversationId?: string; message: string },
    modelId: string,
  ): Promise<Conversation> {
    if (input.conversationId) {
      const existing = await this.deps.store.getConversation(input.orgId, input.conversationId);
      // Not-owned and missing are indistinguishable (FR-013, contracts §3).
      if (!existing || !isOwnedBy(existing, input.userId)) {
        throw new NotFoundError("Not available");
      }
      if (existing.model_id !== modelId) {
        const previous = existing.model_id;
        const updated = await this.deps.store.updateConversation(input.orgId, existing.id, {
          model_id: modelId,
          updated_at: new Date().toISOString(),
        });
        await this.deps.audit.record({
          orgId: input.orgId,
          actorId: input.userId,
          action: "model_switched",
          resource: `conversation:${existing.id}:from:${previous}:to:${modelId}`,
        });
        return updated ?? { ...existing, model_id: modelId };
      }
      return existing;
    }

    const now = new Date().toISOString();
    return this.deps.store.createConversation({
      id: randomUUID(),
      org_id: input.orgId,
      user_id: input.userId,
      title: deriveTitle(input.message),
      model_id: modelId,
      created_at: now,
      updated_at: now,
    });
  }

  /**
   * Validate the request and persist the user side of the turn before the
   * response stream starts, so callers get real HTTP error statuses.
   */
  async prepare(input: SendMessageInput): Promise<PreparedTurn> {
    const content = input.message.trim();
    if (content.length === 0) {
      throw new ValidationError("Message cannot be empty");
    }
    if (content.length > MAX_MESSAGE_LENGTH) {
      throw new ValidationError("Message is too long", "message_too_long");
    }

    const modelId = await this.resolveModel(input.modelId, input.role);
    await this.assertWithinUsageLimits(input.orgId, input.userId, input.role);
    const conversation = await this.resolveConversation(input, modelId);

    const userMessage: Message = {
      id: randomUUID(),
      conversation_id: conversation.id,
      org_id: input.orgId,
      author: "user",
      content,
      model_id: null,
      created_at: new Date().toISOString(),
    };
    await this.deps.store.createMessage(userMessage);
    await this.deps.store.updateConversation(input.orgId, conversation.id, {
      updated_at: userMessage.created_at,
    });

    return {
      orgId: input.orgId,
      userId: input.userId,
      role: input.role,
      conversation,
      userMessage,
      modelId: conversation.model_id,
      content,
    };
  }

  private limitsFor(role: Role) {
    return (this.deps.usageLimitsFor ?? usageLimitsFor)(role);
  }

  private async assertWithinUsageLimits(orgId: string, userId: string, role: Role): Promise<void> {
    const limits = this.limitsFor(role);
    if (limits.monthlyRequests === null && limits.monthlyTokens === null) return;
    const period = currentPeriod();
    const current = await this.deps.store.getUsagePeriod(orgId, userId, period);
    if (
      (limits.monthlyRequests !== null &&
        (current?.request_count ?? 0) + 1 > limits.monthlyRequests) ||
      (limits.monthlyTokens !== null && (current?.total_tokens ?? 0) >= limits.monthlyTokens)
    ) {
      throw new ConflictError(
        "Your monthly AI usage limit has been reached. Contact an administrator.",
        "usage_limit_exceeded",
      );
    }
  }

  async execute(prepared: PreparedTurn, onToken?: (token: string) => void) {
    const history = await this.deps.store.listMessages(prepared.orgId, prepared.conversation.id);
    const messages: AiMessage[] = history.map((m) => ({
      role: m.author === "assistant" ? "assistant" : "user",
      content: m.content,
    }));

    // Provider degradation fails over inside the gateway; the persisted
    // conversation and user message remain intact (contracts §2).
    const completion = await this.deps.gateway.streamChat({
      modelId: prepared.modelId,
      messages,
      onToken,
      attribution: {
        userId: prepared.userId,
        orgId: prepared.orgId,
        tags: ["feature:chat"],
      },
    });

    const assistantMessage: Message = {
      id: randomUUID(),
      conversation_id: prepared.conversation.id,
      org_id: prepared.orgId,
      author: "assistant",
      content: completion.text,
      model_id: completion.modelId,
      created_at: new Date().toISOString(),
    };
    await this.deps.store.createMessage(assistantMessage);

    // Persist authoritative per-request usage for tenant-aware reporting and
    // role-based limits. Failures here must not break the user's response.
    const period = currentPeriod();
    const usage = {
      id: randomUUID(),
      org_id: prepared.orgId,
      user_id: prepared.userId,
      conversation_id: prepared.conversation.id,
      message_id: assistantMessage.id,
      model_id: completion.modelId,
      input_tokens: completion.usage.inputTokens,
      output_tokens: completion.usage.outputTokens,
      total_tokens: completion.usage.totalTokens,
      latency_ms: completion.latencyMs,
      period,
      created_at: assistantMessage.created_at,
    };
    try {
      await this.deps.store.createUsage(usage);
      await this.deps.store.consumeUsage(usage, this.limitsFor(prepared.role));
    } catch {
      // Usage accounting is best-effort after a successful completion. A
      // preflight limit check in prepare() still prevents new turns when a
      // configured limit has been reached.
    }

    const updatedConversation = await this.deps.store.updateConversation(
      prepared.orgId,
      prepared.conversation.id,
      { updated_at: assistantMessage.created_at },
    );

    return {
      conversation: updatedConversation ?? prepared.conversation,
      userMessage: prepared.userMessage,
      assistantMessage,
      completion,
    };
  }

  async sendMessage(input: SendMessageInput): Promise<SendMessageResult> {
    const prepared = await this.prepare(input);
    return this.execute(prepared, input.onToken);
  }
}