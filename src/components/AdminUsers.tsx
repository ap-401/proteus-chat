"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

interface AdminUser {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "power_user" | "admin";
  access_status: "active" | "revoked";
}

const ROLES: Array<{ value: AdminUser["role"]; label: string }> = [
  { value: "user", label: "User" },
  { value: "power_user", label: "Power User" },
  { value: "admin", label: "Administrator" },
];

export function AdminUsers({ initialUsers }: { initialUsers: AdminUser[] }) {
  const [users, setUsers] = useState(initialUsers);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<AdminUser["role"]>("user");

  const updateUser = async (userId: string, patch: Record<string, unknown>) => {
    setPendingId(userId);
    setError(null);
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await response.json()) as { user?: AdminUser; error?: { message?: string } };
      if (!response.ok || !data.user) {
        throw new Error(data.error?.message ?? "The change could not be saved.");
      }
      setUsers((current) => current.map((u) => (u.id === userId ? { ...u, ...data.user } : u)));
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : "The change failed.");
    } finally {
      setPendingId(null);
    }
  };

  const createUser = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, display_name: displayName, role }),
      });
      const data = (await response.json()) as { user?: AdminUser; error?: { message?: string } };
      if (!response.ok || !data.user) {
        throw new Error(data.error?.message ?? "The user could not be created.");
      }
      setUsers((current) => [...current, data.user as AdminUser]);
      setEmail("");
      setDisplayName("");
      setRole("user");
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "The user could not be created.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <section className="admin-section" aria-labelledby="users-heading">
      <div className="admin-section-heading">
        <div>
          <h2 id="users-heading">Users</h2>
          <p>Manage workspace membership, Cognito role, and access status.</p>
        </div>
        <Badge>
          {users.length} {users.length === 1 ? "member" : "members"}
        </Badge>
      </div>

      <form className="admin-form" onSubmit={(event) => void createUser(event)}>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          Display name
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            required
          />
        </label>
        <label>
          Role
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as AdminUser["role"])}
          >
            {ROLES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" loading={creating} loadingLabel="Creating…">
          Invite user
        </Button>
      </form>

      {error ? (
        <p role="alert" className="admin-error">
          {error}
        </p>
      ) : null}
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Role</th>
              <th scope="col">Access</th>
              <th scope="col">
                <span className="visually-hidden">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td data-label="Name">
                  <strong>{user.display_name}</strong>
                </td>
                <td data-label="Email">{user.email}</td>
                <td data-label="Role">
                  <select
                    aria-label={`Role for ${user.display_name}`}
                    value={user.role}
                    disabled={pendingId === user.id}
                    onChange={(event) => void updateUser(user.id, { role: event.target.value })}
                  >
                    {ROLES.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td data-label="Access">
                  <Badge tone={user.access_status === "active" ? "success" : "danger"}>
                    {user.access_status}
                  </Badge>
                </td>
                <td data-label="Action">
                  {user.access_status === "active" ? (
                    <Button
                      variant="secondary"
                      className="admin-action-button"
                      loading={pendingId === user.id}
                      loadingLabel="Revoking…"
                      onClick={() => void updateUser(user.id, { access_status: "revoked" })}
                    >
                      Revoke
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      className="admin-action-button"
                      loading={pendingId === user.id}
                      loadingLabel="Granting…"
                      onClick={() => void updateUser(user.id, { access_status: "active" })}
                    >
                      Grant access
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}