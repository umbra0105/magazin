import { getFeedService, merchantFeedEnabled } from "@/lib/feed";
import { feedResponse } from "@/lib/feed-response";

export const dynamic = "force-dynamic";

/**
 * Feed-ul de produse Google Merchant (`/feed/google.xml`, Faza 17d). Public, fără autentificare și fără cookie-uri (nu citește și
 * nu scrie niciunul). Cu flag-ul `merchantFeed` oprit răspunde 404. Conține doar date publice; prețul e cel de pe pagina produsului.
 */
export async function GET(): Promise<Response> {
  return feedResponse({
    enabled: merchantFeedEnabled,
    getXml: async () => (await getFeedService().getFeed()).xml,
  });
}
