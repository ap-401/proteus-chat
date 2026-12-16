export interface Conversation {
  id: string;
  org_id: string;
  user_id: string;
  title: string | null;
  model_id: string;
  created_at: string;
  updated_at: string;
}

/** FR-013: a user sees only their own conversations. */
export function isOwnedBy(conversation: Conversation, userId: string): boolean {
  return conversation.user_id === userId;
}

/** Derive a short human label from the first user message. */
export function deriveTitle(firstMessage: string): string {
  const normalized = firstMessage.trim().replace(/\s+/g, " ");
  if (normalized.length === 0) return "New conversation";
  return normalized.length > 60 ? `${normalized.slice(0, 57)}...` : normalized;
}