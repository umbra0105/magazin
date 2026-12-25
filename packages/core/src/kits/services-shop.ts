import type { Kit } from "./types";

/**
 * Kitul «Servicii + magazin»: prezentarea serviciilor, lucrări și magazin, gândit întâi pentru telefon. Neutru: bun pentru
 * orice firmă de servicii.
 */
export const SERVICES_SHOP_KIT: Kit = {
  id: "services-shop",
  name: "Servicii + magazin",
  description:
    "Fotografii mari, serviciile în cerc, lucrări, etape de lucru, produse și cerere de ofertă. Gândit întâi pentru telefon.",
  preset: "atelier",
  sections: [
    "slideshowHero",
    "serviceRing",
    "beforeAfter",
    "gallery",
    "featureBand",
    "processSteps",
    "products",
    "quoteForm",
  ],
};
