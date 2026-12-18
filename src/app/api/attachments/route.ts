import { authenticate } from "@/lib/auth";
import { route, ValidationError } from "@/lib/errors";
import { MAX_ATTACHMENT_BYTES } from "@/server/models/attachment";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** POST /api/attachments — upload one file for later use in a chat message. */
export const POST = route(async (request: Request) => {
  const { store, attachments } = getContainer();
  const context = await authenticate(request, store);

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) {
    throw new ValidationError("Expected multipart/form-data");
  }
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    throw new ValidationError("Field 'file' is required");
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new ValidationError(
      `Attachments must be ${Math.floor(MAX_ATTACHMENT_BYTES / 1_000_000)} MB or smaller`,
      "attachment_too_large",
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await attachments.upload(context.orgId, context.user.id, {
    fileName: file.name,
    contentType: file.type || "application/octet-stream",
    bytes,
  });

  return Response.json({ attachment: result.messageAttachment }, { status: 201 });
});
