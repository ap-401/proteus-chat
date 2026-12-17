import { NextResponse, type NextRequest } from "next/server";
import { getIdpClient, sessionCookieOptions, signSession } from "@/lib/auth";
import { config } from "@/lib/config";
import { route, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logging";
import { isUserActive, roleFromGroups } from "@/server/models/user";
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
  const role = roleFromGroups(identity.groups);

  if (!user || !isUserActive(user) || !role) {
    // Unknown, revoked, or users without a recognized group are denied
    // (FR-002); do not reveal which.
    logger.warn("sign_in_denied", {
      orgId: identity.orgId,
      reason: !role ? "no_recognized_group" : "unknown_or_revoked",
    });
    const denied = NextResponse.redirect(new URL("/sign-in?error=access_denied", request.url));
    denied.cookies.delete(STATE_COOKIE);
    return denied;
  }

  // Cognito is authoritative for the role; mirror it locally at sign-in so
  // request-time authorization stays cheap and group changes take effect the
  // next time the user signs in.
  const synced =
    user.role !== role || user.email !== identity.email || user.display_name !== identity.displayName
      ? await store.syncUserIdentity(user.org_id, user.id, {
          email: identity.email || user.email,
          displayName: identity.displayName || user.display_name,
          role,
        })
      : user;
  const activeUser = synced ?? user;

  await audit.record({
    orgId: activeUser.org_id,
    actorId: activeUser.id,
    action: "sign_in",
    resource: `user:${activeUser.id}`,
  });

  const token = await signSession({
    sub: activeUser.id,
    org_id: activeUser.org_id,
    role,
    email: activeUser.email,
    display_name: activeUser.display_name,
  });

  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set(config.AUTH_COOKIE_NAME, token, sessionCookieOptions);
  response.cookies.delete(STATE_COOKIE);
  logger.info("sign_in_succeeded", { orgId: activeUser.org_id, actorId: activeUser.id });
  return response;
});

export const dynamic = "force-dynamic";