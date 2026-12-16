import { authenticate } from "@/lib/auth";
import { NotFoundError, route } from "@/lib/errors";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** GET /api/brand/logo — stream the caller org's logo from S3. */
export const GET = route(async (request: Request) => {
  const { store, branding } = getContainer();
  const context = await authenticate(request, store);
  const logo = await branding.getLogo(context.orgId);
  if (!logo) throw new NotFoundError("Not available");
  return new Response(Buffer.from(logo.body), {
    headers: {
      "content-type": logo.contentType,
      "cache-control": "private, max-age=300",
    },
  });
});