import { authenticate } from "@/lib/auth";
import { route } from "@/lib/errors";
import { getContainer } from "@/server/container";

export const runtime = "nodejs";

/** GET /api/brand — effective branding for the caller's organization. */
export const GET = route(async (request: Request) => {
  const { store, branding } = getContainer();
  const context = await authenticate(request, store);
  const { brand, fallback } = await branding.getEffective(context.orgId);
  return Response.json({
    brand,
    fallback,
    logo_url: brand.logo_s3_key ? "/api/brand/logo" : null,
  });
});