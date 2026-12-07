import type { Metadata } from "next";
import Link from "next/link";
import { ROLE_DESCRIPTION_MAX, ROLE_NAME_MAX } from "@ecom/core";
import { PageHeader } from "@/components/admin/page-header";
import { RoleEditor } from "@/components/admin/staff/role-editor";
import { requireAdmin } from "@/lib/admin-page";
import { selectorGroups } from "@/lib/role-selector";
import { getMessages } from "@/messages";

const m = getMessages().admin.roles;

export const metadata: Metadata = { title: m.editor.newTitle };

export default async function NewRolePage() {
  const subject = await requireAdmin({ permission: "users.manage" });

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/setari/roluri" className="text-body text-link underline">
        {m.back}
      </Link>
      <PageHeader title={m.editor.newTitle} description={m.editor.newDescription} />
      <RoleEditor
        role={{ id: null, name: "", description: "", permissions: [], userCount: 0 }}
        groups={selectorGroups(subject)}
        nameMax={ROLE_NAME_MAX}
        descriptionMax={ROLE_DESCRIPTION_MAX}
      />
    </div>
  );
}
