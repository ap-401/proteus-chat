import { authenticate } from "@/lib/auth";
import { route } from "@/lib/errors";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** GET /api/conversations/{id} — conversation with ordered messages (FR-006). */
export const GET = route(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const { store, conversations } = getContainer();
    const auth = await authenticate(request, store);
    const { id } = await context.params;
    const detail = await conversations.get(auth.orgId, auth.user.id, id);
    return Response.json({
      conversation: {
        id: detail.conversation.id,
        title: detail.conversation.title,
        model_id: detail.conversation.model_id,
        created_at: detail.conversation.created_at,
        updated_at: detail.conversation.updated_at,
      },
      messages: detail.messages.map((m) => ({
        id: m.id,
        author: m.author,
        content: m.content,
        model_id: m.model_id,
        attachments: m.attachments ?? [],
        created_at: m.created_at,
      })),
    });
  },
);