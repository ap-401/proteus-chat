import { authenticate, isRole, requireAdmin } from "@/lib/auth";
import { route, ValidationError } from "@/lib/errors";
import { readJsonBody, requireString } from "@/lib/http";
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

/** POST /api/admin/users — create a Cognito user and assign their group. */
export const POST = route(async (request: Request) => {
  const { store, admin } = getContainer();
  const context = await authenticate(request, store);
  requireAdmin(context);
  const body = await readJsonBody(request);
  const email = requireString(body, "email", { maxLength: 320 });
  const displayName = requireString(body, "display_name", { maxLength: 200 });
  const role = body.role;
  if (!isRole(role)) {
    throw new ValidationError("role must be 'user', 'power_user', or 'admin'");
  }
  const user = await admin.createUser(context.orgId, context.user.id, {
    email,
    displayName,
    role,
  });
  return Response.json({ user }, { status: 201 });
});