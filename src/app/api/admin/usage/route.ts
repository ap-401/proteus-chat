import { authenticate, requireAdmin } from "@/lib/auth";
import { route } from "@/lib/errors";
import { currentPeriod } from "@/server/models/usage";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/**
 * GET /api/admin/usage — tenant-scoped AI usage report.
 *
 * This reports application-owned usage records, which are authoritative for
 * tenant scoping and limits. It does not call the Vercel AI Gateway Custom
 * Reporting API (Pro/Enterprise only).
 */
export const GET = route(async (request: Request) => {
  const { store } = getContainer();
  const context = await authenticate(request, store);
  requireAdmin(context);

  const url = new URL(request.url);
  const requestedPeriod = url.searchParams.get("period");
  const period =
    requestedPeriod && /^\d{4}-\d{2}$/.test(requestedPeriod)
      ? requestedPeriod
      : currentPeriod();
  const userId = url.searchParams.get("user_id") ?? undefined;

  const records = await store.listUsage(context.orgId, period, userId);
  const totals = records.reduce(
    (sum, record) => ({
      input_tokens: sum.input_tokens + record.input_tokens,
      output_tokens: sum.output_tokens + record.output_tokens,
      total_tokens: sum.total_tokens + record.total_tokens,
      request_count: sum.request_count + 1,
    }),
    { input_tokens: 0, output_tokens: 0, total_tokens: 0, request_count: 0 },
  );
  return Response.json({
    period,
    totals,
    records: records.map((record) => ({
      id: record.id,
      user_id: record.user_id,
      conversation_id: record.conversation_id,
      message_id: record.message_id,
      model_id: record.model_id,
      input_tokens: record.input_tokens,
      output_tokens: record.output_tokens,
      total_tokens: record.total_tokens,
      latency_ms: record.latency_ms,
      created_at: record.created_at,
    })),
  });
});