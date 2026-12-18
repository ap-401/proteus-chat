import type { MessageAttachment } from "./attachment";

export type Author = "user" | "assistant";

export interface Message {
  id: string;
  conversation_id: string;
  org_id: string;
  author: Author;
  content: string;
  /** Set for assistant messages so every AI interaction is observable (Gate V). */
  model_id: string | null;
  /** Files uploaded with a user message. */
  attachments?: MessageAttachment[];
  created_at: string;
}

export function isAssistantMessage(message: Message): boolean {
  return message.author === "assistant";
}
