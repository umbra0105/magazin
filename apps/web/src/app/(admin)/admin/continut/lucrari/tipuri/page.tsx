import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import { buttonVariants } from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { TypeManager } from "@/components/admin/portfolio/type-manager";
import { requireAdmin } from "@/lib/admin-page";
import { getPortfolioService } from "@/lib/cms-admin";
import { getMessages } from "@/messages";

const all = getMessages().admin.portfolio;
const m = all.type;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Tipurile de lucrări. Cere `content.read` și funcția `portfolio`. */
export default async function PortfolioTypesPage() {
  const subject = await requireAdmin({ permission: "content.read", feature: "portfolio" });
  const rows = await getPortfolioService().listTypes(subject);
  const canWrite = can(subject, "content.write");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.title}
        count={rows.length}
        description={m.description}
        notes={canWrite ? [] : [all.readOnly]}
      />
      <Link
        href="/admin/continut/lucrari"
        className={`${buttonVariants({ variant: "outline" })} w-fit`}
      >
        {m.back}
      </Link>
      <TypeManager rows={rows} canWrite={canWrite} />
    </div>
  );
}
