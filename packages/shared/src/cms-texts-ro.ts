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

/** Textele de pornire ale secțiunilor de prezentare (kit-1): neutre, pentru un magazin din orice domeniu. */
export const cmsShowcaseTextsRo = {
  hero: { title: "{magazin}", text: "{slogan}", button: "Cere o ofertă", second: "Vezi produsele" },
  services: {
    title: "Serviciile noastre",
    link: "Află mai multe",
    items: [
      {
        icon: "design",
        title: "Consultanță",
        text: "Discutăm ce îți dorești și ce se poate face.",
      },
      { icon: "build", title: "Montaj", text: "Montăm ce ai ales, la tine." },
      { icon: "maintenance", title: "Întreținere", text: "Ne ocupăm și după predare." },
    ],
  },
  compare: { title: "Înainte și după", before: "Înainte", after: "După" },
  gallery: { title: "Lucrări" },
  band: { title: "Ce mai facem" },
  steps: {
    title: "Cum lucrăm",
    items: [
      {
        drawing: "visit",
        title: "Vizită",
        text: "Venim la tine, măsurăm și discutăm ce îți dorești.",
      },
      { drawing: "offer", title: "Ofertă", text: "Primești soluția și prețul, în scris." },
      { drawing: "build", title: "Execuție", text: "Lucrăm etapă cu etapă." },
      {
        drawing: "handover",
        title: "Predare",
        text: "Punem totul în funcțiune și îți arătăm cum se folosește.",
      },
    ],
  },
  quote: {
    title: "Cere o ofertă",
    button: "Trimite cererea",
    thanks: "Am primit cererea. Te contactăm în curând.",
  },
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
