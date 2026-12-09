import { loadEnv } from "@ecom/config";
import { paginateSitemap, renderSitemap, renderSitemapIndex } from "@/lib/seo-files";
import { SITEMAP_HEADERS, collectSitemapEntries } from "@/lib/sitemap-entries";

export const dynamic = "force-dynamic";

/**
 * Sitemap-ul magazinului din date reale. Sub limita protocolului (50.000 de adrese) e un singur fișier; peste ea, `/sitemap.xml`
 * devine indexul, iar paginile stau la `/sitemap/<n>.xml`.
 */
export async function GET(): Promise<Response> {
  const pages = paginateSitemap(await collectSitemapEntries());
  const body =
    pages.length > 1
      ? renderSitemapIndex(loadEnv().APP_URL, pages.length)
      : renderSitemap(pages[0] ?? []);
  return new Response(body, { headers: SITEMAP_HEADERS });
}
