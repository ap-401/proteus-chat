import { authenticate, requireAdmin } from "@/lib/auth";
import { route } from "@/lib/errors";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** GET /api/admin/audit — admin-only audit trail, newest first (FR-012). */
export const GET = route(async (request: Request) => {
  const { store, audit } = getContainer();
  const context = await authenticate(request, store);
  requireAdmin(context);
  const records = await audit.list(context.orgId);
  return Response.json({ audit: records });
});