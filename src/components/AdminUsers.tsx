"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

interface AdminUser {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "admin";
  access_status: "active" | "revoked";
}

export function AdminUsers({ initialUsers }: { initialUsers: AdminUser[] }) {
  const [users, setUsers] = useState(initialUsers);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const setAccess = async (userId: string, status: "active" | "revoked") => {
    setPendingId(userId);
    setError(null);
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ access_status: status }),
      });
      const data = (await response.json()) as { user?: AdminUser; error?: { message?: string } };
      if (!response.ok || !data.user) {
        throw new Error(data.error?.message ?? "The access change could not be saved.");
      }
      setUsers((current) => current.map((u) => (u.id === userId ? { ...u, ...data.user } : u)));
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : "The access change failed.");
    } finally {
      setPendingId(null);
    }
  };

  return (
    <section className="admin-section" aria-labelledby="users-heading">
      <div className="admin-section-heading">
        <div>
          <h2 id="users-heading">Users</h2>
          <p>Review workspace membership and access status.</p>
        </div>
        <Badge>{users.length} {users.length === 1 ? "member" : "members"}</Badge>
      </div>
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
                  <Badge>{user.role}</Badge>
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
                      onClick={() => void setAccess(user.id, "revoked")}
                    >
                      Revoke
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      className="admin-action-button"
                      loading={pendingId === user.id}
                      loadingLabel="Granting…"
                      onClick={() => void setAccess(user.id, "active")}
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