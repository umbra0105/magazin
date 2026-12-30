import { pluralRo } from "@ecom/shared/plural";

/**
 * Textele recenziilor în vitrină și în contul clientului (Faza 17b). Motivele respingerii (lista fixă) le vede și clientul, în
 * contul lui. Textul de informare implicit e o CIORNĂ pentru avocat (docs/INTREBARI-AVOCAT.md, secțiunea 17): un magazin îl
 * poate înlocui din «Setări recenzii». Nicio valoare de business nu e scrisă în text (limite, zile): vin ca parametri.
 */
export const reviewReasonsRo = {
  abusive: "Conține limbaj abuziv sau instigator la ură",
  personal_data: "Conține date personale ale unei persoane",
  spam: "Este spam sau publicitate",
  off_topic: "Nu se referă la produs",
  duplicate: "Este un duplicat",
  suspected_fake: "Nu am putut verifica autenticitatea recenziei",
} as const;

/** Textul implicit «Cum verificăm recenziile» (PROVIZORIU: de revizuit de un avocat înainte de lansare). */
export const REVIEW_INFO_DEFAULT_RO =
  "Recenziile sunt scrise de clienții cu cont și se publică după ce le verificăm. Publicăm și recenziile negative: respingem doar pe cele care încalcă regulile (limbaj abuziv, date personale, spam, în afara subiectului, duplicate sau false). Insigna «Achiziție verificată» înseamnă că autorul a cumpărat produsul din acest magazin. Nu oferim nimic în schimbul recenziilor.";

export const reviewsRo = {
  reasons: reviewReasonsRo,
  anonymous: "Anonim",
  verified: "Achiziție verificată",
  ratingLabel: (average: string, count: number) =>
    `Evaluare ${average} din 5, ${pluralRo(count, "recenzie", "recenzii", "de recenzii")}`,
  countText: (count: number) => pluralRo(count, "recenzie", "recenzii", "de recenzii"),
  product: {
    title: "Recenzii clienți",
    summaryLabel: "Rezumatul recenziilor",
    histogramLabel: "Recenzii pe stele",
    starsRow: (stars: number, count: number) =>
      `${stars === 1 ? "1 stea" : `${stars} stele`}: ${pluralRo(count, "recenzie", "recenzii", "de recenzii")}`,
    empty: "Nu sunt recenzii încă. Fii primul care scrie una.",
    write: "Scrie o recenzie",
    signInToWrite: "Autentifică-te ca să scrii o recenzie",
    alreadyWritten: "Ai scris deja o recenzie pentru acest produs.",
    seeMine: "Vezi recenziile mele",
    sortLabel: "Sortează",
    sort: { newest: "Cele mai noi", best: "Cele mai bune", worst: "Cele mai slabe" },
    listLabel: "Lista recenziilor",
    starsOf: (stars: number) => `Evaluare ${stars} din 5`,
    loading: "Se încarcă recenziile…",
    loadError: "Nu am putut încărca recenziile. Încearcă din nou.",
    summaryLink: "Vezi recenziile",
    reply: (storeName: string) => `Răspunsul ${storeName}`,
    published: (date: string) => `Publicată pe ${date}`,
    pagination: {
      label: "Paginile recenziilor",
      previous: "Mai noi",
      next: "Mai vechi",
      of: (page: number, pages: number) => `Pagina ${page} din ${pages}`,
    },
    infoTitle: "Cum verificăm recenziile",
    infoDraftNote: "Text provizoriu.",
  },
  account: {
    nav: "Recenziile mele",
    title: "Recenziile mele",
    lede: "Aici vezi ce ai scris, în ce stare e fiecare recenzie și produsele pe care le poți evalua.",
    toReview: {
      title: "De evaluat",
      empty: "Nu ai produse livrate de evaluat acum.",
      write: "Scrie o recenzie",
    },
    mine: {
      title: "Recenziile mele",
      empty: "Nu ai scris nicio recenzie încă.",
      status: { pending: "În așteptare", approved: "Publicată", rejected: "Respinsă" },
      pendingHelp: "O verificăm înainte să apară public.",
      rejectedBecause: "Motivul respingerii",
      rejectedHelp: "Poți modifica recenzia și o trimitem din nou la verificare.",
      verified: "Achiziție verificată",
      reply: (storeName: string) => `Răspunsul ${storeName}`,
      edit: "Editează",
      delete: "Șterge",
      view: "Vezi produsul",
      sent: (date: string) => `Trimisă pe ${date}`,
    },
    deleteDialog: {
      title: "Ștergi recenzia?",
      text: "Recenzia se șterge definitiv și nu mai poate fi recuperată.",
      confirm: "Șterge recenzia",
      cancel: "Anulează",
      close: "Închide",
    },
    optOut: {
      title: "Cereri de recenzie",
      on: "Primești pe email cereri de a evalua produsele cumpărate.",
      off: "Nu mai primești cereri de recenzie pe email.",
      stop: "Nu mai primi cereri de recenzie",
      resume: "Primește din nou cereri de recenzie",
    },
  },
  form: {
    titleNew: "Scrie o recenzie",
    titleEdit: "Editează recenzia",
    forProduct: (title: string) => `Pentru: ${title}`,
    editNote:
      "După ce o modifici, recenzia trece din nou prin verificare și nu mai apare public până la aprobare.",
    rating: "Evaluarea ta",
    ratingGroup: "Câte stele dai?",
    star: (n: number) => (n === 1 ? "1 stea din 5" : `${n} stele din 5`),
    titleLabel: "Titlu (opțional)",
    bodyLabel: "Recenzia ta",
    bodyHelp: (min: number, max: number) =>
      `Scrie între ${min} și ${max} de caractere, în text simplu. Nu include date personale sau linkuri.`,
    counter: (used: number, max: number) => `${used} din ${max} de caractere`,
    displayName: "Cum să apară numele tău",
    displayChoices: {
      initial: (preview: string) => `Prenume și inițială (${preview})`,
      anonymous: "Anonim",
    },
    submit: "Trimite recenzia",
    save: "Salvează modificările",
    cancel: "Anulează",
    sending: "Se trimite…",
    howItWorks:
      "Recenzia ajunge la noi pentru verificare și apare public abia după aprobare. Publicăm și recenziile negative.",
    fieldErrors: {
      rating: "Alege câte stele dai.",
      title: "Titlul e prea lung.",
      body: (min: number, max: number) =>
        `Textul trebuie să aibă între ${min} și ${max} de caractere.`,
    },
    errors: {
      generic: "Nu am putut trimite recenzia. Încearcă din nou.",
      REVIEW_NOT_ELIGIBLE: "Contul tău nu poate scrie recenzii. Verifică-ți adresa de email.",
      REVIEW_PRODUCT_NOT_FOUND: "Produsul nu mai există.",
      REVIEW_NOT_FOUND: "Recenzia nu mai există.",
      REVIEW_ALREADY_EXISTS:
        "Ai scris deja o recenzie pentru acest produs. O poți edita din contul tău.",
      REVIEW_RATE_LIMITED: "Ai trimis prea multe recenzii azi. Încearcă mâine.",
    } as Readonly<Record<string, string>>,
    summaryProblems: "Verifică câmpurile marcate:",
    successNew: "Mulțumim! Recenzia ta e în așteptare și apare după verificare.",
    successEdit: "Modificările au fost trimise la verificare.",
    backToAccount: "Înapoi la recenziile mele",
    backToProduct: "Înapoi la produs",
  },
  unsubscribe: {
    title: "Cereri de recenzie",
    help: "Apasă butonul ca să nu mai primești cereri de recenzie pe email.",
    button: "Oprește cererile de recenzie",
    done: "Gata, nu vei mai primi cereri de recenzie pe email.",
    doneHelp:
      "Dacă te răzgândești, poți porni din nou cererile din contul tău, la «Recenziile mele».",
    invalid: "Linkul nu mai e valid.",
    invalidHelp: "Poți opri cererile și din contul tău, la «Recenziile mele».",
    toShop: "Înapoi în magazin",
    toAccount: "Mergi în cont",
    // Faza 17c: cererile de recenzie sunt separate de newsletter și de mementourile de coș (fiecare are dezabonarea lui)
    marketingNote:
      "Aceasta oprește doar cererile de recenzie. Ofertele, noutățile și mementourile despre coș se opresc separat: din linkul de dezabonare din acele mesaje sau din contul tău, la «Date personale».",
    toPersonalData: "Date personale",
  },
} as const;
