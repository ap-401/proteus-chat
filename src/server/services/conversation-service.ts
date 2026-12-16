import { NotFoundError } from "@/lib/errors";
import type { DataStore } from "@/server/db/store";
import { isOwnedBy, type Conversation } from "@/server/models/conversation";
import type { Message } from "@/server/models/message";

export interface ConversationSummary {
  id: string;
  title: string | null;
  model_id: string;
  updated_at: string;
}

export interface ConversationDetail {
  conversation: Conversation;
  messages: Message[];
}

/** Ownership-scoped conversation history (FR-005, FR-006, FR-013). */
export class ConversationService {
  constructor(private readonly store: DataStore) {}

  async list(orgId: string, userId: string): Promise<ConversationSummary[]> {
    const conversations = await this.store.listConversations(orgId, userId);
    return conversations.map((c) => ({
      id: c.id,
      title: c.title,
      model_id: c.model_id,
      updated_at: c.updated_at,
    }));
  }

  async get(orgId: string, userId: string, conversationId: string): Promise<ConversationDetail> {
    const conversation = await this.store.getConversation(orgId, conversationId);
    if (!conversation || !isOwnedBy(conversation, userId)) {
      // One indistinguishable response for missing or not-owned (contracts §3).
      throw new NotFoundError("Not available");
    }
    const messages = await this.store.listMessages(orgId, conversationId);
    return { conversation, messages };
  }
}