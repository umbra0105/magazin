import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { loadEnv } from "@ecom/config";
import { richTextToPlain, type PublicWork } from "@ecom/core";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { workPageBody } from "@/components/storefront/portfolio/work-page-body";
import { requireFeature } from "@/lib/features";
import {
  getPortfolioWork,
  otherPortfolioWorks,
  portfolioEnabled,
  portfolioRedirect,
} from "@/lib/portfolio";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { breadcrumbList, faqLd, workLd } from "@/lib/structured-data";
import { PORTFOLIO_PATH, portfolioWorkHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.portfolio;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

const describe = (work: PublicWork): string | undefined =>
  work.seoDescription || richTextToPlain(work.clientRequest, 160) || undefined;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  if (!(await portfolioEnabled())) return {};
  const work = await getPortfolioWork((await params).slug);
  if (!work) return {};
  const title = work.seoTitle || work.title;
  const description = describe(work);
  return {
    title,
    description,
    alternates: { canonical: portfolioWorkHref(work.slug) },
    ...(work.noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: "article",
      title,
      description,
      publishedTime: work.publishedAt,
      ...(work.cover ? { images: [{ url: work.cover.image.src, alt: work.cover.alt }] } : {}),
    },
  };
}

export default async function PortfolioWorkPage({ params }: { params: Params }) {
  await requireFeature("portfolio");
  const { slug } = await params;
  const work = await getPortfolioWork(slug);
  if (!work) {
    const current = await portfolioRedirect(slug);
    if (current) permanentRedirect(portfolioWorkHref(current));
    notFound();
  }
  const [others, { theme }] = await Promise.all([
    otherPortfolioWorks(work.id),
    getStorefrontChrome(),
  ]);
  const base = loadEnv().APP_URL;
  const href = portfolioWorkHref(work.slug);

  return (
    <>
      <JsonLdScript
        data={[
          workLd({
            base,
            href,
            name: work.title,
            description: describe(work) ?? null,
            published: work.publishedAt,
            modified: work.updatedAt,
            locality: work.locality,
            images: [work.cover, ...work.gallery].flatMap((photo) =>
              photo ? [photo.image.src] : [],
            ),
          }),
          breadcrumbList(base, [
            { name: crumbs.home, href: "/" },
            { name: m.title, href: PORTFOLIO_PATH },
            { name: work.title, href },
          ]),
          ...(work.faq.length > 0
            ? [
                faqLd(
                  work.faq.map((item) => ({
                    question: item.question,
                    answerHtml: item.answer,
                  })),
                ),
              ]
            : []),
        ]}
      />
      {await workPageBody(
        work,
        others,
        <h1 className="heading-display text-headline text-balance break-words">{work.title}</h1>,
        theme,
      )}
    </>
  );
}
