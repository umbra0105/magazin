import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, RowHeader, TBody, THead, Table, Td, Th, Tr, buttonVariants } from "@ecom/ui";
import type { RoleView } from "@ecom/core";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getRoleService } from "@/lib/staff-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.roles;

export const metadata: Metadata = { title: m.title };

/** «Setări» → «Roluri»: rolurile de sistem (doar de citit) și cele personalizate. Cere `users.manage`. */
export default async function RolesPage() {
  const subject = await requireAdmin({ permission: "users.manage" });
  const roles = await getRoleService().listRoles(subject);
  const custom = roles.filter((role) => !role.isSystem);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} count={roles.length} description={m.description} />
      <div className="flex justify-end">
        <Link href="/admin/setari/roluri/nou" className={buttonVariants()} data-create-role>
          {m.create}
        </Link>
      </div>
      <section className="flex flex-col gap-3" aria-labelledby="roles-custom">
        <h2 id="roles-custom" className="text-section">
          {m.custom}
        </h2>
        {custom.length === 0 ? (
          <EmptyState title={m.empty} />
        ) : (
          <RoleTable label={m.custom} roles={custom} />
        )}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="roles-system">
        <h2 id="roles-system" className="text-section">
          {m.system}
        </h2>
        <RoleTable label={m.system} roles={roles.filter((role) => role.isSystem)} />
      </section>
    </div>
  );
}

function RoleTable({ label, roles }: { label: string; roles: readonly RoleView[] }) {
  return (
    <Table stacked="rows" aria-label={label}>
      <THead>
        <Tr>
          <Th>{m.columns.role}</Th>
          <Th priority="secondary" numeric>
            {m.columns.permissions}
          </Th>
          <Th numeric>{m.columns.accounts}</Th>
        </Tr>
      </THead>
      <TBody>
        {roles.map((role) => (
          <Tr key={role.id} data-role-row={role.name}>
            <RowHeader>
              <span className="flex flex-col">
                <Link
                  href={`/admin/setari/roluri/${role.id}`}
                  className="font-medium break-words text-link underline"
                >
                  {role.name}
                </Link>
                <span className="text-label font-normal text-ink-secondary max-md:line-clamp-1">
                  {role.description}
                </span>
              </span>
            </RowHeader>
            <Td priority="secondary" numeric>
              {role.permissions.length}
            </Td>
            <Td numeric stack="value" className="whitespace-nowrap">
              {m.accountsValue(role.userCount)}
            </Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
