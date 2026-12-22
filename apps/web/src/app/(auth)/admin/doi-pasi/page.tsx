import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@ecom/ui";
import { TwoFactorGate } from "@/components/auth/two-factor-gate";
import { getCurrentResolution } from "@/lib/session";
import { getMessages } from "@/messages";

const m = getMessages().admin.twoFactor;

export const metadata: Metadata = { title: m.setupTitle, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Unde ajunge un administrator fără 2FA când e obligatorie. E în afara cadrului admin (ca să nu se redirecționeze în
 * buclă) și nu arată nimic din administrare. Cine nu are de configurat nimic e trimis mai departe.
 */
export default async function TwoFactorSetupPage() {
  const resolution = await getCurrentResolution();
  if (resolution.status === "ok") redirect("/admin");
  if (resolution.status !== "two-factor-setup-required") {
    redirect("/autentificare?next=%2Fadmin");
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{m.setupTitle}</CardTitle>
        <CardDescription>{m.setupDescription}</CardDescription>
      </CardHeader>
      <CardContent>
        <TwoFactorGate />
      </CardContent>
    </Card>
  );
}
