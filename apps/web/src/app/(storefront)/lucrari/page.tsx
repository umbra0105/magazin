import type { Metadata } from "next";
import { loadEnv } from "@ecom/config";
import { Container } from "@ecom/ui";
import Link from "@/components/store-link";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { WorkCards } from "@/components/storefront/portfolio/work-cards";
import { requireFeature } from "@/lib/features";
import { listPortfolioTypes, listPortfolioWorks, portfolioEnabled } from "@/lib/portfolio";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { breadcrumbList, itemList } from "@/lib/structured-data";
import { PORTFOLIO_PATH, portfolioTypeHref, portfolioWorkHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.portfolio;
const home = getMessages().storefront.catalog.breadcrumbs.home;

const CHIP =
  "inline-flex h-11 items-center rounded-full px-5 text-sm font-medium transition-colors duration-(--motion) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
const IDLE = `${CHIP} bg-card text-ink hover:bg-card-hover`;
const CURRENT = `${CHIP} bg-action text-action-fg`;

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
  const [{ storeName }, types] = await Promise.all([getStorefrontChrome(), listPortfolioTypes()]);
  const type = types.find((entry) => entry.slug === tip);
  return {
    title: type ? `${m.title} - ${type.name}` : m.title,
    description: m.description(storeName),
    alternates: { canonical: type ? portfolioTypeHref(type.slug) : PORTFOLIO_PATH },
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
  const works = await listPortfolioWorks(current);
  const base = loadEnv().APP_URL;
  const trail = [{ name: home, href: "/" }];

  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <JsonLdScript
        data={[
          breadcrumbList(base, [...trail, { name: m.title, href: PORTFOLIO_PATH }]),
          ...(works.length > 0
            ? [
                itemList(
                  base,
                  works.map((work) => ({
                    name: work.title,
                    href: portfolioWorkHref(work.slug),
                  })),
                ),
              ]
            : []),
        ]}
      />
      <Breadcrumbs items={trail} current={m.title} />
      <h1 className="heading-display text-headline text-balance">{m.title}</h1>
      {types.length > 0 ? (
        <nav aria-label={m.filterLabel} className="flex flex-wrap gap-2">
          <Link
            href={PORTFOLIO_PATH}
            className={current === "" ? CURRENT : IDLE}
            {...(current === "" && { "aria-current": "page" as const })}
          >
            {m.all}
          </Link>
          {types.map((type) => (
            <Link
              key={type.slug}
              href={portfolioTypeHref(type.slug)}
              className={current === type.slug ? CURRENT : IDLE}
              {...(current === type.slug && { "aria-current": "page" as const })}
            >
              {type.name}
            </Link>
          ))}
        </nav>
      ) : null}
      {works.length === 0 ? (
        <p className="text-lede text-ink-secondary">{m.empty}</p>
      ) : (
        <WorkCards works={works} headingLevel={2} />
      )}
    </Container>
  );
}
