import { authenticate, requireAdmin } from "@/lib/auth";
import { route, ValidationError } from "@/lib/errors";
import { readJsonBody, requireString } from "@/lib/http";
import { getContainer } from "@/server/container";
import { isRole } from "@/lib/auth/roles";

export const runtime = "nodejs";

/** GET /api/admin/models — full model catalog including restricted models. */
export const GET = route(async (request: Request) => {
  const { store, admin } = getContainer();
  const context = await authenticate(request, store);
  requireAdmin(context);
  const models = await admin.listModels();
  return Response.json({ models });
});

/** PUT /api/admin/models — create or update a model entitlement. */
export const PUT = route(async (request: Request) => {
  const { store, admin, audit } = getContainer();
  const context = await authenticate(request, store);
  requireAdmin(context);
  const body = await readJsonBody(request);
  const id = requireString(body, "id", { maxLength: 200 });
  const displayName = requireString(body, "display_name", { maxLength: 200 });
  const provider = requireString(body, "provider", { maxLength: 100 });
  const available = body.available;
  const minRole = body.min_role;
  if (typeof available !== "boolean") {
    throw new ValidationError("available must be a boolean");
  }
  if (!isRole(minRole)) {
    throw new ValidationError("min_role must be 'user', 'power_user', or 'admin'");
  }
  const model = await admin.upsertModel({
    id,
    display_name: displayName,
    provider,
    available,
    min_role: minRole,
  });
  await audit.record({
    orgId: context.orgId,
    actorId: context.user.id,
    action: "model_updated",
    resource: `model:${model.id}:min_role:${model.min_role}:available:${model.available}`,
  });
  return Response.json({ model });
});