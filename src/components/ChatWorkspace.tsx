"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { MessageAttachment } from "@/server/models/attachment";
import { formatAttachmentSize, MAX_ATTACHMENT_BYTES } from "@/server/models/attachment";
import type { BrandConfiguration } from "@/server/models/brand-configuration";
import { themeToCssVariables } from "@/server/models/brand-configuration";
import type { Model } from "@/server/models/model";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import {
  ArrowDownIcon,
  ChevronLeftIcon,
  CloseIcon,
  FileIcon,
  MenuIcon,
  MessageIcon,
  PaperclipIcon,
  PlusIcon,
  SendIcon,
  SparklesIcon,
} from "@/components/ui/icons";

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
  attachments?: MessageAttachment[];
  created_at: string;
}

interface PendingAttachment extends MessageAttachment {
  uploading?: boolean;
  localPreviewUrl?: string;
}

const ACCEPTED_ATTACHMENTS = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/xml",
  ".txt",
  ".md",
  ".csv",
  ".json",
  ".xml",
  ".yaml",
  ".yml",
  ".html",
  ".css",
  ".js",
  ".ts",
  ".tsx",
  ".jsx",
  ".py",
  ".java",
  ".go",
  ".rs",
  ".sql",
  ".log",
].join(",");

export interface ChatWorkspaceProps {
  user: { displayName: string; role: "user" | "power_user" | "admin" };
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
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const messageListRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = "smooth") => {
    const list = messageListRef.current;
    if (!list) return;
    stickToBottomRef.current = true;
    setIsAtBottom(true);
    list.scrollTo({ top: list.scrollHeight, behavior });
  }, []);

  useEffect(() => {
    if (stickToBottomRef.current) scrollToLatest("auto");
  }, [messages, scrollToLatest]);

  const handleMessageScroll = useCallback(() => {
    const list = messageListRef.current;
    if (!list) return;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    stickToBottomRef.current = atBottom;
    setIsAtBottom(atBottom);
  }, []);

  useEffect(() => {
    const composer = composerRef.current;
    if (!composer) return;
    composer.style.height = "auto";
    composer.style.height = `${Math.min(composer.scrollHeight, 192)}px`;
  }, [input]);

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
    stickToBottomRef.current = true;
    setIsAtBottom(true);
  }, []);

  const startNewConversation = useCallback(() => {
    setActiveId(null);
    setMessages([]);
    setError(null);
  }, []);

  const removePendingAttachment = useCallback((id: string) => {
    setPendingAttachments((current) => {
      const removed = current.find((attachment) => attachment.id === id);
      if (removed?.localPreviewUrl) URL.revokeObjectURL(removed.localPreviewUrl);
      return current.filter((attachment) => attachment.id !== id);
    });
  }, []);

  const uploadFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setError(null);
      const availableSlots = Math.max(0, 5 - pendingAttachments.length);
      const selected = files.slice(0, availableSlots);
      if (files.length > availableSlots) {
        setError("You can attach up to 5 files per message.");
      }

      for (const file of selected) {
        if (file.size > MAX_ATTACHMENT_BYTES) {
          setError(
            `${file.name} is too large. Attachments must be ${
              Math.floor(MAX_ATTACHMENT_BYTES / 1_000_000)
            } MB or smaller.`,
          );
          continue;
        }

        const localId = `local-file-${crypto.randomUUID()}`;
        const localPreviewUrl = file.type.startsWith("image/")
          ? URL.createObjectURL(file)
          : undefined;
        setPendingAttachments((current) => [
          ...current,
          {
            id: localId,
            file_name: file.name,
            content_type: file.type || "application/octet-stream",
            size_bytes: file.size,
            kind: file.type.startsWith("image/") ? "image" : "text",
            url: "",
            uploading: true,
            localPreviewUrl,
          },
        ]);
        setUploadingAttachments(true);

        try {
          const form = new FormData();
          form.set("file", file);
          const response = await fetch("/api/attachments", {
            method: "POST",
            body: form,
          });
          const data = (await response.json()) as {
            attachment?: MessageAttachment;
            error?: { message?: string };
          };
          if (!response.ok || !data.attachment) {
            throw new Error(data.error?.message ?? `Could not upload ${file.name}.`);
          }
          setPendingAttachments((current) =>
            current.map((attachment) =>
              attachment.id === localId
                ? { ...data.attachment!, uploading: false, localPreviewUrl }
                : attachment,
            ),
          );
        } catch (uploadError) {
          setPendingAttachments((current) =>
            current.filter((attachment) => attachment.id !== localId),
          );
          if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
          setError(
            uploadError instanceof Error ? uploadError.message : `Could not upload ${file.name}.`,
          );
        } finally {
          setUploadingAttachments(false);
        }
      }
    },
    [pendingAttachments.length],
  );

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    const attachmentsToSend = pendingAttachments.filter((attachment) => !attachment.uploading);
    if ((!text && attachmentsToSend.length === 0) || sending || uploadingAttachments) return;
    if (!modelId) {
      setError("No AI model is available.");
      return;
    }
    setSending(true);
    setError(null);
    stickToBottomRef.current = true;
    const now = new Date().toISOString();
    const optimisticUser: ChatMessage = {
      id: `local-user-${now}`,
      author: "user",
      content: text,
      model_id: null,
      attachments: attachmentsToSend.map((attachment) => ({
        id: attachment.id,
        file_name: attachment.file_name,
        content_type: attachment.content_type,
        size_bytes: attachment.size_bytes,
        kind: attachment.kind,
        url: attachment.url,
      })),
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
    setPendingAttachments([]);
    if (fileInputRef.current) fileInputRef.current.value = "";

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeId ?? undefined,
          model_id: modelId,
          message: text,
          attachment_ids: attachmentsToSend.map((attachment) => attachment.id),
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
          // Remove the empty assistant placeholder so a failed turn doesn't
          // keep rendering a perpetual "Thinking…" message.
          setMessages((current) => {
            const last = current[current.length - 1];
            return last?.author === "assistant" && last.content.length === 0
              ? current.slice(0, -1)
              : current;
          });
        }
      });
      if (conversationId) setActiveId(conversationId);
      await refreshConversations();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "The message could not be sent.");
    } finally {
      setSending(false);
    }
  }, [
    activeId,
    input,
    modelId,
    pendingAttachments,
    refreshConversations,
    sending,
    uploadingAttachments,
  ]);

  const signOut = useCallback(async () => {
    await fetch("/sign-out", { method: "POST" });
    router.push("/sign-in");
    router.refresh();
  }, [router]);

  const openConversationAndCloseHistory = (id: string) => {
    setHistoryOpen(false);
    void openConversation(id);
  };

  const initials = props.user.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="workspace" style={cssVariables}>
      <header className="workspace-header">
        <div className="workspace-header-start">
          <IconButton
            label={historyOpen ? "Close conversation history" : "Open conversation history"}
            className="history-toggle"
            aria-expanded={historyOpen}
            aria-controls="conversation-panel"
            onClick={() => setHistoryOpen((open) => !open)}
          >
            {historyOpen ? <CloseIcon /> : <MenuIcon />}
          </IconButton>
          <a className="workspace-identity" href="/workspace" aria-label="Workspace home">
            {props.brand.logo_s3_key ? (
              // The logo is served through an authenticated, tenant-scoped route.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className="workspace-logo"
                src="/api/brand/logo"
                alt={`${props.brand.workspace_name} logo`}
              />
            ) : (
              <span className="workspace-mark" aria-hidden="true">
                <SparklesIcon />
              </span>
            )}
            <span className="workspace-name">{props.brand.workspace_name}</span>
          </a>
          {props.brandFallback ? <Badge>Default theme</Badge> : null}
        </div>

        <div className="workspace-user">
          {props.user.role === "admin" ? (
            <a className="workspace-admin-link" href="/admin">
              Administration
            </a>
          ) : null}
          <span className="workspace-avatar" aria-hidden="true">
            {initials || "U"}
          </span>
          <span className="workspace-user-name">{props.user.displayName}</span>
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </header>

      {historyOpen ? (
        <button
          type="button"
          className="history-scrim"
          aria-label="Close conversation history"
          onClick={() => setHistoryOpen(false)}
        />
      ) : null}

      <div className="workspace-body">
        <aside
          id="conversation-panel"
          className={`conversation-panel ${historyOpen ? "is-open" : ""}`}
          aria-label="Conversation history"
        >
          <div className="conversation-panel-top">
            <Button
              className="new-chat"
              icon={<PlusIcon />}
              onClick={() => {
                startNewConversation();
                setHistoryOpen(false);
              }}
            >
              New conversation
            </Button>
            <IconButton
              label="Close conversation history"
              className="history-close"
              onClick={() => setHistoryOpen(false)}
            >
              <CloseIcon />
            </IconButton>
          </div>

          <div className="conversation-section-label">
            <span>Recent</span>
            {conversations.length > 0 ? <span>{conversations.length}</span> : null}
          </div>

          {conversations.length === 0 ? (
            <div className="conversation-empty">
              <MessageIcon />
              <p>No conversations yet</p>
              <span>Your recent conversations will appear here.</span>
            </div>
          ) : (
            <ul className="conversation-list">
              {conversations.map((conversation) => (
                <li key={conversation.id}>
                  <button
                    type="button"
                    className={`conversation-item ${conversation.id === activeId ? "active" : ""}`}
                    aria-current={conversation.id === activeId ? "true" : undefined}
                    onClick={() => openConversationAndCloseHistory(conversation.id)}
                  >
                    <MessageIcon />
                    <span className="conversation-item-copy">
                      <span className="conversation-item-title">
                        {conversation.title ?? "Untitled conversation"}
                      </span>
                      <span className="conversation-item-date">
                        {new Date(conversation.updated_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <main className="chat-panel">
          <div className="chat-toolbar">
            <div className="chat-toolbar-title">
              <span>Conversation</span>
              {sending ? <Badge tone="success">Responding</Badge> : null}
            </div>
            <div className="model-picker">
              <label htmlFor="model-select">Model</label>
              <div className="model-select-wrap">
                <select
                  id="model-select"
                  value={modelId}
                  onChange={(event) => setModelId(event.target.value)}
                  disabled={sending}
                >
                  {props.models.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.display_name} · {model.provider}
                    </option>
                  ))}
                </select>
                <ChevronLeftIcon className="model-select-chevron" />
              </div>
            </div>
          </div>

          <div className="conversation">
            <div
              className="message-list"
              ref={messageListRef}
              onScroll={handleMessageScroll}
              role="log"
              aria-live="polite"
              aria-relevant="additions"
            >
              {messages.length === 0 ? (
                <div className="chat-welcome">
                  <span className="chat-welcome-icon" aria-hidden="true">
                    <SparklesIcon />
                  </span>
                  <h1>How can I help?</h1>
                  <p>Ask a question, explore an idea, or continue a previous conversation.</p>
                </div>
              ) : (
                <div className="message-thread">
                  {messages.map((message) => (
                    <article key={message.id} className={`message ${message.author}`}>
                      {message.author === "assistant" ? (
                        <div className="message-avatar" aria-hidden="true">
                          <SparklesIcon />
                        </div>
                      ) : null}
                      <div className="message-content">
                        {message.author === "assistant" ? (
                          <header>
                            <strong>Assistant</strong>
                            {message.model_id ? (
                              <span className="message-model">{message.model_id}</span>
                            ) : null}
                          </header>
                        ) : null}
                        <p className={!message.content && sending ? "message-thinking" : ""}>
                          {message.content || (sending ? "Thinking…" : "")}
                        </p>
                        {message.attachments && message.attachments.length > 0 ? (
                          <ul className="message-attachments">
                            {message.attachments.map((attachment) => (
                              <li key={attachment.id}>
                                <a
                                  className="attachment-chip"
                                  href={attachment.url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {attachment.kind === "image" ? (
                                    // Authenticated same-origin image preview.
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      className="attachment-thumb"
                                      src={attachment.url}
                                      alt=""
                                    />
                                  ) : (
                                    <span className="attachment-file-icon" aria-hidden="true">
                                      <FileIcon />
                                    </span>
                                  )}
                                  <span className="attachment-meta">
                                    <span className="attachment-name">{attachment.file_name}</span>
                                    <span className="attachment-size">
                                      {formatAttachmentSize(attachment.size_bytes)}
                                    </span>
                                  </span>
                                </a>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
            {!isAtBottom && messages.length > 0 ? (
              <IconButton
                label="Scroll to latest message"
                className="conversation-scroll-button"
                onClick={() => scrollToLatest()}
              >
                <ArrowDownIcon />
              </IconButton>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="chat-error">
              {error}
            </p>
          ) : null}

          <div className="composer-area">
            {pendingAttachments.length > 0 ? (
              <ul className="composer-attachments" aria-label="Files to attach">
                {pendingAttachments.map((attachment) => (
                  <li key={attachment.id} className="composer-attachment">
                    {attachment.localPreviewUrl ? (
                      // Local object URL preview; no upload occurs until send.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className="attachment-thumb"
                        src={attachment.localPreviewUrl}
                        alt=""
                      />
                    ) : (
                      <span className="attachment-file-icon" aria-hidden="true">
                        <FileIcon />
                      </span>
                    )}
                    <span className="attachment-meta">
                      <span className="attachment-name">{attachment.file_name}</span>
                      <span className="attachment-size">
                        {attachment.uploading
                          ? "Uploading…"
                          : formatAttachmentSize(attachment.size_bytes)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="attachment-remove"
                      aria-label={`Remove ${attachment.file_name}`}
                      onClick={() => removePendingAttachment(attachment.id)}
                      disabled={attachment.uploading}
                    >
                      <CloseIcon />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <form
              className="composer"
              onSubmit={(event) => {
                event.preventDefault();
                void sendMessage();
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_ATTACHMENTS}
                className="visually-hidden"
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  void uploadFiles(files);
                  event.target.value = "";
                }}
              />
              <IconButton
                label="Attach files"
                className="composer-attach"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending || pendingAttachments.length >= 5}
              >
                <PaperclipIcon />
              </IconButton>
              <label htmlFor="message-input" className="visually-hidden">
                Message
              </label>
              <textarea
                ref={composerRef}
                id="message-input"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Message or attach files…"
                rows={1}
                disabled={sending}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void sendMessage();
                  }
                }}
              />
              <IconButton
                label={sending ? "Sending message" : "Send message"}
                className="composer-send"
                type="submit"
                disabled={
                  sending ||
                  uploadingAttachments ||
                  (input.trim().length === 0 && pendingAttachments.length === 0)
                }
              >
                {sending ? <span className="ui-spinner" /> : <SendIcon />}
              </IconButton>
            </form>
            <p className="composer-hint">Enter to send · Shift + Enter for a new line</p>
          </div>
        </main>
      </div>
    </div>
  );
}
