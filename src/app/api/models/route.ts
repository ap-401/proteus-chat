import { authenticate } from "@/lib/auth";
import { route } from "@/lib/errors";
import { canUseModel, toPublicModel } from "@/server/models/model";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** GET /api/models — available models the caller's role is entitled to use. */
export const GET = route(async (request: Request) => {
  const { store } = getContainer();
  const context = await authenticate(request, store);
  const models = await store.listAvailableModels();
  const entitled = models.filter((model) => canUseModel(context.user.role, model));
  return Response.json({ models: entitled.map(toPublicModel) });
});