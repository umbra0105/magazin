import type { Metadata } from "next";
import { loadEnv } from "@ecom/config";
import { applyTextTokens } from "@ecom/core";
import { Container } from "@ecom/ui";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { contentPageBody } from "@/components/storefront/content-page-body";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { WorkListing } from "@/components/storefront/portfolio/work-listing";
import { getPlacementPage } from "@/lib/cms";
import { requireFeature } from "@/lib/features";
import { listPortfolioTypes, listPortfolioWorks, portfolioEnabled } from "@/lib/portfolio";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { breadcrumbList, itemList } from "@/lib/structured-data";
import { PORTFOLIO_PATH, portfolioTypeHref, portfolioWorkHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.portfolio;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

// funcția se verifică la fiecare cerere; datele vin din cache-ul portofoliului
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

const selectedType = (params: SearchParams): string => {
  const value = params["tip"];
  return (Array.isArray(value) ? value[0] : value) ?? "";
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  if (!(await portfolioEnabled())) return {};
  const tip = selectedType(await searchParams);
  const [chrome, types, placed] = await Promise.all([
    getStorefrontChrome(),
    listPortfolioTypes(),
    getPlacementPage("works"),
  ]);
  const type = types.find((entry) => entry.slug === tip);
  const own = placed ? applyTextTokens(placed.seoTitle ?? placed.title, chrome) : "";
  const title = own || m.title;
  return {
    title: type ? `${title} - ${type.name}` : title,
    description: placed?.seoDescription
      ? applyTextTokens(placed.seoDescription, chrome)
      : m.description(chrome.storeName),
    alternates: { canonical: type ? portfolioTypeHref(type.slug) : PORTFOLIO_PATH },
    ...(placed?.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireFeature("portfolio");
  const tip = selectedType(await searchParams);
  const types = await listPortfolioTypes();
  // un tip necunoscut sau rămas fără lucrări arată toată lista, nu o pagină goală
  const current = types.find((entry) => entry.slug === tip)?.slug ?? "";
  const [works, chrome, placed] = await Promise.all([
    listPortfolioWorks(current),
    getStorefrontChrome(),
    getPlacementPage("works"),
  ]);
  const base = loadEnv().APP_URL;
  const trail = [{ name: crumbs.home, href: "/" }];
  const jsonLd = (
    <JsonLdScript
      data={[
        breadcrumbList(base, [...trail, { name: m.title, href: PORTFOLIO_PATH }]),
        ...(works.length > 0
          ? [
              itemList(
                base,
                works.map((work) => ({ name: work.title, href: portfolioWorkHref(work.slug) })),
              ),
            ]
          : []),
      ]}
    />
  );
  const listing = (
    <WorkListing types={types} current={current} works={works} theme={chrome.theme} />
  );
  if (placed)
    return (
      <>
        {jsonLd}
        {await contentPageBody(placed, {
          placement: "works",
          content: <Container className="flex flex-col gap-8 py-8 sm:py-12">{listing}</Container>,
        })}
      </>
    );

  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      {jsonLd}
      <Breadcrumbs items={trail} current={m.title} />
      <h1 className="heading-display text-headline text-balance">{m.title}</h1>
      {listing}
    </Container>
  );
}
