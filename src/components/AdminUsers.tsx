"use client";

import { useState } from "react";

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
      <h2 id="users-heading">Users</h2>
      {error ? (
        <p role="alert" className="admin-error">
          {error}
        </p>
      ) : null}
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Role</th>
            <th scope="col">Access</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id}>
              <td>{user.display_name}</td>
              <td>{user.email}</td>
              <td>{user.role}</td>
              <td>{user.access_status}</td>
              <td>
                {user.access_status === "active" ? (
                  <button
                    type="button"
                    disabled={pendingId === user.id}
                    onClick={() => void setAccess(user.id, "revoked")}
                  >
                    Revoke
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pendingId === user.id}
                    onClick={() => void setAccess(user.id, "active")}
                  >
                    Grant access
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}