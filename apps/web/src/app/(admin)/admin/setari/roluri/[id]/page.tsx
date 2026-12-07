import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ROLE_DESCRIPTION_MAX, ROLE_NAME_MAX } from "@ecom/core";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { PageHeader } from "@/components/admin/page-header";
import { RoleEditor } from "@/components/admin/staff/role-editor";
import { requireAdmin } from "@/lib/admin-page";
import { namedPermissionGroups, selectorGroups } from "@/lib/role-selector";
import { getRoleService } from "@/lib/staff-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.roles;

export const metadata: Metadata = { title: m.title };

/** Un rol: editor pentru cele personalizate pe care le poți modifica, altfel lista permisiunilor, doar de citit. */
export default async function RolePage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "users.manage" });
  const { id } = await params;
  const role = (await getRoleService().listRoles(subject)).find((item) => item.id === id);
  if (!role) notFound();

  const notes = role.editable ? [] : [role.isSystem ? m.systemNote : m.lockedNote];

  return (
    <div className="flex flex-col gap-6">
      <CrumbLabel label={role.name} />
      <Link href="/admin/setari/roluri" className="text-body text-link underline">
        {m.back}
      </Link>
      <PageHeader title={role.name} description={role.description} notes={notes} />
      {role.editable ? (
        <RoleEditor
          key={role.id}
          role={{
            id: role.id,
            name: role.name,
            description: role.description,
            permissions: role.permissions,
            userCount: role.userCount,
          }}
          groups={selectorGroups(subject)}
          nameMax={ROLE_NAME_MAX}
          descriptionMax={ROLE_DESCRIPTION_MAX}
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2" data-role-permissions>
          {namedPermissionGroups(role.permissions).map((group) => (
            <section key={group.area} className="flex flex-col gap-2">
              <h2 className="font-semibold">{group.label}</h2>
              <ul className="flex flex-col gap-1 text-body">
                {group.permissions.map((permission) => (
                  <li key={permission.key} data-permission={permission.key}>
                    {permission.description}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
