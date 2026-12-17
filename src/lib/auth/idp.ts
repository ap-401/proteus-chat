import { createRemoteJWKSet, jwtVerify } from "jose";
import { config, isIdpConfigured } from "@/lib/config";
import { AppError } from "@/lib/errors";

/**
 * Generic enterprise IdP federation (Okta / Entra / LDAP-backed OIDC).
 *
 * The protocol is a configuration concern (research D6); the application only
 * needs a validated subject and its group claims. No workspace-local password
 * exists.
 *
 * For Amazon Cognito, group membership is delivered in the ID token's
 * `cognito:groups` claim. The claim is read from the token that was just
 * verified above; no AWS SDK call or additional OAuth scope is required.
 */

export interface IdpIdentity {
  subject: string;
  email: string;
  displayName: string;
  orgId: string;
  /** Cognito group names (or equivalent IdP groups) from the verified token. */
  groups: string[];
}

export interface IdpClient {
  authorizationUrl(state: string): Promise<string>;
  exchangeCode(code: string): Promise<IdpIdentity>;
}

interface OidcDiscovery {
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  issuer: string;
}

function readGroups(payload: Record<string, unknown>): string[] {
  const raw = payload["cognito:groups"];
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is string => typeof value === "string");
}

export class OidcIdpClient implements IdpClient {
  private discovery: OidcDiscovery | null = null;

  private async discover(): Promise<OidcDiscovery> {
    if (this.discovery) return this.discovery;
    if (
      config.IDP_AUTHORIZATION_ENDPOINT &&
      config.IDP_TOKEN_ENDPOINT &&
      config.IDP_JWKS_URI &&
      config.IDP_ISSUER
    ) {
      this.discovery = {
        authorization_endpoint: config.IDP_AUTHORIZATION_ENDPOINT,
        token_endpoint: config.IDP_TOKEN_ENDPOINT,
        jwks_uri: config.IDP_JWKS_URI,
        issuer: config.IDP_ISSUER,
      };
      return this.discovery;
    }
    if (!config.IDP_ISSUER) {
      throw new AppError(500, "idp_not_configured", "Identity provider is not configured", false);
    }
    const response = await fetch(
      `${config.IDP_ISSUER.replace(/\/$/, "")}/.well-known/openid-configuration`,
      { cache: "no-store" },
    );
    if (!response.ok) {
      throw new AppError(502, "idp_discovery_failed", "Identity provider is unavailable", false);
    }
    this.discovery = (await response.json()) as OidcDiscovery;
    return this.discovery;
  }

  async authorizationUrl(state: string): Promise<string> {
    const discovery = await this.discover();
    if (!config.IDP_CLIENT_ID || !config.IDP_REDIRECT_URI) {
      throw new AppError(500, "idp_not_configured", "Identity provider is not configured", false);
    }
    const url = new URL(discovery.authorization_endpoint);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", config.IDP_CLIENT_ID);
    url.searchParams.set("redirect_uri", config.IDP_REDIRECT_URI);
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    return url.toString();
  }

  async exchangeCode(code: string): Promise<IdpIdentity> {
    const discovery = await this.discover();
    if (!config.IDP_CLIENT_ID || !config.IDP_REDIRECT_URI) {
      throw new AppError(500, "idp_not_configured", "Identity provider is not configured", false);
    }
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: config.IDP_REDIRECT_URI,
      client_id: config.IDP_CLIENT_ID,
    });
    const headers: Record<string, string> = {
      "content-type": "application/x-www-form-urlencoded",
    };
    if (config.IDP_CLIENT_SECRET) {
      headers.authorization = `Basic ${Buffer.from(
        `${config.IDP_CLIENT_ID}:${config.IDP_CLIENT_SECRET}`,
      ).toString("base64")}`;
    }
    const response = await fetch(discovery.token_endpoint, {
      method: "POST",
      headers,
      body,
      cache: "no-store",
    });
    if (!response.ok) {
      throw new AppError(401, "idp_exchange_failed", "Sign-in could not be completed");
    }
    const token = (await response.json()) as { id_token?: string };
    if (!token.id_token) {
      throw new AppError(401, "idp_exchange_failed", "Sign-in could not be completed");
    }
    const jwks = createRemoteJWKSet(new URL(discovery.jwks_uri));
    const { payload } = await jwtVerify(token.id_token, jwks, {
      issuer: discovery.issuer,
      audience: config.IDP_CLIENT_ID,
    });
    if (typeof payload.sub !== "string") {
      throw new AppError(401, "idp_exchange_failed", "Sign-in could not be completed");
    }
    const orgClaim =
      (typeof payload.org_id === "string" && payload.org_id) ||
      (typeof payload.tid === "string" && payload.tid) ||
      config.IDP_ORG_ID;
    return {
      subject: payload.sub,
      email: typeof payload.email === "string" ? payload.email : "",
      displayName:
        (typeof payload.name === "string" && payload.name) ||
        (typeof payload.preferred_username === "string" && payload.preferred_username) ||
        "User",
      orgId: orgClaim,
      groups: readGroups(payload),
    };
  }
}

let defaultClient: IdpClient | null = null;

export function getIdpClient(): IdpClient {
  if (!defaultClient) {
    if (!isIdpConfigured()) {
      throw new AppError(500, "idp_not_configured", "Identity provider is not configured", false);
    }
    defaultClient = new OidcIdpClient();
  }
  return defaultClient;
}

export function setIdpClientForTests(client: IdpClient | null): void {
  defaultClient = client;
}