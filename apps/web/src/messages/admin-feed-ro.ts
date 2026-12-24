import { pluralRo } from "@ecom/shared/plural";

/**
 * Textele ecranului «Marketing» → «Feed Merchant» (Faza 17d, docs/17 §13). Nicio valoare de business nu e scrisă în text: plafonul,
 * moneda și duratele vin din setări. Raportul nu are date despre clienți, cost sau stoc.
 */
export const adminFeedRo = {
  crumb: "Feed Merchant",
  title: "Feed Merchant",
  description:
    "Fișierul de produse pe care îl citește Google Merchant Center. Conține doar produsele eligibile, cu prețul de pe pagina produsului. Costul transportului se setează în contul Merchant Center.",
  readOnly:
    "Poți doar să vezi starea feed-ului. Pentru corespondențe, setări și regenerare e nevoie de dreptul de a administra marketingul.",
  viewsLabel: "Vederile feed-ului",
  views: {
    status: "Stare",
    excluded: (n: number) => `Excluse (${n})`,
    categories: "Categorii Google",
    warnings: (n: number) => `Avertizări (${n})`,
  },
  crumbs: { excluded: "Excluse", categories: "Categorii Google", warnings: "Avertizări" },
  settingsLink: "Setări feed",
  cards: {
    label: "Cifre",
    included: "Produse în feed",
    excluded: "Excluse",
    noCategory: "Fără categorie Google",
  },
  address: {
    title: "Adresa feed-ului",
    help: "Aceasta e adresa pe care o adaugi în Merchant Center, la «Feed-uri».",
    copy: "Copiază",
    copied: "Copiat",
    copyFailed: "Nu am putut copia. Selectează adresa și copiaz-o.",
    open: "Deschide",
    generatedAt: (when: string) => `Ultima generare: ${when}`,
    refresh: "Regenerează acum",
    refreshing: "Se regenerează…",
    refreshed: "Feed-ul a fost regenerat.",
    refreshFailed: "Nu am putut regenera feed-ul. Încearcă din nou.",
  },
  overCap: {
    text: (n: number) =>
      `${pluralRo(n, "produs are", "produse au", "de produse au")} un preț peste plafonul de plauzibilitate și ${n === 1 ? "nu este" : "nu sunt"} în feed. Verifică prețul înainte să le adaugi înapoi.`,
    link: "Vezi produsele",
  },
  barcode: {
    missing: (n: number) =>
      `${pluralRo(n, "produs se trimite", "produse se trimit", "de produse se trimit")} fără cod de bare.`,
    invalid: (n: number) =>
      `EAN invalid, nu s-a trimis: ${pluralRo(n, "produs", "produse", "de produse")}.`,
    link: "Vezi produsele",
  },
  warnings: {
    help: "Aceste produse sunt în feed, fără cod de bare. Google poate afișa avertismente pentru produsele de marcă fără GTIN. Un EAN valid completat în produs se trimite automat.",
    listLabel: "Produsele trimise fără cod de bare",
    filter: "Tipul",
    all: "Toate",
    columns: { product: "Produs", warning: "Avertizare" },
    empty: {
      title: "Nicio avertizare",
      description: "Toate produsele din feed au un cod de bare valid.",
    },
    filtered: "Niciun produs nu are această avertizare.",
    codes: {
      no_gtin: "Fără cod de bare",
      invalid_gtin: "EAN invalid, nu s-a trimis",
    } as Readonly<Record<string, string>>,
  },
  preview: {
    title: "Primele 50 de rânduri",
    empty: "Niciun produs în feed încă.",
    label: "Previzualizarea feed-ului, în text",
  },
  excluded: {
    listLabel: "Produsele excluse din feed",
    filter: "Motiv",
    all: "Toate motivele",
    apply: "Filtrează",
    reset: "Șterge filtrul",
    columns: { product: "Produs", reason: "Motiv", price: "Preț" },
    empty: {
      title: "Niciun produs exclus",
      description: "Toate produsele eligibile sunt în feed.",
    },
    filtered: "Niciun produs exclus nu are acest motiv.",
    edit: "Deschide produsul",
    variantSku: (sku: string) => `SKU ${sku}`,
    wholeProduct: "Tot produsul",
  },
  reasons: {
    draft: "Ciornă",
    archived: "Arhivat",
    deleted: "Șters",
    scheduled: "Programat",
    voucher: "Voucher cadou",
    digital: "Produs digital",
    no_price: "Fără preț",
    over_cap: "Peste plafon",
    price_per_measure: "Preț pe unitate de măsură",
    no_image: "Fără imagine",
  } as Readonly<Record<string, string>>,
  categories: {
    help: "Alege pentru fiecare categorie codul sau calea din taxonomia Google. O categorie fără corespondență moștenește de la părinte; produsele fără nicio corespondență rămân în feed, cu avertizare.",
    listLabel: "Corespondența categoriilor cu categoriile Google",
    columns: { category: "Categorie", google: "Categorie Google" },
    field: (name: string) => `Categoria Google pentru ${name}`,
    placeholder: "Cod (de exemplu 632) sau cale",
    inherited: (value: string) => `Moștenit: ${value}`,
    none: "Fără corespondență",
    save: "Salvează",
    saving: "Se salvează…",
    saved: "Salvat",
    clear: "Șterge corespondența",
    empty: { title: "Nicio categorie", description: "Creează întâi categorii în catalog." },
    errors: {
      generic: "Nu am putut salva. Încearcă din nou.",
      invalid: "Categoria Google nu e validă: 1–250 de caractere, fără caractere de control.",
      FEED_CATEGORY_NOT_FOUND: "Categoria nu mai există.",
    } as Readonly<Record<string, string>>,
  },
  settings: {
    crumb: "Setări feed",
    back: "← Înapoi la feed",
    title: "Setări feed",
    description:
      "Pragurile feed-ului. Prețul din feed nu se setează aici: e mereu prețul public de pe pagina produsului.",
    readOnly:
      "Poți doar să vezi setările. Pentru modificări e nevoie de dreptul de a administra marketingul.",
    save: "Salvează setările",
    saving: "Se salvează…",
    unsaved: "Modificări nesalvate",
    saved: "Setările au fost salvate.",
    error: "Nu am putut salva setările. Încearcă din nou.",
    fixErrors: "Corectează câmpurile marcate.",
    invalid: "Valoare invalidă.",
    sections: { cap: "Plafon de preț", refresh: "Reîmprospătare", digital: "Produse digitale" },
    fields: {
      maxPriceMinor: "Plafonul de plauzibilitate al prețului (lei, cu TVA)",
      maxPriceMinorExempt: "Plafonul de plauzibilitate al prețului (lei)",
      cacheMinutes: "Feed-ul se reîmprospătează la fiecare (minute)",
      includeDigital: "Include produsele digitale în feed",
    },
    help: {
      maxPriceMinor:
        "Un produs cu un preț peste această sumă iese din feed și apare în «Excluse», cu alertă. Protejează contul Merchant Center de un preț greșit.",
      cacheMinutes: "Un preț schimbat apare în feed cel târziu după acest interval.",
      includeDigital: "Implicit, produsele digitale nu intră în feed.",
    },
  },
  errors: {
    generic: "Nu am putut face asta acum. Încearcă din nou.",
    FEED_DISABLED: "Funcția «Feed Merchant» e oprită.",
  } as Readonly<Record<string, string>>,
  pagination: {
    label: "Paginile listei",
    previous: "Înapoi",
    next: "Înainte",
    of: (page: number, pages: number) => `Pagina ${page} din ${pages}`,
  },
} as const;
