import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@ecom/ui";
import { InviteForm } from "@/components/auth/invite-form";
import { getInvitationService } from "@/lib/staff-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.invite;

/** Pagina e personală: nu se indexează, iar jetonul din adresă nu pleacă mai departe prin antetul Referer. */
export const metadata: Metadata = {
  title: m.metaTitle,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

/** `/admin/invitatie/<jeton>`: singura pagină publică de sub `/admin`, în cadrul neutru al autentificării. */
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await getInvitationService().preview(token);

  if (!invitation) {
    return (
      <Card data-invite-invalid>
        <CardHeader>
          <CardTitle as="h1">{m.invalidTitle}</CardTitle>
          <CardDescription>{m.invalid}</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{m.title}</CardTitle>
        <CardDescription>{m.description(invitation.roleName)}</CardDescription>
      </CardHeader>
      <CardContent>
        <InviteForm
          token={token}
          email={invitation.email}
          minPasswordLength={invitation.minPasswordLength}
        />
      </CardContent>
    </Card>
  );
}
