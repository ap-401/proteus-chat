import { z } from "zod";

/**
 * Environment configuration for the workspace.
 *
 * All infrastructure choices are configuration, never code forks (Gate III/IV):
 * IdP federation, AI Gateway providers, RDS/S3 connections, and the
 * data-residency region. Secrets are read from the environment only and are
 * never logged (Gate II).
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().optional(),
  DATABASE_SSL: z.enum(["disable", "require", "verify-full"]).default("verify-full"),
  DATABASE_SSL_CA: z.string().default("certs/global-bundle.pem"),
  AUTH_JWT_SECRET: z.string().optional(),
  AUTH_COOKIE_NAME: z.string().default("proteus_session"),
  IDP_ISSUER: z.string().optional(),
  IDP_CLIENT_ID: z.string().optional(),
  IDP_CLIENT_SECRET: z.string().optional(),
  IDP_AUTHORIZATION_ENDPOINT: z.string().optional(),
  IDP_TOKEN_ENDPOINT: z.string().optional(),
  IDP_JWKS_URI: z.string().optional(),
  IDP_REDIRECT_URI: z.string().optional(),
  IDP_ORG_ID: z.string().default("default-org"),
  AI_GATEWAY_API_KEY: z.string().optional(),
  AI_GATEWAY_BASE_URL: z.string().default("https://ai-gateway.vercel.sh/v4/ai"),
  AI_DEFAULT_MODEL: z.string().default("amazon/nova-pro"),
  AI_FALLBACK_MODELS: z.string().default(""),
  AWS_REGION: z.string().default("us-east-1"),
  /** IAM role assumed through Vercel OIDC in production; no static keys. */
  AWS_ROLE_ARN: z.string().optional(),
  /** Cognito user pool used by the admin management plane. */
  COGNITO_USER_POOL_ID: z.string().optional(),
  /** DynamoDB table for the serverless data plane. */
  DYNAMODB_TABLE: z.string().optional(),
  /**
   * Data-plane selection. `auto` uses DynamoDB when DYNAMODB_TABLE is set and
   * otherwise keeps the PostgreSQL path. Tests inject InMemoryStore directly.
   */
  DATA_STORE: z.enum(["auto", "dynamodb", "postgres"]).default("auto"),
  S3_BUCKET: z.string().optional(),
  DATA_RESIDENCY_REGION: z.string().default("us-east-1"),
});

export type AppConfig = z.infer<typeof envSchema> & {
  aiFallbackModels: string[];
};

function loadConfig(): AppConfig {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return {
    ...parsed.data,
    aiFallbackModels: parsed.data.AI_FALLBACK_MODELS.split(",")
      .map((m) => m.trim())
      .filter(Boolean),
  };
}

export const config: AppConfig = loadConfig();

/** Signing key for the stateless session JWT (never logged). */
export function authSecret(): Uint8Array {
  const secret = config.AUTH_JWT_SECRET;
  if (!secret || secret.length < 32) {
    if (config.NODE_ENV === "production") {
      throw new Error("AUTH_JWT_SECRET must be set to at least 32 characters in production");
    }
    return new TextEncoder().encode("development-only-secret-change-me-32chars");
  }
  return new TextEncoder().encode(secret);
}

export function isIdpConfigured(): boolean {
  return Boolean(
    config.IDP_CLIENT_ID &&
      config.IDP_REDIRECT_URI &&
      (config.IDP_AUTHORIZATION_ENDPOINT || config.IDP_ISSUER),
  );
}

export function isAiGatewayConfigured(): boolean {
  return Boolean(config.AI_GATEWAY_API_KEY);
}
