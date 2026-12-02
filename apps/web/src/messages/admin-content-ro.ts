import type { BlockType } from "@ecom/core";
import { pluralRo } from "@ecom/shared/plural";

/**
 * Textele administrării conținutului (Faza 16a). Fiecare bloc din registrul nucleului are aici numele, descrierea și
 * eticheta fiecărui câmp: tipul cere o intrare pentru fiecare bloc, iar testul registrului verifică fiecare câmp.
 */

export interface BlockTexts {
  name: string;
  description: string;
  /** Eticheta fiecărui câmp; câmpurile din liste sunt `<listă>.<câmp>`. */
  fields: Readonly<Record<string, string>>;
  hints?: Readonly<Record<string, string>>;
  /** Variantele câmpurilor de alegere, după eticheta câmpului. */
  choices?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

const tokensHint = "Poți scrie {magazin} sau {slogan}: se înlocuiesc cu valorile din setări.";
const linkHint =
  "O adresă din magazin care începe cu «/» sau una externă care începe cu «https://».";

const blocks: Readonly<Record<BlockType, BlockTexts>> = {
  hero: {
    name: "Hero",
    description: "Titlul mare de la începutul paginii, cu un buton și o imagine sau un produs.",
    fields: {
      title: "Titlu",
      text: "Text sub titlu",
      buttonLabel: "Textul butonului",
      buttonHref: "Adresa butonului",
      image: "Imagine",
      featuredProductWhenNoImage: "Fără imagine, arată produsul recomandat",
    },
    hints: { title: tokensHint, buttonHref: linkHint },
  },
  featuredCategories: {
    name: "Categorii evidențiate",
    description: "Plăci spre categorii: primele din meniu sau cele alese de tine.",
    fields: {
      title: "Titlu",
      text: "Text sub titlu",
      mode: "Care categorii",
      count: "Câte categorii",
      categoryIds: "Categoriile alese",
    },
    hints: { categoryIds: "Apar în ordinea bifării; categoriile fără produse active nu se arată." },
    choices: { mode: { auto: "Primele din meniu (automat)", manual: "Alese de mine" } },
  },
  products: {
    name: "Produse",
    description: "O grilă de produse din catalog, cu prețurile de azi.",
    fields: {
      title: "Titlu",
      text: "Text sub titlu",
      source: "Sursa produselor",
      collectionId: "Colecția",
      count: "Câte produse",
      linkLabel: "Textul legăturii «vezi toate»",
      linkHref: "Adresa legăturii",
    },
    hints: { linkHref: linkHint },
    choices: {
      source: { recommended: "Recomandate", new: "Cele mai noi", collection: "Dintr-o colecție" },
    },
  },
  benefitsBar: {
    name: "Bandă de beneficii",
    description: "Între 2 și 6 repere scurte, fiecare cu pictogramă.",
    fields: {
      label: "Numele secțiunii (pentru cititoarele de ecran)",
      items: "Beneficii",
      "items.icon": "Pictogramă",
      "items.title": "Titlu",
      "items.text": "Text",
    },
    choices: {
      "items.icon": {
        truck: "Camion (livrare)",
        shield: "Scut (garanție)",
        wallet: "Portofel (plată)",
        headset: "Căști (ajutor)",
        package: "Colet",
        clock: "Ceas",
        wrench: "Cheie (montaj)",
        phone: "Telefon",
        mail: "Email",
        leaf: "Frunză",
        award: "Premiu",
        refresh: "Săgeți (retur)",
      },
    },
  },
  brands: {
    name: "Mărci",
    description: "Mărcile care au produse active, ca legături.",
    fields: {
      title: "Titlu",
      label: "Numele secțiunii (pentru cititoarele de ecran)",
      mode: "Care mărci",
      count: "Câte mărci",
      brandIds: "Mărcile alese",
    },
    hints: { brandIds: "Apar în ordinea bifării; mărcile fără produse active nu se arată." },
    choices: { mode: { auto: "Cele cu mai multe produse (automat)", manual: "Alese de mine" } },
  },
  campaignBanner: {
    name: "Banner de campanie",
    description: "Un card lat cu imagine, titlu, text și buton. Nu se programează încă.",
    fields: {
      image: "Imagine",
      title: "Titlu",
      text: "Text",
      buttonLabel: "Textul butonului",
      buttonHref: "Adresa butonului",
    },
    hints: { buttonHref: linkHint },
  },
  textWithImage: {
    name: "Text cu imagine",
    description: "O imagine și un text scurt, alăturate.",
    fields: {
      image: "Imagine",
      imagePosition: "Poziția imaginii",
      title: "Titlu",
      text: "Text",
      buttonLabel: "Textul butonului",
      buttonHref: "Adresa butonului",
    },
    hints: { buttonHref: linkHint },
    choices: { imagePosition: { left: "În stânga", right: "În dreapta" } },
  },
  richText: {
    name: "Text liber",
    description: "Text formatat (titluri, liste, legături), fără imagini.",
    fields: { html: "Textul" },
    hints: { html: "Imaginile se pun cu blocul «Text cu imagine»." },
  },
};

export const adminContentRo = {
  blocks,
  crumbs: { newPage: "Pagină nouă", page: "Pagină" },
  pages: {
    title: "Pagini",
    description: "Paginile magazinului, compuse din blocuri. Ciorna nu se vede până la «Publică».",
    create: "Pagină nouă",
    readOnly: "Ai drept doar de citire asupra conținutului.",
    listLabel: "Lista paginilor",
    empty: "Nu există pagini încă.",
    homeBadge: "Pagina de start",
    columns: { title: "Titlu", address: "Adresă", status: "Stare", updated: "Ultima modificare" },
    status: { draft: "Ciornă", published: "Publicată" },
    unpublishedChanges: "Modificări nepublicate",
    edit: (title: string) => `Editează «${title}»`,
    createHome: "Creează pagina de start",
    createHomeHelp:
      "Magazinul afișează compoziția implicită. Creează pagina de start ca să o poți modifica.",
  },
  newPage: {
    title: "Pagină nouă",
    description: "Alege titlul și adresa. Pagina pornește ca ciornă.",
    name: "Titlu",
    slug: "Adresă",
    slugHelp: "Litere mici fără diacritice, cifre și cratimă. Pagina va fi la «/adresa».",
    submit: "Creează ciorna",
    submitting: "Se creează…",
    cancel: "Înapoi la pagini",
  },
  editor: {
    back: "Înapoi la pagini",
    homeTitle: "Pagina de start",
    viewPublished: "Vezi pagina publicată",
    unpublishedChanges: "Ciornă cu modificări nepublicate",
    unsaved: "Modificări nesalvate",
    leaveWarning: "Ai modificări nesalvate în această pagină.",
    saveDraft: "Salvează ciorna",
    publish: "Publică",
    saving: "Se salvează…",
    unpublish: "Retrage din publicare",
    delete: "Șterge pagina",
    settings: "Setările paginii",
    name: "Titlu",
    slug: "Adresă",
    slugHelp: "Pagina va fi la «/adresa».",
    homeAddress: "Pagina de start are adresa «/».",
    seoTitle: "Titlu pentru motoarele de căutare",
    seoTitleHelp: "Gol = titlul paginii.",
    seoDescription: "Descriere pentru motoarele de căutare",
    noindex: "Nu indexa pagina (nu apare în Google și în harta sitului)",
    blocks: "Blocuri",
    noBlocks: "Pagina nu are blocuri. Adaugă primul bloc mai jos.",
    skipped: (n: number) =>
      `${pluralRo(n, "bloc", "blocuri", "de blocuri")} din ciornă nu se pot citi și vor fi eliminate la următoarea salvare.`,
    addType: "Tip de bloc",
    add: "Adaugă bloc",
    blockTitle: (position: number, name: string) => `${position}. ${name}`,
    moveUp: (name: string) => `Mută sus: ${name}`,
    moveDown: (name: string) => `Mută jos: ${name}`,
    moveUpShort: "Mută sus",
    moveDownShort: "Mută jos",
    remove: (name: string) => `Șterge blocul ${name}`,
    removeTitle: "Ștergi blocul?",
    removeText: "Blocul dispare din ciornă. Ce e publicat rămâne până la «Publică».",
    removeConfirm: "Șterge blocul",
    toggleBlock: (name: string) => `Câmpurile blocului ${name}`,
    duplicate: (name: string) => `Duplică blocul ${name}`,
    duplicateShort: "Duplică bloc",
    savePreset: (name: string) => `Salvează ca bloc salvat: ${name}`,
    savePresetShort: "Salvează ca bloc salvat",
    noSummary: "Fără text",
    unpublishTitle: "Retragi pagina din publicare?",
    unpublishText:
      "Vizitatorii nu o vor mai vedea, iar legăturile din meniuri spre ea dispar. Ciorna rămâne.",
    deleteTitle: "Ștergi pagina?",
    deleteText: "Pagina și ciorna ei se șterg definitiv. Imaginile rămân în bibliotecă.",
    cancel: "Anulează",
    close: "Închide",
    live: {
      saved: "Ciorna a fost salvată.",
      published: "Pagina a fost publicată.",
      unpublished: "Pagina a fost retrasă din publicare.",
      moved: (name: string, position: number) => `Blocul ${name} e acum pe poziția ${position}.`,
      removed: (name: string) => `Blocul ${name} a fost șters din ciornă.`,
      added: (name: string) => `Blocul ${name} a fost adăugat la sfârșit.`,
      duplicated: (name: string, position: number) =>
        `Blocul ${name} a fost duplicat; copia e pe poziția ${position}.`,
      templateApplied: (name: string) =>
        `Șablonul «${name}» a fost aplicat în ciornă. Publicul nu s-a schimbat.`,
    },
    errors: {
      generic: "Operația nu a reușit. Încearcă din nou.",
      fix: "Verifică câmpurile marcate.",
      AUTH_FORBIDDEN: "Nu ai dreptul să modifici conținutul.",
    },
  },
  presets: {
    title: "Blocuri salvate",
    description: "Blocuri păstrate ca să le pui din nou în pagini. Fiecare inserare este o copie.",
    listLabel: "Lista blocurilor salvate",
    columns: {
      name: "Nume",
      type: "Tip",
      updated: "Modificat",
      author: "Autor",
      actions: "Acțiuni",
    },
    unknownType: "Tip necunoscut",
    invalid: "Nu mai poate fi inserat",
    nameLabel: "Numele blocului salvat",
    blockInvalid: (reason: string) =>
      `Blocul nu se poate salva: ${reason} Corectează-l în pagină și încearcă din nou.`,
    empty: {
      title: "Nu ai încă blocuri salvate",
      description: "Salvează un bloc din cardul lui, din editorul unei pagini.",
      action: "Deschide paginile",
    },
    save: {
      title: "Salvează ca bloc salvat",
      note: "Se salvează o copie a blocului de acum. Ce schimbi apoi în pagină nu o atinge.",
      confirm: "Salvează blocul",
    },
    insert: {
      title: "Inserează bloc salvat",
      loading: "Se încarcă…",
      empty: "Nu ai încă blocuri salvate. Salvează unul din cardul unui bloc.",
      type: "Tip",
      allTypes: "Toate tipurile",
      label: "Inserează",
      action: (name: string) => `Inserează «${name}»`,
      note: "Se inserează o copie independentă.",
    },
    rename: {
      title: "Redenumește blocul salvat",
      label: "Redenumește",
      action: (name: string) => `Redenumește «${name}»`,
      confirm: "Salvează numele",
    },
    delete: {
      title: "Ștergi blocul salvat?",
      label: "Șterge",
      action: (name: string) => `Șterge «${name}»`,
      text: (name: string) =>
        `«${name}» dispare din listă. Paginile care au deja o copie nu se schimbă.`,
      confirm: "Șterge",
    },
    live: {
      saved: (name: string) => `Blocul a fost salvat ca «${name}».`,
      inserted: (name: string) => `Blocul salvat «${name}» a fost inserat la sfârșit.`,
      renamed: (name: string) => `Blocul salvat se numește acum «${name}».`,
      deleted: (name: string) => `Blocul salvat «${name}» a fost șters.`,
    },
  },
  preview: {
    open: "Previzualizează ciorna",
    saveFirst: "Salvează ciorna ca să vezi modificările.",
    title: "Previzualizare — conținut nepublicat",
    about: (name: string) => `Vezi ciorna salvată a paginii «${name}». Vizitatorii nu o văd.`,
    broken: (n: number) =>
      n === 1
        ? "1 bloc din ciornă nu poate fi afișat și lipsește de aici; la următoarea salvare a ciornei va fi eliminat."
        : `${pluralRo(n, "bloc", "blocuri", "de blocuri")} din ciornă nu pot fi afișate și lipsesc de aici; la următoarea salvare a ciornei vor fi eliminate.`,
    back: "Înapoi la editor",
  },
  templates: {
    legend: "Gol sau pornește de la un șablon",
    empty: { name: "Gol", description: "Fără blocuri. Le adaugi tu." },
    apply: "Aplică un șablon",
    applyTitle: "Aplică un șablon",
    saveFirst: "Salvează ciorna ca să aplici un șablon.",
    pick: "Alege șablonul",
    warning: (n: number) => {
      const replaced =
        n === 0
          ? "Ciorna nu are blocuri; șablonul le adaugă."
          : n === 1
            ? "Blocul din ciornă va fi înlocuit."
            : `Cele ${pluralRo(n, "bloc", "blocuri", "de blocuri")} din ciornă vor fi înlocuite.`;
      return `${replaced} Pe site nu se schimbă nimic până apeși «Publică».`;
    },
    confirm: "Înlocuiește blocurile",
  },
  fields: {
    none: "—",
    yes: "Da",
    chooseImage: "Alege imaginea",
    changeImage: "Schimbă imaginea",
    removeImage: "Scoate imaginea",
    imageAlt: "Text alternativ (obligatoriu)",
    imageAltHelp: "Descrie pe scurt ce se vede în imagine.",
    imageMissing: "Imaginea e aleasă (previzualizarea nu e disponibilă încă).",
    noMediaRight: "Nu ai drept de acces la biblioteca media.",
    addItem: "Adaugă",
    removeItem: (n: number) => `Șterge elementul ${n}`,
    itemTitle: (n: number) => `Elementul ${n}`,
    chooseCollection: "Alege colecția",
    noCollections: "Nu există colecții încă.",
    noCategories: "Nu există categorii încă.",
    noBrands: "Nu există mărci încă.",
  },
  textEditor: {
    toolbar: "Formatarea textului",
    paragraph: "Paragraf",
    title: "Titlu",
    subtitle: "Subtitlu",
    bold: "Aldin",
    italic: "Cursiv",
    bulletList: "Listă cu puncte",
    orderedList: "Listă numerotată",
    quote: "Citat",
    rule: "Linie",
    link: "Link",
    unlink: "Scoate linkul",
    undo: "Anulează modificarea",
    redo: "Refă",
    linkTitle: "Legătură",
    linkAddress: "Adresa legăturii",
    linkApply: "Aplică linkul",
    cancel: "Anulează",
    close: "Închide",
  },
  menus: {
    title: "Meniuri",
    description:
      "Legăturile din subsol și cele de după categorii. O țintă ștearsă sau nepublicată nu se arată în magazin.",
    readOnly: "Ai drept doar de citire asupra conținutului.",
    names: {
      "footer-info": "Subsol: Informații",
      "footer-legal": "Subsol: legal",
      "header-extra": "Meniul de sus, după categorii",
    },
    empty: "Meniul nu are elemente.",
    add: "Adaugă element",
    save: "Salvează meniurile",
    saving: "Se salvează…",
    saved: "Meniurile au fost salvate.",
    nothingToSave: "Nu ai modificări de salvat.",
    unsaved: "Modificări nesalvate",
    leaveWarning: "Ai modificări nesalvate în meniuri.",
    label: "Etichetă",
    type: "Tip de legătură",
    types: {
      page: "Pagină",
      category: "Categorie",
      collection: "Colecție",
      brand: "Marcă",
      product: "Produs",
      url: "Adresă proprie",
    },
    url: "Adresa",
    urlHelp: linkHint,
    target: "Ținta",
    chooseTarget: "Alege ținta",
    changeTarget: "Schimbă ținta",
    noTarget: "Nicio țintă aleasă",
    missing: "țintă lipsă",
    missingHelp: "Elementul nu se arată în magazin până când ținta există și e vizibilă.",
    newTab: "Deschide în filă nouă",
    moveUp: (name: string) => `Mută sus: ${name}`,
    moveDown: (name: string) => `Mută jos: ${name}`,
    moveUpShort: "Mută sus",
    moveDownShort: "Mută jos",
    remove: (name: string) => `Șterge elementul ${name}`,
    removeTitle: "Ștergi elementul?",
    removeText: "Elementul dispare din meniu după salvare.",
    removeConfirm: "Șterge elementul",
    cancel: "Anulează",
    close: "Închide",
    unnamed: "(fără etichetă)",
    picker: {
      title: (type: string) => `Alege: ${type}`,
      search: "Caută după nume",
      submit: "Caută",
      empty: "Nu am găsit nimic.",
      searching: "Se caută…",
      choose: (name: string) => `Alege ${name}`,
    },
    errors: {
      generic: "Salvarea nu a reușit. Încearcă din nou.",
      fix: "Verifică câmpurile marcate.",
      AUTH_FORBIDDEN: "Nu ai dreptul să modifici conținutul.",
    },
  },
};
