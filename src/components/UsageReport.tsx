"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

interface UsageRecord {
  id: string;
  user_id: string;
  model_id: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  latency_ms: number;
  created_at: string;
}

interface UsageResponse {
  period: string;
  totals: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    request_count: number;
  };
  records: UsageRecord[];
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export function UsageReport() {
  const [period, setPeriod] = useState(currentMonth());
  const [report, setReport] = useState<UsageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/usage?period=${encodeURIComponent(period)}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as UsageResponse & {
        error?: { message?: string };
      };
      if (!response.ok) throw new Error(data.error?.message ?? "Usage could not be loaded.");
      setReport(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Usage could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="admin-section" aria-labelledby="usage-heading">
      <div className="admin-section-heading">
        <div>
          <h2 id="usage-heading">AI usage</h2>
          <p>Application-recorded usage for this workspace. No prompt content is stored here.</p>
        </div>
        <Badge>{period}</Badge>
      </div>

      <div className="admin-usage-controls">
        <label>
          Month
          <input
            type="month"
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          />
        </label>
        <Button onClick={() => void load()} loading={loading} loadingLabel="Loading…">
          Load usage
        </Button>
      </div>

      {error ? (
        <p role="alert" className="admin-error">
          {error}
        </p>
      ) : null}

      {report ? (
        <>
          <div className="admin-metric-grid">
            <div className="admin-metric">
              <strong>{report.totals.request_count}</strong>
              <span>Requests</span>
            </div>
            <div className="admin-metric">
              <strong>{report.totals.total_tokens.toLocaleString()}</strong>
              <span>Total tokens</span>
            </div>
            <div className="admin-metric">
              <strong>{report.totals.input_tokens.toLocaleString()}</strong>
              <span>Input tokens</span>
            </div>
            <div className="admin-metric">
              <strong>{report.totals.output_tokens.toLocaleString()}</strong>
              <span>Output tokens</span>
            </div>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">User</th>
                  <th scope="col">Model</th>
                  <th scope="col">Tokens</th>
                  <th scope="col">Latency</th>
                </tr>
              </thead>
              <tbody>
                {report.records.map((record) => (
                  <tr key={record.id}>
                    <td data-label="Time">{new Date(record.created_at).toLocaleString()}</td>
                    <td data-label="User">{record.user_id}</td>
                    <td data-label="Model">{record.model_id}</td>
                    <td data-label="Tokens">{record.total_tokens.toLocaleString()}</td>
                    <td data-label="Latency">{record.latency_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}