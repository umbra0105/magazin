import type { Metadata } from "next";
import { applyTextTokens } from "@ecom/core";
import { homePageBody } from "@/components/storefront/home-page-body";
import { getHomePage } from "@/lib/cms";
import { getStorefrontChrome } from "@/lib/storefront-chrome";

// Pagina de start e statică și regenerată (ISR): cadrul, conținutul și catalogul vin din cache cu etichete, invalidate la schimbări.
// valoare literală (Next o citește static); aceeași cu CATALOG_REVALIDATE_SECONDS din lib/storefront-catalog
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const [{ storeName, tagline }, home] = await Promise.all([getStorefrontChrome(), getHomePage()]);
  const values = { storeName, tagline };
  const title = home.seoTitle ? applyTextTokens(home.seoTitle, values) : "";
  const description = home.seoDescription ? applyTextTokens(home.seoDescription, values) : tagline;
  return {
    title: { absolute: title || (tagline ? `${storeName} - ${tagline}` : storeName) },
    description: description || undefined,
    alternates: { canonical: "/" },
    ...(home.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** Pagina de start: pagina «home» publicată din admin (blocuri), cu datele structurate ale magazinului. */
export default async function HomePage() {
  return homePageBody(await getHomePage());
}
