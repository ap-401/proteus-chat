import { NextResponse } from "next/server";
import { sessionCookieOptions } from "@/lib/auth";
import { config } from "@/lib/config";
import { route } from "@/lib/errors";

export const runtime = "nodejs";

/** End the local session (stateless JWT; no server-side session to destroy). */
export const POST = route(async () => {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(config.AUTH_COOKIE_NAME, "", {
    ...sessionCookieOptions,
    maxAge: 0,
  });
  return response;
});