import { authenticate, route, toErrorBody } from "@/lib/auth-route-helpers";
import { ValidationError } from "@/lib/errors";
import { describeError, logger } from "@/lib/logging";
import { requireString, optionalString, readJsonBody } from "@/lib/http";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

const encoder = new TextEncoder();
function sse(payload: unknown): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);
}

/**
 * POST /api/chat — streaming chat over SSE (contracts §2).
 *
 * Preflight (auth, validation, model availability, persistence of the user
 * message) happens before the stream starts, so errors have real HTTP status
 * codes. Provider failures after that point are emitted as an SSE error event;
 * the user message and conversation remain persisted.
 */
export const POST = route(async (request: Request) => {
  const { store, chat } = getContainer();
  const context = await authenticate(request, store);
  const body = await readJsonBody(request);
  const modelId = requireString(body, "model_id", { maxLength: 200 });
  const message = requireString(body, "message", { maxLength: 16_000, allowEmpty: true });
  const conversationId = optionalString(body, "conversation_id");
  const rawAttachmentIds = body.attachment_ids;
  if (rawAttachmentIds !== undefined && !Array.isArray(rawAttachmentIds)) {
    throw new ValidationError("Field 'attachment_ids' must be an array");
  }
  const attachmentIds = (rawAttachmentIds ?? []).map((value) => {
    if (typeof value !== "string") {
      throw new ValidationError("Attachment IDs must be strings");
    }
    return value;
  });

  const prepared = await chat.prepare({
    orgId: context.orgId,
    userId: context.user.id,
    role: context.user.role,
    conversationId,
    modelId,
    message,
    attachmentIds,
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const result = await chat.execute(prepared, (token) => {
          controller.enqueue(sse({ type: "token", token }));
        });
        controller.enqueue(
          sse({
            type: "done",
            conversation_id: result.conversation.id,
            message_id: result.assistantMessage.id,
            model_id: result.assistantMessage.model_id,
            usage: result.completion.usage,
          }),
        );
      } catch (error) {
        const { status, body: errorBody } = toErrorBody(error);
        logger.error("chat_stream_failed", {
          orgId: context.orgId,
          conversationId: prepared.conversation.id,
          status,
          ...describeError(error),
        });
        controller.enqueue(sse({ type: "error", status, error: errorBody.error }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-conversation-id": prepared.conversation.id,
    },
  });
});