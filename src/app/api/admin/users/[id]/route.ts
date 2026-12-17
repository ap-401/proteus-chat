import { authenticate, isRole, requireAdmin } from "@/lib/auth";
import { route, ValidationError } from "@/lib/errors";
import { readJsonBody } from "@/lib/http";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** PATCH /api/admin/users/{id} — update access status and/or role. */
export const PATCH = route(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const { store, admin } = getContainer();
    const auth = await authenticate(request, store);
    requireAdmin(auth);
    const { id } = await context.params;
    const body = await readJsonBody(request);

    const accessStatus = body.access_status;
    const role = body.role;
    if (accessStatus === undefined && role === undefined) {
      throw new ValidationError("Provide access_status or role");
    }
    if (
      accessStatus !== undefined &&
      accessStatus !== "active" &&
      accessStatus !== "revoked"
    ) {
      throw new ValidationError("access_status must be 'active' or 'revoked'");
    }
    if (role !== undefined && !isRole(role)) {
      throw new ValidationError("role must be 'user', 'power_user', or 'admin'");
    }

    let user = null;
    if (typeof accessStatus === "string") {
      user = await admin.setAccessStatus(auth.orgId, auth.user.id, id, accessStatus);
    }
    if (isRole(role)) {
      user = await admin.setUserRole(auth.orgId, auth.user.id, id, role);
    }
    return Response.json({ user });
  },
);