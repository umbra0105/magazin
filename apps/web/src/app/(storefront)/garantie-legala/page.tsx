import type { Metadata } from "next";
import { GUARANTEE_PATH } from "@ecom/shared/legal";
import { Container } from "@ecom/ui";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { LegalGuaranteeFigure } from "@/components/storefront/legal-guarantee";
import { getMessages } from "@/messages";

const m = getMessages().storefront.guarantee;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

// politica de conținut strictă cere randare la fiecare cerere (scripturile primesc nonce)
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return {
    title: m.title,
    description: m.description,
    alternates: { canonical: GUARANTEE_PATH },
  };
}

/** `/garantie-legala`: notificarea armonizată, ca reamintire generală pe site (legătura din subsol). */
export default function LegalGuaranteePage() {
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <Breadcrumbs items={[{ name: crumbs.home, href: "/" }]} current={m.title} />
      <div className="flex max-w-2xl min-w-0 flex-col gap-6">
        <h1 className="heading-display text-headline text-balance">{m.title}</h1>
        <p className="text-ink-secondary">{m.lede}</p>
        <LegalGuaranteeFigure />
      </div>
    </Container>
  );
}
