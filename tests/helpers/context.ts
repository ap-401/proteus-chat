import { InMemoryIdentityDirectory, signSession, setIdentityDirectoryForTests } from "@/lib/auth";
import { config } from "@/lib/config";
import { InMemoryObjectStorage } from "@/lib/storage";
import { InMemoryStore } from "@/server/db";
import { createContainer, setContainerForTests, type Container } from "@/server/container";
import type { User } from "@/server/models/user";
import { FakeAiGateway, type FakeGatewayOptions } from "./fakes";
import { makeUser, ORG_A, ORG_B, TEST_MODELS } from "./fixtures";

export interface TestContext {
  container: Container;
  store: InMemoryStore;
  gateway: FakeAiGateway;
  storage: InMemoryObjectStorage;
  alice: User;
  admin: User;
  powerUser: User;
  bob: User;
  revoked: User;
  mallory: User;
}

export async function createTestContext(
  gatewayOptions: FakeGatewayOptions = {},
): Promise<TestContext> {
  const store = new InMemoryStore();
  store.seedModels(TEST_MODELS);
  const gateway = new FakeAiGateway(gatewayOptions);
  const storage = new InMemoryObjectStorage();
  const directory = new InMemoryIdentityDirectory();
  // Seed directory users so role/access management can be exercised without
  // AWS credentials.
  for (const subject of [
    "idp-alice",
    "idp-admin",
    "idp-power",
    "idp-bob",
    "idp-revoked",
    "idp-mallory",
  ]) {
    directory.users.set(subject, {
      subject,
      username: subject,
      email: `${subject}@example.com`,
      displayName: subject,
      role:
        subject === "idp-admin" || subject === "idp-mallory"
          ? "admin"
          : subject === "idp-power"
            ? "power_user"
            : "user",
      enabled: true,
      status: "CONFIRMED",
    });
  }
  setIdentityDirectoryForTests(directory);
  const container = createContainer({ store, gateway, storage, directory });
  setContainerForTests(container);

  const alice = makeUser({
    org_id: ORG_A,
    idp_subject: "idp-alice",
    email: "alice@example.com",
    display_name: "Alice",
    role: "user",
  });
  const admin = makeUser({
    org_id: ORG_A,
    idp_subject: "idp-admin",
    email: "admin@example.com",
    display_name: "Admin",
    role: "admin",
  });
  const powerUser = makeUser({
    org_id: ORG_A,
    idp_subject: "idp-power",
    email: "power@example.com",
    display_name: "Power User",
    role: "power_user",
  });
  const bob = makeUser({
    org_id: ORG_A,
    idp_subject: "idp-bob",
    email: "bob@example.com",
    display_name: "Bob",
    role: "user",
  });
  const revoked = makeUser({
    org_id: ORG_A,
    idp_subject: "idp-revoked",
    email: "revoked@example.com",
    display_name: "Revoked",
    role: "user",
    access_status: "revoked",
  });
  const mallory = makeUser({
    org_id: ORG_B,
    idp_subject: "idp-mallory",
    email: "mallory@example.net",
    display_name: "Mallory",
    role: "admin",
  });

  for (const user of [alice, admin, powerUser, bob, revoked, mallory]) {
    await store.createUser(user);
  }

  return {
    container,
    store,
    gateway,
    storage,
    alice,
    admin,
    powerUser,
    bob,
    revoked,
    mallory,
  };
}

export async function sessionToken(user: User): Promise<string> {
  return signSession({
    sub: user.id,
    org_id: user.org_id,
    role: user.role,
    email: user.email,
    display_name: user.display_name,
  });
}

export async function requestAs(
  user: User | null,
  path: string,
  init: RequestInit = {},
): Promise<Request> {
  const headers = new Headers(init.headers);
  if (user) {
    const token = await sessionToken(user);
    headers.set("cookie", `${config.AUTH_COOKIE_NAME}=${token}`);
  }
  return new Request(`http://test.local${path}`, { ...init, headers });
}

export function jsonRequest(
  user: User | null,
  path: string,
  body: unknown,
  method = "POST",
): Promise<Request> {
  return requestAs(user, path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export interface SseEvent {
  type?: string;
  [key: string]: unknown;
}

export async function readSse(response: Response): Promise<SseEvent[]> {
  const text = await response.text();
  return text
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice(6)) as SseEvent);
}

export function paramsFor(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}