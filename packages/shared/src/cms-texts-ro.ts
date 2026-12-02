/**
 * Textele implicite ale conținutului (Faza 16a), în română. Sunt MESAJE: le folosesc `apps/web/src/messages/ro.ts`, seed-ul
 * (care le salvează ca date editabile din admin) și compoziția de rezervă a paginii de start, ca toate trei să spună la fel.
 * După seed, ce vede vizitatorul vine din baza de date, nu de aici.
 */

/** Semnele care se pot scrie în textele blocurilor; se înlocuiesc la afișare cu valorile din setările magazinului. */
export const CMS_TEXT_TOKENS = { store: "{magazin}", tagline: "{slogan}" } as const;

export const cmsHomeTextsRo = {
  pageTitle: "Pagina de start",
  hero: { button: "Toate produsele" },
  categories: { title: "Categorii", lede: "Alege după ce ai nevoie." },
  featured: {
    title: "Produse recomandate",
    lede: "Alese din catalogul magazinului.",
    all: "Vezi toate produsele",
  },
  brands: { title: "Mărci din magazin", label: "Mărcile produselor din magazin" },
  trust: {
    label: "De ce să alegi acest magazin",
    items: [
      { icon: "truck", title: "Livrare în toată țara", text: "Colete și paleți, cu urmărire." },
      { icon: "shield", title: "Garanție", text: "Cel puțin 24 de luni la echipamente." },
      { icon: "wallet", title: "Plată sigură", text: "Card, transfer sau ramburs." },
      { icon: "headset", title: "Ajutor la alegere", text: "Răspundem la telefon și pe email." },
    ],
  },
} as const;

/** Etichetele linkurilor puse de seed în meniurile din subsol (doar spre pagini care există în aplicație). */
export const cmsMenuLabelsRo = {
  terms: "Termeni și condiții",
  privacy: "Politica de confidențialitate",
} as const;

/** Valorile cu care pornește un bloc nou adăugat din editor. */
export const cmsBlockTextsRo = {
  heroTitle: "{magazin}",
  heroText: "{slogan}",
  categoriesTitle: cmsHomeTextsRo.categories.title,
  productsTitle: cmsHomeTextsRo.featured.title,
  productsLink: cmsHomeTextsRo.featured.all,
  benefitsLabel: cmsHomeTextsRo.trust.label,
  benefitTitle: "Beneficiu",
  brandsTitle: cmsHomeTextsRo.brands.title,
  brandsLabel: cmsHomeTextsRo.brands.label,
  bannerTitle: "Campanie",
  textWithImageTitle: "Despre noi",
} as const;
