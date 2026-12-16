import { authenticate } from "@/lib/auth";
import { route } from "@/lib/errors";
import { toPublicModel } from "@/server/models/model";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** GET /api/models — available models only (FR-007). */
export const GET = route(async (request: Request) => {
  const { store } = getContainer();
  await authenticate(request, store);
  const models = await store.listAvailableModels();
  return Response.json({ models: models.map(toPublicModel) });
});