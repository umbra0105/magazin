import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { applyTextTokens } from "@ecom/core";
import { BlockRenderer } from "@/components/blocks/block-renderer";
import { getContentPage } from "@/lib/cms";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import { getStorefrontChrome } from "@/lib/storefront-chrome";

/**
 * Paginile de conținut din admin, la «/<adresă>». Rutele din cod au prioritate (lista adreselor rezervate le păzește). Se
 * servește DOAR varianta publicată: o ciornă, o pagină retrasă sau o adresă inexistentă dau 404.
 */

// valoare literală (Next o citește static); aceeași cu CATALOG_REVALIDATE_SECONDS din lib/storefront-catalog
export const revalidate = 60;

type Params = { slug: string };

// fără pagini generate la build; prima vizită le randează și le ține în cache (ISR), invalidate pe etichete
export function generateStaticParams(): Params[] {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const page = await getContentPage(slug);
  if (!page) return {};
  const values = await getStorefrontChrome();
  const title = applyTextTokens(page.seoTitle ?? page.title, values) || page.title;
  const description = page.seoDescription ? applyTextTokens(page.seoDescription, values) : "";
  return {
    title,
    description: description || undefined,
    alternates: { canonical: `/${page.slug}` },
    openGraph: { title, ...(description ? { description } : {}), url: `/${page.slug}` },
    ...(page.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function ContentPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const page = await getContentPage(slug);
  if (!page) notFound();
  const [chrome, format] = await Promise.all([getStorefrontChrome(), getStorefrontFormat()]);
  return (
    <BlockRenderer
      blocks={page.blocks}
      context={{ chrome, cardLayout: chrome.cardLayout, format, images: page.images }}
      heading={applyTextTokens(page.title, chrome) || page.title}
    />
  );
}
