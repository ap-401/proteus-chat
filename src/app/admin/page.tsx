import Link from "next/link";
import { MessageIcon, SparklesIcon } from "@/components/ui/icons";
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
      <header className="admin-topbar">
        <a className="admin-brand" href="/workspace">
          <span className="admin-brand-mark" aria-hidden="true">
            <SparklesIcon />
          </span>
          <span>{effectiveBrand.brand.workspace_name}</span>
        </a>
        <Link className="ui-button ui-button-secondary admin-back-link" href="/workspace">
          <MessageIcon />
          Back to workspace
        </Link>
      </header>

      <div className="admin-heading">
        <p className="admin-eyebrow">Workspace controls</p>
        <h1>Administration</h1>
        <p>Manage branding, user access, and your organization&apos;s security activity.</p>
      </div>

      <div className="admin-content">
        <BrandEditor initialBrand={effectiveBrand.brand} />
        <AdminUsers initialUsers={users} />
        <AuditTrail records={records} />
      </div>
    </main>
  );
}