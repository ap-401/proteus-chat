import { authenticate } from "@/lib/auth";
import { NotFoundError, route } from "@/lib/errors";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

function contentDisposition(fileName: string): string {
  const safe = fileName.replace(/["\\\r\n]/g, "_");
  return `inline; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function downloadDisposition(fileName: string): string {
  const safe = fileName.replace(/["\\\r\n]/g, "_");
  return `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** GET /api/attachments/{id} — owner-scoped download for a chat attachment. */
export const GET = route(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const { store, attachments } = getContainer();
  const auth = await authenticate(request, store);
  const { id } = await context.params;
  const found = await attachments.getOwned(auth.orgId, auth.user.id, id);
  if (!found) throw new NotFoundError("Not available");

  const isImage = found.attachment.kind === "image";
  return new Response(Buffer.from(found.bytes), {
    headers: {
      // Text files download as attachments so uploaded HTML/JS cannot execute
      // in the workspace origin.
      "content-type": isImage ? found.attachment.content_type : "application/octet-stream",
      "content-disposition": isImage
        ? contentDisposition(found.attachment.file_name)
        : downloadDisposition(found.attachment.file_name),
      "content-length": String(found.bytes.byteLength),
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
});
