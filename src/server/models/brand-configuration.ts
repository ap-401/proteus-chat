export interface ThemeTokens {
  primary_color: string;
  background_color: string;
  text_color: string;
  accent_color?: string;
  font_family?: string;
}

export interface BrandConfiguration {
  org_id: string;
  workspace_name: string;
  logo_s3_key: string | null;
  theme_tokens: ThemeTokens;
  updated_at: string;
  updated_by: string;
}

/** Neutral, vendor-free default used whenever branding is absent or invalid. */
export const NEUTRAL_THEME: ThemeTokens = {
  primary_color: "#1f2937",
  background_color: "#ffffff",
  text_color: "#111827",
  accent_color: "#2563eb",
  font_family: "system-ui, sans-serif",
};

export const NEUTRAL_WORKSPACE_NAME = "Workspace";

export function neutralBrand(orgId: string, updatedBy = "system"): BrandConfiguration {
  return {
    org_id: orgId,
    workspace_name: NEUTRAL_WORKSPACE_NAME,
    logo_s3_key: null,
    theme_tokens: { ...NEUTRAL_THEME },
    updated_at: new Date().toISOString(),
    updated_by: updatedBy,
  };
}

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const SAFE_FONT = /^[a-zA-Z0-9\s,"'\-]+$/;

export function isValidColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR.test(value);
}

export function isValidThemeTokens(tokens: unknown): tokens is ThemeTokens {
  if (!tokens || typeof tokens !== "object") return false;
  const t = tokens as Record<string, unknown>;
  if (!isValidColor(t.primary_color)) return false;
  if (!isValidColor(t.background_color)) return false;
  if (!isValidColor(t.text_color)) return false;
  if (t.accent_color !== undefined && !isValidColor(t.accent_color)) return false;
  if (t.font_family !== undefined) {
    if (typeof t.font_family !== "string" || !SAFE_FONT.test(t.font_family)) return false;
  }
  return true;
}

export function isBrandComplete(brand: BrandConfiguration | null): brand is BrandConfiguration {
  return Boolean(
    brand &&
      typeof brand.workspace_name === "string" &&
      brand.workspace_name.trim().length > 0 &&
      isValidThemeTokens(brand.theme_tokens),
  );
}

/**
 * Sanitize admin-supplied branding. Invalid or incomplete input falls back to
 * the neutral default (spec edge case) rather than breaking the workspace.
 */
export function normalizeBrandInput(
  orgId: string,
  input: {
    workspace_name?: unknown;
    logo_s3_key?: unknown;
    theme_tokens?: unknown;
  },
  updatedBy: string,
): { brand: BrandConfiguration; fallback: boolean } {
  const fallback = neutralBrand(orgId, updatedBy);
  const name =
    typeof input.workspace_name === "string" ? input.workspace_name.trim().slice(0, 80) : "";
  const theme = isValidThemeTokens(input.theme_tokens)
    ? input.theme_tokens
    : { ...NEUTRAL_THEME };
  const logo =
    typeof input.logo_s3_key === "string" && input.logo_s3_key.trim().length > 0
      ? input.logo_s3_key.trim().slice(0, 512)
      : null;

  const usedFallback = name.length === 0 || !isValidThemeTokens(input.theme_tokens);

  return {
    brand: {
      org_id: orgId,
      workspace_name: name.length > 0 ? name : fallback.workspace_name,
      logo_s3_key: logo,
      theme_tokens: theme,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy,
    },
    fallback: usedFallback,
  };
}

/** Convert theme tokens into CSS custom properties for white-label theming. */
export function themeToCssVariables(tokens: ThemeTokens): Record<string, string> {
  return {
    "--brand-primary": tokens.primary_color,
    "--brand-background": tokens.background_color,
    "--brand-text": tokens.text_color,
    "--brand-accent": tokens.accent_color ?? tokens.primary_color,
    "--brand-font": tokens.font_family ?? NEUTRAL_THEME.font_family ?? "system-ui, sans-serif",
  };
}