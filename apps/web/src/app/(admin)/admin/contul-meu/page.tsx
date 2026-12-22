import type { Metadata } from "next";
import { getDb } from "@ecom/db";
import { PageHeader } from "@/components/admin/page-header";
import { TwoFactorManage } from "@/components/admin/security/two-factor-manage";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.twoFactor;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** «Contul meu» de administrare: fiecare își vede și își schimbă DOAR contul propriu (fără altă permisiune). */
export default async function MyAdminAccountPage() {
  const subject = await requireAdmin();
  const [user, required] = await Promise.all([
    getDb().user.findUnique({
      where: { id: subject.userId },
      select: { twoFactorEnabled: true },
    }),
    getSettings().get("auth.requireAdminTwoFactor"),
  ]);
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <TwoFactorManage enabled={user?.twoFactorEnabled === true} required={required} />
    </div>
  );
}
