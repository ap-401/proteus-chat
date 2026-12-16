"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { BrandConfiguration } from "@/server/models/brand-configuration";
import { themeToCssVariables } from "@/server/models/brand-configuration";
import type { Model } from "@/server/models/model";

interface ConversationSummary {
  id: string;
  title: string | null;
  model_id: string;
  updated_at: string;
}

interface ChatMessage {
  id: string;
  author: "user" | "assistant";
  content: string;
  model_id: string | null;
  created_at: string;
}

export interface ChatWorkspaceProps {
  user: { displayName: string; role: "user" | "admin" };
  models: Array<Pick<Model, "id" | "display_name" | "provider">>;
  /** Preferred initial model (AI_DEFAULT_MODEL) when it is available. */
  defaultModelId?: string;
  initialConversations: ConversationSummary[];
  brand: BrandConfiguration;
  brandFallback: boolean;
}

async function consumeSse(
  response: Response,
  onEvent: (event: Record<string, unknown>) => void,
): Promise<void> {
  if (!response.body) throw new Error("Streaming is not supported by this browser");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      onEvent(JSON.parse(line.slice(6)) as Record<string, unknown>);
    }
  }
}

export function ChatWorkspace(props: ChatWorkspaceProps) {
  const router = useRouter();
  const [conversations, setConversations] = useState(props.initialConversations);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [modelId, setModelId] = useState(() => {
    const preferred = props.defaultModelId;
    return preferred && props.models.some((model) => model.id === preferred)
      ? preferred
      : (props.models[0]?.id ?? "");
  });
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cssVariables = useMemo(
    () => themeToCssVariables(props.brand.theme_tokens) as React.CSSProperties,
    [props.brand.theme_tokens],
  );

  const refreshConversations = useCallback(async () => {
    const response = await fetch("/api/conversations", { cache: "no-store" });
    if (response.ok) {
      const data = (await response.json()) as { conversations: ConversationSummary[] };
      setConversations(data.conversations);
    }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setError(null);
    const response = await fetch(`/api/conversations/${id}`, { cache: "no-store" });
    if (!response.ok) {
      setError("This conversation is not available.");
      return;
    }
    const data = (await response.json()) as {
      conversation: ConversationSummary;
      messages: ChatMessage[];
    };
    setActiveId(id);
    setMessages(data.messages);
    setModelId(data.conversation.model_id);
  }, []);

  const startNewConversation = useCallback(() => {
    setActiveId(null);
    setMessages([]);
    setError(null);
  }, []);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || sending) return;
    if (!modelId) {
      setError("No AI model is available.");
      return;
    }
    setSending(true);
    setError(null);
    const now = new Date().toISOString();
    const optimisticUser: ChatMessage = {
      id: `local-user-${now}`,
      author: "user",
      content: text,
      model_id: null,
      created_at: now,
    };
    const assistantPlaceholder: ChatMessage = {
      id: `local-assistant-${now}`,
      author: "assistant",
      content: "",
      model_id: modelId,
      created_at: now,
    };
    setMessages((current) => [...current, optimisticUser, assistantPlaceholder]);
    setInput("");

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeId ?? undefined,
          model_id: modelId,
          message: text,
        }),
      });

      if (!response.ok) {
        const data = (await response.json()) as { error?: { message?: string } };
        throw new Error(data.error?.message ?? "The message could not be sent.");
      }

      let conversationId = activeId;
      await consumeSse(response, (event) => {
        if (event.type === "token" && typeof event.token === "string") {
          const token = event.token;
          setMessages((current) => {
            const next = [...current];
            const last = next[next.length - 1];
            if (last && last.author === "assistant") {
              next[next.length - 1] = { ...last, content: last.content + token };
            }
            return next;
          });
        } else if (event.type === "done") {
          if (typeof event.conversation_id === "string") conversationId = event.conversation_id;
          if (typeof event.model_id === "string") {
            const servingModel = event.model_id;
            setMessages((current) => {
              const next = [...current];
              const last = next[next.length - 1];
              if (last && last.author === "assistant") {
                next[next.length - 1] = { ...last, model_id: servingModel };
              }
              return next;
            });
          }
        } else if (event.type === "error") {
          const errorEvent = event.error as { message?: string } | undefined;
          setError(errorEvent?.message ?? "The AI response failed. Your message was saved.");
        }
      });
      if (conversationId) setActiveId(conversationId);
      await refreshConversations();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "The message could not be sent.");
    } finally {
      setSending(false);
    }
  }, [activeId, input, modelId, refreshConversations, sending]);

  const signOut = useCallback(async () => {
    await fetch("/sign-out", { method: "POST" });
    router.push("/sign-in");
    router.refresh();
  }, [router]);

  return (
    <div className="workspace" style={cssVariables}>
      <header className="workspace-header">
        <div className="workspace-identity">
          {props.brand.logo_s3_key ? (
            // The logo is served through an authenticated, tenant-scoped route.
            // eslint-disable-next-line @next/next/no-img-element
            <img className="workspace-logo" src="/api/brand/logo" alt="" />
          ) : null}
          <span className="workspace-name">{props.brand.workspace_name}</span>
          {props.brandFallback ? <span className="workspace-fallback">Default theme</span> : null}
        </div>
        <div className="workspace-user">
          <span>{props.user.displayName}</span>
          {props.user.role === "admin" ? (
            <a className="workspace-link" href="/admin">
              Administration
            </a>
          ) : null}
          <button type="button" className="workspace-signout" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <div className="workspace-body">
        <aside className="conversation-panel" aria-label="Conversation history">
          <button type="button" className="new-chat" onClick={startNewConversation}>
            New conversation
          </button>
          {conversations.length === 0 ? (
            <p className="empty-state">No conversations yet. Start one below.</p>
          ) : (
            <ul className="conversation-list">
              {conversations.map((conversation) => (
                <li key={conversation.id}>
                  <button
                    type="button"
                    className={`conversation-item ${
                      conversation.id === activeId ? "active" : ""
                    }`}
                    onClick={() => openConversation(conversation.id)}
                  >
                    {conversation.title ?? "Untitled conversation"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <main className="chat-panel">
          <div className="chat-toolbar">
            <label htmlFor="model-select">Model</label>
            <select
              id="model-select"
              value={modelId}
              onChange={(event) => setModelId(event.target.value)}
              disabled={sending}
            >
              {props.models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.display_name} ({model.provider})
                </option>
              ))}
            </select>
          </div>

          <div className="message-list" aria-live="polite">
            {messages.length === 0 ? (
              <p className="empty-state">Send a message to start the conversation.</p>
            ) : (
              messages.map((message) => (
                <article key={message.id} className={`message ${message.author}`}>
                  <header>
                    {message.author === "user" ? "You" : "Assistant"}
                    {message.author === "assistant" && message.model_id ? (
                      <span className="message-model"> · {message.model_id}</span>
                    ) : null}
                  </header>
                  <p>{message.content}</p>
                </article>
              ))
            )}
          </div>

          {error ? (
            <p role="alert" className="chat-error">
              {error}
            </p>
          ) : null}

          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage();
            }}
          >
            <label htmlFor="message-input" className="visually-hidden">
              Message
            </label>
            <textarea
              id="message-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Send a message"
              rows={3}
              disabled={sending}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage();
                }
              }}
            />
            <button type="submit" disabled={sending || input.trim().length === 0}>
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
        </main>
      </div>
    </div>
  );
}