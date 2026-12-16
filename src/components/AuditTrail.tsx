import type { AuditRecord } from "@/server/models/audit";

export function AuditTrail({ records }: { records: AuditRecord[] }) {
  return (
    <section className="admin-section" aria-labelledby="audit-heading">
      <h2 id="audit-heading">Audit trail</h2>
      {records.length === 0 ? (
        <p className="empty-state">No security-relevant activity recorded yet.</p>
      ) : (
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
                <td>{new Date(record.created_at).toLocaleString()}</td>
                <td>{record.action}</td>
                <td>{record.actor_id}</td>
                <td>{record.resource ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}