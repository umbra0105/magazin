import { paginateSitemap, renderSitemap } from "@/lib/seo-files";
import { SITEMAP_HEADERS, collectSitemapEntries } from "@/lib/sitemap-entries";

export const dynamic = "force-dynamic";

/** O pagină a sitemap-ului împărțit (`/sitemap/<n>.xml`); numai când sunt mai multe pagini, altfel 404. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ page: string }> },
): Promise<Response> {
  const match = /^([1-9]\d{0,5})\.xml$/.exec((await params).page);
  if (!match) return new Response(null, { status: 404 });
  const pages = paginateSitemap(await collectSitemapEntries());
  const page = pages.length > 1 ? pages[Number(match[1]) - 1] : undefined;
  if (!page) return new Response(null, { status: 404 });
  return new Response(renderSitemap(page), { headers: SITEMAP_HEADERS });
}
