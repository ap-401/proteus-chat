import { authenticate, requireAdmin } from "@/lib/auth";
import { route, ValidationError } from "@/lib/errors";
import { readJsonBody } from "@/lib/http";
import { getContainer } from "@/server/container";
import type { BrandInput, LogoUpload } from "@/server/services/branding-service";

export const runtime = "nodejs";

async function parseBrandRequest(request: Request): Promise<{ input: BrandInput; logo?: LogoUpload }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const themeRaw = form.get("theme_tokens");
    let themeTokens: unknown;
    if (typeof themeRaw === "string" && themeRaw.trim().length > 0) {
      try {
        themeTokens = JSON.parse(themeRaw);
      } catch {
        throw new ValidationError("theme_tokens must be valid JSON");
      }
    }
    const input: BrandInput = {
      workspace_name: form.get("workspace_name") ?? undefined,
      theme_tokens: themeTokens,
    };
    const logo = form.get("logo");
    if (logo instanceof File && logo.size > 0) {
      const bytes = new Uint8Array(await logo.arrayBuffer());
      const extension = logo.name.includes(".") ? logo.name.split(".").pop() ?? "" : "";
      return {
        input,
        logo: {
          bytes,
          contentType: logo.type || "application/octet-stream",
          extension,
        },
      };
    }
    return { input };
  }

  const body = await readJsonBody(request);
  return {
    input: {
      workspace_name: body.workspace_name,
      logo_s3_key: body.logo_s3_key,
      theme_tokens: body.theme_tokens,
    },
  };
}

/** PUT /api/admin/brand — apply white-label branding (FR-009, FR-010). */
export const PUT = route(async (request: Request) => {
  const { store, branding } = getContainer();
  const context = await authenticate(request, store);
  requireAdmin(context);
  const { input, logo } = await parseBrandRequest(request);
  const result = await branding.apply(context.orgId, context.user.id, input, logo);
  return Response.json({
    brand: result.brand,
    fallback: result.fallback,
    logo_url: result.brand.logo_s3_key ? "/api/brand/logo" : null,
  });
});