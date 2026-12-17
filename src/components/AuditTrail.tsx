import type { AuditRecord } from "@/server/models/audit";
import { Badge } from "@/components/ui/Badge";

export function AuditTrail({ records }: { records: AuditRecord[] }) {
  return (
    <section className="admin-section" aria-labelledby="audit-heading">
      <div className="admin-section-heading">
        <div>
          <h2 id="audit-heading">Audit trail</h2>
          <p>Review security-relevant activity in this workspace.</p>
        </div>
        <Badge>{records.length} {records.length === 1 ? "event" : "events"}</Badge>
      </div>
      {records.length === 0 ? (
        <p className="empty-state">No security-relevant activity recorded yet.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Action</th>
                <th scope="col">Actor</th>
                <th scope="col">Resource</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td data-label="Time">{new Date(record.created_at).toLocaleString()}</td>
                  <td data-label="Action">
                    <Badge>{record.action}</Badge>
                  </td>
                  <td data-label="Actor" className="admin-monospace">
                    {record.actor_id}
                  </td>
                  <td data-label="Resource">{record.resource ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}