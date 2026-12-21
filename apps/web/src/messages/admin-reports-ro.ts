/**
 * Textele rapoartelor, ale indicatorilor din Panou, ale exportului și ale rapoartelor programate pe email (doar citire și
 * raportare peste datele existente). Definițiile cifrelor stau în `docs/RAPOARTE.md`. Fără date personale în niciun text.
 */
export const adminReportsRo = {
  title: "Rapoarte",
  description:
    "Cifre despre vânzări, stoc, retururi, cupoane, TVA, clienți și colete. Rapoartele doar citesc datele magazinului: nu schimbă nimic.",
  empty: "Nu există date pentru această perioadă.",
  loadFailed: "Raportul nu se poate încărca acum. Încearcă din nou.",
  period: {
    label: "Perioadă",
    presets: {
      today: "Azi",
      yesterday: "Ieri",
      last7: "Ultimele 7 zile",
      last30: "Ultimele 30 de zile",
      thisMonth: "Luna aceasta",
      lastMonth: "Luna trecută",
    },
    from: "De la",
    to: "Până la",
    format: "AAAA-LL-ZZ",
    apply: "Aplică",
    customLegend: "Interval liber",
    shown: (from: string, to: string) => `Perioada: ${from} – ${to}`,
    compared: (from: string, to: string) => `față de ${from} – ${to}`,
    invalid:
      "Datele trebuie să fie zile care există, în formatul AAAA-LL-ZZ, iar începutul înaintea sfârșitului.",
    tooLong: "Intervalul poate avea cel mult 400 de zile. Restrânge perioada.",
    timeZoneNote: (zone: string) => `Zilele sunt cele din fusul orar al magazinului (${zone}).`,
  },
  variation: {
    versus: "față de perioada anterioară",
    none: "—",
    noneHelp: "Perioada anterioară nu are date de comparat.",
    up: "în creștere",
    down: "în scădere",
    flat: "neschimbat",
  },
  groupings: {
    label: "Grupează",
    day: "Pe zile",
    month: "Pe luni",
    product: "Pe produs",
    category: "Pe categorie",
    brand: "Pe brand",
    county: "Pe județ (livrare)",
  },
  sales: {
    title: "Vânzări",
    description:
      "Comenzile plasate în perioadă (fără cele anulate și fără ciorne). «Vânzări» și «Încasat» sunt două cifre diferite.",
    descriptionNumbers:
      "Comenzile plasate în perioadă (fără cele anulate și fără ciorne): câte sunt și câte bucăți conțin.",
    cards: {
      orders: "Comenzi plasate",
      pieces: "Bucăți",
      sales: "Vânzări",
      collected: "Încasat",
      average: "Valoare medie a comenzii",
    },
    definitions: {
      sales:
        "Vânzări: totalul comenzilor plasate în perioadă, cu TVA și transport, după data plasării.",
      collected:
        "Încasat: plățile confirmate în perioadă minus rambursările confirmate în perioadă, după data plății.",
      lines:
        "La produs, categorie și brand, «Vânzări» e valoarea liniilor de comandă (fără transport, înainte de cupon și de puncte).",
    },
    chartTitle: "Vânzări pe zile",
    chartDescription: (first: string, last: string, total: string) =>
      `Grafic cu vânzările pe zile, între ${first} și ${last}. Total: ${total}.`,
  },
  stock: {
    title: "Stoc",
    description:
      "Cantitățile din depozit, produsele sub prag și cele fără stoc. Aceeași definiție ca în pagina Stoc: Disponibil = Fizică − Angajat − Rezervat.",
    views: { all: "Toate", low: "Sub prag", out: "Fără stoc" },
    cards: {
      managed: "Variante gestionate",
      belowThreshold: "Sub prag",
      outOfStock: "Epuizate",
      remainderOnly: "Doar rest nevandabil",
      value: "Valoarea inventarului",
      missingCost: "Variante fără cost înregistrat",
    },
    costMissing: "cost lipsă",
    costNone: "—",
    valueHelp:
      "Valoarea inventarului = cost de achiziție × cantitatea fizică, rotunjită o dată pe variantă; variantele fără cost nu intră în sumă. Se vede doar cu dreptul de a vedea costul.",
    cutShort:
      "Depozitul are mai multe variante decât se citesc într-un raport (5.000). Precizează căutarea din pagina Stoc.",
    warehouse: (name: string) => `Depozit: ${name}`,
    states: {
      in_stock: "În stoc",
      limited: "Stoc limitat",
      on_order: "La comandă",
      unavailable: "Indisponibil",
      out_of_stock: "Epuizat",
      remainder_only: "Rest nevandabil",
      below_threshold: "Sub prag",
    },
    kinds: { managed: "Gestionat", unmanaged: "Negestionat", digital: "Digital" },
  },
  returns: {
    title: "Retururi",
    description:
      "Retururile cerute în perioadă, pe motiv și pe stare. Valoarea e suma rambursată sau propusă pentru rambursare, stocată pe retur.",
    groupings: { reason: "Pe motiv", status: "Pe stare" },
    reasons: {
      changed_mind: "M-am răzgândit",
      defective: "Produs defect",
      not_as_described: "Diferit de descriere",
      wrong_item: "Produs greșit",
      damaged_in_transit: "Deteriorat în transport",
      other: "Alt motiv",
    },
    statuses: {
      requested: "Cerut",
      approved: "Aprobat",
      awaiting_shipment: "Așteaptă coletul",
      received: "Primit",
      inspected: "Inspectat",
      refunded: "Rambursat",
      rejected: "Respins",
      cancelled: "Anulat",
    },
  },
  discounts: {
    title: "Cupoane și vouchere",
    description:
      "Folosirile de cupoane din perioadă, pe numele cuponului, și operațiile din registrul voucherelor, pe tip. Codurile nu apar niciodată în rapoarte.",
    discountsHeading: "Cupoane",
    vouchersHeading: "Vouchere cadou",
    discountTypes: { percent: "Procent", fixed: "Sumă fixă", free_shipping: "Transport gratuit" },
    voucherTypes: {
      issue: "Emiteri",
      redeem: "Folosiri",
      release: "Eliberări",
      refund: "Restituiri",
      adjust: "Ajustări",
      expire: "Expirări",
      cancel: "Anulări",
    },
    voucherHelp:
      "Efectul asupra soldului: suma cu semn a operațiilor (folosirile scad soldul). Voucherul cadou e o metodă de plată, nu o reducere.",
  },
  vat: {
    title: "TVA de raportat",
    description:
      "TVA-ul deja înregistrat pe facturile emise în perioadă, pe cotă. Nimic nu se recalculează; stornourile se scad.",
    informative:
      "Informativ: nu este document fiscal; sursa de adevăr este programul de facturare.",
    documents: (invoices: number, stornos: number) =>
      `Documente incluse: ${invoices} facturi, ${stornos} stornouri (proformele și documentele simulate nu intră).`,
    mismatch:
      "Atenție: suma pe cote nu coincide cu TVA-ul din antetele facturilor. Nu folosi cifrele; verifică în programul de facturare.",
  },
  customers: {
    title: "Clienți",
    description:
      "Clienți noi și recurenți în perioadă, doar numere agregate (nume, email sau telefon nu apar). Un client nou are prima comandă în perioadă.",
    segments: { new: "Clienți noi", returning: "Clienți recurenți" },
    groupReport: "Vânzări pe grupuri de clienți",
  },
  late: {
    title: "Colete întârziate",
    description:
      "Expedieri neridicate sau nelivrate peste pragul de zile lucrătoare. Doar citire: nu se contactează clientul și nu se schimbă nicio stare.",
    kinds: { not_picked_up: "Neridicat", not_delivered: "Nelivrat" },
    filters: { kind: "Fel", carrier: "Curier", all: "Toate", apply: "Filtrează" },
    threshold: (days: number) =>
      `Prag: ${days} ${days === 1 ? "zi lucrătoare" : "zile lucrătoare"} (se schimbă din Setări → Coș, transport, plată).`,
    since: "De la",
    openOrder: "Deschide comanda",
    empty: "Niciun colet întârziat.",
  },
  columns: {
    period: "Perioadă",
    orders: "Comenzi",
    pieces: "Bucăți",
    sales: "Vânzări",
    collected: "Încasat",
    sku: "SKU",
    title: "Produs",
    label: "Grupă",
    unit: "UM",
    kind: "Tip",
    physical: "Fizic",
    committed: "Angajat",
    reserved: "Rezervat",
    available: "Disponibil",
    state: "Stare",
    costState: "Cost",
    value: "Valoare",
    product: "Produs",
    returns: "Retururi",
    items: "Linii",
    name: "Cupon",
    type: "Tip",
    uses: "Folosiri",
    amount: "Reducere acordată",
    operations: "Operații",
    effect: "Efect asupra soldului",
    rate: "Cota TVA",
    base: "Baza",
    vat: "TVA",
    total: "Total",
    segment: "Segment",
    customers: "Clienți",
    average: "Valoare medie",
    orderNumber: "Comanda",
    carrier: "Curier",
    awb: "AWB",
    elapsed: "Zile lucrătoare scurse",
    startedAt: "De la",
    // valoarea liniilor, la produs, categorie și brand
    salesLines: "Valoare linii",
  },
  noLabel: { category: "Fără categorie", brand: "Fără brand", county: "Fără adresă de livrare" },
  table: {
    totals: "Total",
    pageOf: (page: number, pages: number) => `Pagina ${page} din ${pages}`,
    previous: "Înapoi",
    next: "Înainte",
    rows: (count: number) => `${count.toLocaleString("ro-RO")} rânduri`,
    scrollHint: "Tabelul se derulează pe orizontală.",
    pagination: {
      label: "Paginare",
      previous: "Pagina anterioară",
      next: "Pagina următoare",
      page: (page: number) => `Pagina ${page}`,
      summary: (page: number, pages: number) => `Pagina ${page} din ${pages}`,
    },
  },
  export: {
    csv: "Descarcă CSV pentru Excel",
    xlsxUnavailable: "XLSX nu e disponibil.",
    tooLarge:
      "Exportul are prea multe rânduri (peste 100.000). Restrânge perioada și încearcă din nou.",
    forbidden: "Nu ai permisiunea să exporți acest raport.",
    invalid: "Raportul cerut nu există sau perioada nu e validă.",
    informativeRow:
      "Informativ: nu este document fiscal; sursa de adevăr este programul de facturare.",
    fileNames: {
      sales: "vanzari",
      stock: "stoc",
      returns: "retururi",
      discounts: "cupoane",
      vouchers: "vouchere",
      vat: "tva",
      customers: "clienti",
      late: "colete-intarziate",
    },
  },
  scheduled: {
    title: "Rapoarte programate",
    description:
      "Rezumate pe email, trimise doar către conturi de personal existente care au permisiunea raportului. Emailul conține un rezumat scurt și un link către raport în administrare; nu are fișier atașat și nu conține date personale.",
    readOnly: "Poți vedea configurarea, dar nu o poți modifica.",
    sales: {
      title: "Vânzări",
      help: "Trimis săptămânal (luni, pentru săptămâna încheiată) sau lunar (pe 1, pentru luna încheiată). Destinatarii au nevoie de permisiunea pentru rapoarte financiare.",
    },
    late: {
      title: "Colete întârziate",
      help: "Trimis zilnic, doar dacă există cel puțin un colet întârziat. Destinatarii au nevoie de permisiunea pentru rapoarte.",
    },
    enabled: "Trimite acest raport",
    frequency: "Frecvență",
    frequencies: { weekly: "Săptămânal", monthly: "Lunar" },
    recipients: "Destinatari",
    recipientsHelp:
      "Alege din conturile de personal. Un cont dezactivat, șters sau fără permisiune nu primește nimic, fără eroare.",
    noRecipientEligible: "Niciun cont de personal nu are permisiunea necesară pentru acest raport.",
    save: "Salvează",
    saving: "Se salvează…",
    saved: "Salvat.",
    saveFailed: "Salvarea nu a reușit. Încearcă din nou.",
    unsaved: "Modificări nesalvate",
    ineligible: "fără permisiunea raportului",
    recipientLabel: (name: string, email: string) => `${name} (${email})`,
  },
  email: {
    salesSubject: (store: string, period: string) => `Raport de vânzări – ${store} – ${period}`,
    lateSubject: (store: string, count: number) =>
      `${count === 1 ? "1 colet întârziat" : `${count} colete întârziate`} – ${store}`,
    openReport: "Deschide raportul în administrare",
  },
  dashboard: {
    cardsTitle: "Ultimele 7 zile",
    cardsHelp: "Comparate cu cele 7 zile dinainte.",
    cards: {
      orders: "Comenzi plasate",
      sales: "Vânzări",
      average: "Valoare medie a comenzii",
      paymentsAttention: "Plăți care cer atenție",
      openReturns: "Retururi deschise",
      lateShipments: "Colete întârziate",
      invoiceProblems: "Facturi cu probleme",
    },
    cardFailed: "nu se poate încărca acum",
    chart: {
      title: "Vânzări pe zile, ultimele 30 de zile",
      current: "Ultimele 30 de zile",
      previous: "Cele 30 de zile dinainte",
      tableCaption: "Vânzările pe zile (varianta tabel a graficului)",
      day: "Ziua",
      sales: "Vânzări",
      previousSales: "Perioada anterioară",
      showTable: "Arată tabelul",
      description: (total: string, best: string, bestDay: string) =>
        `Vânzările pe zile în ultimele 30 de zile: total ${total}; cea mai bună zi, ${bestDay}, cu ${best}. Linia punctată arată cele 30 de zile dinainte.`,
    },
  },
} as const;
