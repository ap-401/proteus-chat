import { cookies } from "next/headers";
import { config } from "@/lib/config";
import { getStore } from "@/server/db";
import { verifySession } from "./jwt";
import type { User } from "@/server/models/user";
import { isUserActive } from "@/server/models/user";
import { hasRole, type Role } from "./roles";

export interface ServerSession {
  user: User;
  orgId: string;
}

/**
 * Server-component session reader. Returns null instead of throwing so pages
 * can render the sign-in surface. Route handlers should use `authenticate`.
 */
export async function getServerSession(): Promise<ServerSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(config.AUTH_COOKIE_NAME)?.value;
  if (!token) return null;
  const claims = await verifySession(token);
  if (!claims) return null;
  const store = getStore();
  const user = await store.getUserById(claims.org_id, claims.sub);
  if (!user || !isUserActive(user)) return null;
  return { user, orgId: claims.org_id };
}

export async function requireServerAdmin(): Promise<ServerSession | null> {
  const session = await getServerSession();
  if (!session || session.user.role !== "admin") return null;
  return session;
}

export async function requireServerRole(required: Role): Promise<ServerSession | null> {
  const session = await getServerSession();
  if (!session || !hasRole(session.user.role, required)) return null;
  return session;
}