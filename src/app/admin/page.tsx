import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminUsers } from "@/components/AdminUsers";
import { AuditTrail } from "@/components/AuditTrail";
import { BrandEditor } from "@/components/BrandEditor";
import { requireServerAdmin } from "@/lib/auth/server";
import { getContainer } from "@/server/container";
import "@/styles/admin.css";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await requireServerAdmin();
  if (!session) redirect("/workspace");

  const { admin, audit, branding } = getContainer();
  const [users, records, effectiveBrand] = await Promise.all([
    admin.listUsers(session.orgId),
    audit.list(session.orgId),
    branding.getEffective(session.orgId),
  ]);

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <h1>Administration</h1>
        <Link href="/workspace">Back to workspace</Link>
      </header>
      <BrandEditor initialBrand={effectiveBrand.brand} />
      <AdminUsers initialUsers={users} />
      <AuditTrail records={records} />
    </main>
  );
}