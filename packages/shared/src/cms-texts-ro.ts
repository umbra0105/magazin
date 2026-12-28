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

/** Textele implicite ale blogului (Faza 16c). */
export const cmsBlogTextsRo = {
  /** Autorul unui articol când contul n-are nume. */
  defaultAuthor: "Redacția",
  blockTitle: "Din blog",
} as const;

/** Textele alternative de rezervă ale fotografiilor unei lucrări, când administratorul nu scrie altele (mini-faza `lucrari`). */
export const cmsPortfolioTextsRo = {
  beforeAlt: "Înainte",
  afterAlt: "După",
} as const;

/** Textele cu care pornesc antetul și subsolul temelor de aspect; se editează din «Aspect». */
export const cmsThemeTextsRo = {
  headerCtaLabel: "Cereți o ofertă",
  headerCtaHref: "/contact",
  footerIntro: "",
  footerNavTitle: "Servicii",
  footerInfoTitle: "Firmă și magazin",
  footerLegalTitle: "Informații legale",
} as const;

/** Valorile cu care pornesc secțiunile noi din editor. Texte neutre, pentru orice domeniu. */
export const cmsSectionTextsRo = {
  introText: "Spune aici, în câteva fraze, cine ești și cu ce îți ajuți clienții.",
  cardsTitle: "Ce facem",
  cardTitle: "Serviciu",
  beforeAfterTitle: "Înainte și după",
  before: "Înainte",
  after: "După",
  bandTitle: "Titlul secțiunii",
  ctaTitle: "Vorbim despre proiectul tău?",
  stepsTitle: "Cum lucrăm",
  stepTitle: "Primul pas",
  pointsTitle: "Ce include",
  pointTitle: "Primul punct",
  textTitle: "Titlul secțiunii",
  questionsTitle: "Întrebări frecvente",
  question: "Scrie aici întrebarea",
  answer: "Scrie aici răspunsul.",
  worksTitle: "Lucrările noastre",
  worksLink: "Vezi toate lucrările",
  contactTitle: "Scrie-ne",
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

/**
 * Șabloanele de pagină (Faza 16b): numele, descrierile și textele copiate în ciorna unei pagini la aplicare. `{magazin}`
 * și `{slogan}` se înlocuiesc ATUNCI cu valorile din setări. Texte neutre: un magazin din orice domeniu le poate folosi.
 */
export const cmsTemplateTextsRo = {
  classic: {
    name: "Clasic",
    description: "Aranjamentul paginii de start de la instalare.",
  },
  imageLed: {
    name: "Accent pe imagine",
    description: "Loc pentru imagini mari și o campanie în față.",
    banner: {
      title: "Campanie de sezon",
      text: "Spune aici ce ofertă ai acum.",
      button: "Vezi produsele",
    },
    about: {
      title: "Despre {magazin}",
      text: "Spune aici cine ești și cu ce îți ajuți clienții.",
    },
  },
  catalog: {
    name: "Catalog",
    description: "Produsele sunt primele lucruri văzute.",
    newest: { title: "Cele mai noi", text: "Ultimele produse intrate în catalog." },
  },
} as const;
