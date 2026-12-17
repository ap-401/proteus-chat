"use client";

import { useState } from "react";
import type { Model } from "@/server/models/model";
import type { Role } from "@/lib/auth/roles";
import { Button } from "@/components/ui/Button";

const ROLE_OPTIONS: Array<{ value: Role; label: string }> = [
  { value: "user", label: "User" },
  { value: "power_user", label: "Power User" },
  { value: "admin", label: "Administrator" },
];

export function ModelAccess({ initialModels }: { initialModels: Model[] }) {
  const [models, setModels] = useState(initialModels);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (model: Model) => {
    setSavingId(model.id);
    setError(null);
    try {
      const response = await fetch("/api/admin/models", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(model),
      });
      const data = (await response.json()) as { model?: Model; error?: { message?: string } };
      if (!response.ok || !data.model) {
        throw new Error(data.error?.message ?? "The model could not be saved.");
      }
      setModels((current) => current.map((item) => (item.id === model.id ? data.model! : item)));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "The model could not be saved.");
    } finally {
      setSavingId(null);
    }
  };

  const update = (id: string, patch: Partial<Model>) => {
    setModels((current) =>
      current.map((model) => (model.id === id ? { ...model, ...patch } : model)),
    );
  };

  return (
    <section className="admin-section" aria-labelledby="models-heading">
      <div className="admin-section-heading">
        <div>
          <h2 id="models-heading">Model access</h2>
          <p>Set availability and the minimum role required for each model.</p>
        </div>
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
              <th scope="col">Model</th>
              <th scope="col">Provider</th>
              <th scope="col">Available</th>
              <th scope="col">Minimum role</th>
              <th scope="col">
                <span className="visually-hidden">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {models.map((model) => (
              <tr key={model.id}>
                <td data-label="Model">
                  <strong>{model.display_name}</strong>
                  <br />
                  <small>{model.id}</small>
                </td>
                <td data-label="Provider">{model.provider}</td>
                <td data-label="Available">
                  <input
                    type="checkbox"
                    aria-label={`Available: ${model.display_name}`}
                    checked={model.available}
                    onChange={(event) => update(model.id, { available: event.target.checked })}
                  />
                </td>
                <td data-label="Minimum role">
                  <select
                    aria-label={`Minimum role for ${model.display_name}`}
                    value={model.min_role}
                    onChange={(event) =>
                      update(model.id, { min_role: event.target.value as Role })
                    }
                  >
                    {ROLE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td data-label="Action">
                  <Button
                    variant="secondary"
                    loading={savingId === model.id}
                    loadingLabel="Saving…"
                    onClick={() => void save(model)}
                  >
                    Save
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}