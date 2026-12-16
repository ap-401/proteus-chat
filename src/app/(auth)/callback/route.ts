import { NextResponse, type NextRequest } from "next/server";
import { getIdpClient, sessionCookieOptions, signSession } from "@/lib/auth";
import { config } from "@/lib/config";
import { route, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logging";
import { isUserActive } from "@/server/models/user";
import { getContainer } from "@/server/container";
import { STATE_COOKIE } from "@/lib/auth/state";

export const runtime = "nodejs";

/**
 * IdP callback: validate the assertion, map it to a provisioned active user,
 * record the sign-in, and issue the stateless session JWT.
 */
export const GET = route(async (request: NextRequest) => {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const stateCookie = request.cookies.get(STATE_COOKIE)?.value;

  if (!code || !state || !stateCookie || state !== stateCookie) {
    throw new ValidationError("Sign-in could not be validated");
  }

  const identity = await getIdpClient().exchangeCode(code);
  const { store, audit } = getContainer();
  const user = await store.getUserByIdpSubject(identity.orgId, identity.subject);

  if (!user || !isUserActive(user)) {
    // Unknown or revoked users are denied (FR-002); do not reveal which.
    logger.warn("sign_in_denied", { orgId: identity.orgId });
    const denied = NextResponse.redirect(new URL("/sign-in?error=access_denied", request.url));
    denied.cookies.delete(STATE_COOKIE);
    return denied;
  }

  await audit.record({
    orgId: user.org_id,
    actorId: user.id,
    action: "sign_in",
    resource: `user:${user.id}`,
  });

  const token = await signSession({
    sub: user.id,
    org_id: user.org_id,
    role: user.role,
    email: user.email,
    display_name: user.display_name,
  });

  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set(config.AUTH_COOKIE_NAME, token, sessionCookieOptions);
  response.cookies.delete(STATE_COOKIE);
  logger.info("sign_in_succeeded", { orgId: user.org_id, actorId: user.id });
  return response;
});

export const dynamic = "force-dynamic";