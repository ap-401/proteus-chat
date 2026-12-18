import { randomUUID } from "node:crypto";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { ObjectStorage } from "@/lib/storage";
import type { DataStore } from "@/server/db/store";
import {
  attachmentKindFor,
  MAX_ATTACHMENT_BYTES,
  sanitizeAttachmentName,
  toMessageAttachment,
  type Attachment,
  type MessageAttachment,
} from "@/server/models/attachment";

export interface AttachmentUpload {
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface StoredAttachment {
  attachment: Attachment;
  messageAttachment: MessageAttachment;
  bytes: Uint8Array;
}

/**
 * Upload, authorize, and load chat attachments. Files stay in the tenant's
 * S3 bucket; only metadata is persisted in the system of record.
 */
export class AttachmentService {
  constructor(
    private readonly store: DataStore,
    private readonly storage: ObjectStorage,
  ) {}

  async upload(orgId: string, userId: string, input: AttachmentUpload): Promise<StoredAttachment> {
    if (input.bytes.byteLength === 0) {
      throw new ValidationError("Attached file is empty", "attachment_empty");
    }
    if (input.bytes.byteLength > MAX_ATTACHMENT_BYTES) {
      throw new ValidationError(
        `Attachments must be ${Math.floor(MAX_ATTACHMENT_BYTES / 1_000_000)} MB or smaller`,
        "attachment_too_large",
      );
    }

    const fileName = sanitizeAttachmentName(input.fileName);
    const contentType = input.contentType || "application/octet-stream";
    const kind = attachmentKindFor(contentType, fileName);
    if (!kind) {
      throw new ValidationError(
        "Unsupported file type. Attach images, text, Markdown, CSV, JSON, XML, or code files.",
        "attachment_type_unsupported",
      );
    }

    const id = randomUUID();
    const storageKey = `attachments/${orgId}/${userId}/${id}`;
    await this.storage.putObject(storageKey, input.bytes, contentType);

    const attachment: Attachment = {
      id,
      org_id: orgId,
      user_id: userId,
      file_name: fileName,
      content_type: contentType,
      size_bytes: input.bytes.byteLength,
      storage_key: storageKey,
      kind,
      created_at: new Date().toISOString(),
    };
    await this.store.createAttachment(attachment);

    return {
      attachment,
      messageAttachment: toMessageAttachment(attachment),
      bytes: input.bytes,
    };
  }

  /** Load an attachment only when both tenant and uploader match the caller. */
  async getOwned(
    orgId: string,
    userId: string,
    attachmentId: string,
  ): Promise<{ attachment: Attachment; bytes: Uint8Array } | null> {
    const attachment = await this.store.getAttachment(orgId, attachmentId);
    if (!attachment || attachment.user_id !== userId) return null;
    const stored = await this.storage.getObject(attachment.storage_key);
    if (!stored) return null;
    return { attachment, bytes: stored.body };
  }

  /**
   * Resolve attachments that will be sent with a chat turn. The caller must own
   * every attachment, and it must have been uploaded to this tenant.
   */
  async resolveForMessage(
    orgId: string,
    userId: string,
    attachmentIds: string[],
  ): Promise<Array<{ attachment: Attachment; bytes: Uint8Array }>> {
    const uniqueIds = [...new Set(attachmentIds)];
    const resolved: Array<{ attachment: Attachment; bytes: Uint8Array }> = [];
    for (const id of uniqueIds) {
      const found = await this.getOwned(orgId, userId, id);
      if (!found) throw new NotFoundError("Attachment not available");
      resolved.push(found);
    }
    return resolved;
  }
}

export function toAttachmentUrl(attachment: MessageAttachment): string {
  return attachment.url;
}
