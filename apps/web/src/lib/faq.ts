import { unstable_cache } from "next/cache";
import { CMS_TAG, readPublicFaq } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { getFeatureFlags } from "./services";

/**
 * Întrebările frecvente în vitrină (Faza 16c). Flag-ul `faq` se citește la fiecare cerere, în afara cache-ului; întrebările
 * publicate stau în cache cel mult 60 de secunde (eticheta `cms`, invalidată la orice scriere din admin).
 */
export const faqEnabled = (): Promise<boolean> => getFeatureFlags().isEnabled("faq");

export const getPublicFaq = unstable_cache(() => readPublicFaq(getDb()), ["faq-public"], {
  tags: [CMS_TAG],
  revalidate: 60,
});

/** Pagina intră în harta sitului doar cu flag-ul pornit; fals și când nu se poate citi. */
export async function faqInSitemap(): Promise<boolean> {
  try {
    return await faqEnabled();
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi flag-ul întrebărilor pentru sitemap");
    return false;
  }
}
