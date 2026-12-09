import { getFeedService, merchantFeedEnabled } from "@/lib/feed";

export const dynamic = "force-dynamic";

/**
 * Feed-ul de produse Google Merchant (`/feed/google.xml`, Faza 17d). Public, fără autentificare și fără cookie-uri (nu citește și
 * nu scrie niciunul). Cu flag-ul `merchantFeed` oprit răspunde 404, ca și cum adresa n-ar exista. Conține doar date publice;
 * prețul e cel de pe pagina produsului.
 */
export async function GET(): Promise<Response> {
  if (!(await merchantFeedEnabled())) return new Response(null, { status: 404 });
  const feed = await getFeedService().getFeed();
  return new Response(feed.xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // rezultatul se ține în serviciu `feed.cacheMinutes` minute; un cache din fața aplicației ar ascunde oprirea flag-ului
      "Cache-Control": "no-cache",
    },
  });
}
