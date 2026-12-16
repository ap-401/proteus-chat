import { authenticate, requireAdmin } from "@/lib/auth";
import { route } from "@/lib/errors";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** GET /api/admin/users — admin-only user list (FR-011). */
export const GET = route(async (request: Request) => {
  const { store, admin } = getContainer();
  const context = await authenticate(request, store);
  requireAdmin(context);
  const users = await admin.listUsers(context.orgId);
  return Response.json({ users });
});