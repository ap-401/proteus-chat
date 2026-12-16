import { SignJWT, jwtVerify } from "jose";
import { authSecret, config } from "@/lib/config";
import type { Role } from "@/server/models/user";

const ISSUER = "proteus-chat";
const AUDIENCE = "proteus-workspace";
const DEFAULT_TTL_SECONDS = 8 * 60 * 60;

export interface SessionClaims {
  sub: string;
  org_id: string;
  role: Role;
  email: string;
  display_name: string;
}

/** Issue a stateless session JWT after successful IdP federation. */
export async function signSession(
  claims: SessionClaims,
  ttlSeconds: number = DEFAULT_TTL_SECONDS,
): Promise<string> {
  return new SignJWT({
    org_id: claims.org_id,
    role: claims.role,
    email: claims.email,
    display_name: claims.display_name,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(authSecret());
}

/** Validate a stateless session JWT. Returns null when invalid/expired. */
export async function verifySession(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, authSecret(), {
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.org_id !== "string" ||
      (payload.role !== "user" && payload.role !== "admin")
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      org_id: payload.org_id,
      role: payload.role,
      email: typeof payload.email === "string" ? payload.email : "",
      display_name: typeof payload.display_name === "string" ? payload.display_name : "",
    };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: config.NODE_ENV === "production",
  path: "/",
  maxAge: DEFAULT_TTL_SECONDS,
};