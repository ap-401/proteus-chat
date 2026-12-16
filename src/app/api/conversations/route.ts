import { authenticate } from "@/lib/auth";
import { route } from "@/lib/errors";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** GET /api/conversations — caller's conversations, newest first (FR-006). */
export const GET = route(async (request: Request) => {
  const { store, conversations } = getContainer();
  const context = await authenticate(request, store);
  const items = await conversations.list(context.orgId, context.user.id);
  return Response.json({ conversations: items });
});