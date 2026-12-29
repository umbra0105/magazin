import type { Metadata } from "next";
import { loadEnv } from "@ecom/config";
import { applyTextTokens } from "@ecom/core";
import { Container } from "@ecom/ui";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { ContactPanel } from "@/components/storefront/contact/contact-panel";
import { contentPageBody } from "@/components/storefront/content-page-body";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { getPlacementPage } from "@/lib/cms";
import { portfolioContactTitle } from "@/lib/portfolio";
import { getSettings } from "@/lib/services";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { breadcrumbList, localBusinessLd } from "@/lib/structured-data";
import { CONTACT_PATH } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.contact;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

// formularul poartă un jeton de timp emis la fiecare afișare: pagina nu se servește din cache
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [chrome, placed] = await Promise.all([getStorefrontChrome(), getPlacementPage("contact")]);
  const title = placed ? applyTextTokens(placed.seoTitle ?? placed.title, chrome) : "";
  const description = placed?.seoDescription
    ? applyTextTokens(placed.seoDescription, chrome)
    : m.description(chrome.storeName);
  return {
    title: title || m.title,
    description,
    alternates: { canonical: CONTACT_PATH },
    ...(placed?.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // «Vreau ceva asemănător»: adresa poartă doar lucrarea; titlul îl pune serverul, numai pentru una publicată
  const work = await portfolioContactTitle((await searchParams)["lucrare"]);
  const initialMessage = work ? getMessages().storefront.portfolio.contactMessage(work) : undefined;
  const [company, chrome, placed] = await Promise.all([
    getSettings().getGroup("company"),
    getStorefrontChrome(),
    getPlacementPage("contact"),
  ]);
  const env = loadEnv();
  // LocalBusiness (Faza 17d): doar când adresa magazinului e completată în setări
  const origin = new URL(env.APP_URL).origin;
  const business = localBusinessLd({
    base: env.APP_URL,
    name: chrome.storeName,
    legalName: company.legalName,
    logo: chrome.logoUrl?.startsWith("/") ? `${origin}${chrome.logoUrl}` : (chrome.logoUrl ?? null),
    address: company.address,
    phone: company.phone.trim(),
    email: company.email.trim(),
  });
  const trail = [{ name: crumbs.home, href: "/" }];
  const jsonLd = (
    <JsonLdScript
      data={[
        breadcrumbList(env.APP_URL, [...trail, { name: m.title, href: CONTACT_PATH }]),
        ...(business ? [business] : []),
      ]}
    />
  );
  const panel = <ContactPanel initialMessage={initialMessage} />;
  if (placed)
    return (
      <>
        {jsonLd}
        {await contentPageBody(placed, {
          placement: "contact",
          content: <Container className="py-8 sm:py-12">{panel}</Container>,
          ...(initialMessage && { initialMessage }),
        })}
      </>
    );
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      {jsonLd}
      <Breadcrumbs items={trail} current={m.title} />
      <h1 className="heading-display text-headline text-balance">{m.title}</h1>
      {panel}
    </Container>
  );
}
