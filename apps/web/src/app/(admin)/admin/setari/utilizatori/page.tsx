import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffManager } from "@/components/admin/staff/staff-manager";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getInvitationService, getRoleService, getStaffService } from "@/lib/staff-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.staff;

export const metadata: Metadata = { title: m.title };

/** «Setări» → «Utilizatori»: conturile cu acces la administrare, invitațiile și rolurile lor. Cere `users.manage`. */
export default async function StaffPage() {
  const subject = await requireAdmin({ permission: "users.manage" });
  const settings = getSettings();
  const [staff, invitations, roles, inviteHours, locale, timeZone] = await Promise.all([
    getStaffService().listStaff(subject),
    getInvitationService().list(subject),
    getRoleService().listRoles(subject),
    settings.get("auth.adminInviteHours"),
    settings.get("regional.locale"),
    settings.get("regional.timezone"),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} count={staff.length} description={m.description} />
      <StaffManager
        rows={staff}
        invitations={invitations.map(({ expiresAt, ...invitation }) => ({
          ...invitation,
          expiresLabel: formatDateTime(expiresAt, locale, timeZone),
        }))}
        roles={roles
          .filter((role) => role.grantable)
          .map(({ id, name, description }) => ({ id, name, description }))}
        inviteHours={inviteHours}
      />
    </div>
  );
}
