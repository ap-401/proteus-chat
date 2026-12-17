import { describe, expect, it } from "vitest";
import { InMemoryIdentityDirectory } from "@/lib/auth/directory";

function seed() {
  const directory = new InMemoryIdentityDirectory();
  directory.users.set("subject-1", {
    subject: "subject-1",
    username: "user@example.com",
    email: "user@example.com",
    displayName: "User",
    role: "user",
    enabled: true,
    status: "CONFIRMED",
  });
  return directory;
}

describe("identity directory contract", () => {
  it("creates users with the requested role", async () => {
    const directory = seed();
    const created = await directory.createUser({
      email: "new@example.com",
      displayName: "New User",
      role: "power_user",
    });
    expect(created).toMatchObject({
      email: "new@example.com",
      displayName: "New User",
      role: "power_user",
      enabled: true,
    });
    expect(await directory.listUsers()).toHaveLength(2);
  });

  it("updates role and enabled state", async () => {
    const directory = seed();
    await directory.setRole("subject-1", "power_user");
    await directory.setEnabled("subject-1", false);
    const [user] = await directory.listUsers();
    expect(user.role).toBe("power_user");
    expect(user.enabled).toBe(false);
  });

  it("returns not-available for unknown users", async () => {
    const directory = seed();
    await expect(directory.setRole("missing", "admin")).rejects.toMatchObject({
      status: 404,
    });
    await expect(directory.setEnabled("missing", false)).rejects.toMatchObject({
      status: 404,
    });
  });
});