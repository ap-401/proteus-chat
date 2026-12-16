import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getIdpClient } from "@/lib/auth";
import { STATE_COOKIE } from "@/lib/auth/state";
import { config } from "@/lib/config";
import { route } from "@/lib/errors";

export const runtime = "nodejs";

/** Start the IdP federation handoff (contracts §1). */
export const GET = route(async () => {
  const state = randomBytes(24).toString("base64url");
  const url = await getIdpClient().authorizationUrl(state);
  const response = NextResponse.redirect(url);
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
});