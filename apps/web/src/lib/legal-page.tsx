import type { Metadata } from "next";
import Link from "@/components/store-link";
import { loadEnv } from "@ecom/config";
import { legalPath, type LegalKind } from "@ecom/shared";
import { legalTitlesRo } from "@ecom/shared/legal-texts-ro";
import { Container, StorePill, storeButtonVariants } from "@ecom/ui";
import { LegalArticle } from "@/components/legal/legal-article";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { getMessages } from "@/messages";
import { getPublishedLegalPage, type PublicLegalPage } from "./legal-public";
import { renderLegalHtml } from "./legal-rich-text";
import { getSettings } from "./services";
import { breadcrumbList } from "./structured-data";

/**
 * Ruta publică a unui tip de pagină legală (Faza 16d). Cu versiune publicată: textul ei, re-curățat, indexabil. Fără:
 * pagina provizorie «în curs de redactare», neindexată. Aici nu ajunge nicio ciornă: cititorul public nu le vede.
 */
const m = getMessages().storefront.legalDraft;
const legal = getMessages().storefront.legalPage;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

const provisionalTitle = (kind: LegalKind): string =>
  kind === "terms" ? m.terms : kind === "privacy" ? m.privacy : legalTitlesRo[kind];

/** Termenii și confidențialitatea se deschid din finalizarea comenzii; celelalte, de oriunde. */
const provisionalBack = (kind: LegalKind) =>
  kind === "terms" || kind === "privacy"
    ? { href: "/checkout", label: m.back }
    : { href: "/", label: m.backHome };

function Provisional({ kind }: { kind: LegalKind }) {
  const back = provisionalBack(kind);
  return (
    <Container className="flex flex-col items-start gap-4 py-12" data-legal-provisional>
      <StorePill tone="warning">{m.badge}</StorePill>
      <h1 className="heading-display text-3xl sm:text-4xl">{provisionalTitle(kind)}</h1>
      <p className="max-w-prose text-ink-secondary">{m.lede}</p>
      <Link href={back.href} className={storeButtonVariants({ variant: "secondary" })}>
        {back.label}
      </Link>
    </Container>
  );
}

async function publishedView(page: PublicLegalPage) {
  const [html, regional] = await Promise.all([
    renderLegalHtml(page.contentHtml),
    getSettings().getGroup("regional"),
  ]);
  const date = new Intl.DateTimeFormat(regional.locale, {
    dateStyle: "long",
    timeZone: regional.timezone,
  }).format(new Date(page.effectiveFrom));
  const trail = [{ name: crumbs.home, href: "/" }];
  return (
    <>
      <JsonLdScript
        data={[
          breadcrumbList(loadEnv().APP_URL, [
            ...trail,
            { name: page.title, href: legalPath(page.kind) },
          ]),
        ]}
      />
      <LegalArticle
        kind={page.kind}
        title={page.title}
        meta={legal.version(page.versionNumber, date)}
        html={html}
        breadcrumbs={<Breadcrumbs items={trail} current={page.title} />}
      />
    </>
  );
}

export function legalRoute(kind: LegalKind) {
  return {
    async generateMetadata(): Promise<Metadata> {
      const page = await getPublishedLegalPage(kind);
      if (!page) {
        return { title: provisionalTitle(kind), robots: { index: false, follow: false } };
      }
      const url = legalPath(kind);
      return {
        title: page.title,
        alternates: { canonical: url },
        openGraph: { title: page.title, url },
      };
    },
    async Page() {
      const page = await getPublishedLegalPage(kind);
      return page ? publishedView(page) : <Provisional kind={kind} />;
    },
  };
}
