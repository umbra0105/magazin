import type { Metadata } from "next";
import { readCheckoutConsent } from "@ecom/core";
import { getDb } from "@ecom/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@ecom/ui";
import { RegisterForm } from "@/components/auth/register-form";
import { readNextPath, redirectIfSignedIn, withNext, type SearchParams } from "@/lib/auth-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().auth.register;

export function generateMetadata(): Metadata {
  return { title: m.metaTitle, robots: { index: false } };
}

export default async function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  const nextPath = await readNextPath(searchParams);
  await redirectIfSignedIn(nextPath);
  const [auth, consent] = await Promise.all([
    getSettings().getGroup("auth"),
    // același text și aceeași versiune ca la comandă; serverul le verifică din nou la creare
    readCheckoutConsent(getDb()),
  ]);
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{m.title}</CardTitle>
        <CardDescription>{m.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <RegisterForm
          nextPath={nextPath}
          minPasswordLength={auth.minPasswordLength}
          requireEmailVerification={auth.requireEmailVerification}
          loginHref={withNext("/autentificare", nextPath)}
          consent={{
            text: consent.text,
            version: consent.version,
            versioned: consent.pages !== null,
          }}
        />
      </CardContent>
    </Card>
  );
}
