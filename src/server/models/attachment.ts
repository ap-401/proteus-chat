export type AttachmentKind = "image" | "text";

/** Attachment metadata persisted separately from the message body. */
export interface Attachment {
  id: string;
  org_id: string;
  /** Owner who uploaded the file. */
  user_id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  storage_key: string;
  kind: AttachmentKind;
  created_at: string;
}

/** Public attachment metadata attached to a message and returned to the client. */
export interface MessageAttachment {
  id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  kind: AttachmentKind;
  url: string;
}

/** Maximum upload size. Vercel Functions accept 4.5 MB request bodies by default. */
export const MAX_ATTACHMENT_BYTES = 3_500_000;
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_ATTACHMENT_TEXT_CHARS = 12_000;

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const TEXT_TYPES = new Set([
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/xml",
  "text/xml",
  "text/html",
  "text/css",
  "text/javascript",
  "application/javascript",
  "application/x-yaml",
  "text/yaml",
]);
const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "csv",
  "json",
  "xml",
  "yaml",
  "yml",
  "html",
  "css",
  "js",
  "ts",
  "tsx",
  "jsx",
  "py",
  "java",
  "go",
  "rs",
  "sql",
  "log",
]);

export function attachmentKindFor(contentType: string, fileName: string): AttachmentKind | null {
  const normalizedType = contentType.toLowerCase().split(";")[0]?.trim() ?? "";
  if (IMAGE_TYPES.has(normalizedType)) return "image";
  if (TEXT_TYPES.has(normalizedType) || normalizedType.startsWith("text/")) return "text";
  const extension = fileName.includes(".") ? (fileName.split(".").pop() ?? "").toLowerCase() : "";
  return TEXT_EXTENSIONS.has(extension) ? "text" : null;
}

export function isImageAttachment(attachment: { kind: AttachmentKind }): boolean {
  return attachment.kind === "image";
}

/** Safe, normalized display name; never used as a storage key. */
export function sanitizeAttachmentName(name: string): string {
  const base = name.split(/[\\/]/).pop()?.trim() ?? "";
  const safe = base.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180);
  return safe.length > 0 ? safe : "attachment";
}

export function toMessageAttachment(attachment: Attachment): MessageAttachment {
  return {
    id: attachment.id,
    file_name: attachment.file_name,
    content_type: attachment.content_type,
    size_bytes: attachment.size_bytes,
    kind: attachment.kind,
    url: `/api/attachments/${attachment.id}`,
  };
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
