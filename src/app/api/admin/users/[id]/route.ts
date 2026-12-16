import { authenticate, requireAdmin } from "@/lib/auth";
import { route, ValidationError } from "@/lib/errors";
import { readJsonBody, requireString } from "@/lib/http";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** PATCH /api/admin/users/{id} — grant or revoke access (FR-011, FR-012). */
export const PATCH = route(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const { store, admin } = getContainer();
    const auth = await authenticate(request, store);
    requireAdmin(auth);
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const status = requireString(body, "access_status");
    if (status !== "active" && status !== "revoked") {
      throw new ValidationError("access_status must be 'active' or 'revoked'");
    }
    const user = await admin.setAccessStatus(auth.orgId, auth.user.id, id, status);
    return Response.json({ user });
  },
);