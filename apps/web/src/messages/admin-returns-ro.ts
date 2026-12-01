/**
 * Textele adminului pentru retururi (Faza 14): lista, detaliul cu acțiunile fiecărei stări, raportul de motive și secțiunea din
 * comandă. Codurile de eroare ale serviciilor (`RETURN_*`, `REFUND_*`, `PAYMENT_*`) se traduc aici.
 */
export const adminReturnsRo = {
  title: "Retururi",
  description:
    "Cererile de retur ale clienților: aprobare sau respingere, AWB-ul de retur, recepția coletului, inspecția, rambursarea și repunerea pe stoc.",
  empty: "Nu există retururi pentru filtrele alese.",
  searchLabel: "Caută după numărul returului sau al comenzii",
  statusFilter: "Stare",
  all: "Toate",
  filter: "Filtrează",
  report: "Raportul de motive",
  cols: {
    number: "Retur",
    order: "Comanda",
    status: "Stare",
    requested: "Cerut la",
    items: "Linii",
    refund: "Rambursat",
  },
  status: {
    requested: "Cerut",
    approved: "Aprobat",
    awaiting_shipment: "Așteaptă coletul",
    received: "Colet primit",
    inspected: "Inspectat",
    refunded: "Rambursat",
    rejected: "Respins",
    cancelled: "Anulat",
  } as Record<string, string>,
  detail: {
    title: (n: number) => `Retur R-${n}`,
    back: "Toate retururile",
    order: "Comanda",
    customer: "Client",
    contactHidden: "Datele de contact sunt vizibile cu permisiunea de date personale.",
    requested: "Cerut la",
    sendMode: {
      courier: "Clientul trimite cu un curier",
      drop_off: "Clientul aduce coletul la sediu",
    } as Record<string, string>,
    customerNote: "Comentariul clientului",
    items: "Produse returnate",
    colProduct: "Produs",
    colRequested: "Cerut",
    colAccepted: "Acceptat",
    colReason: "Motiv",
    colCondition: "Stare",
    colRefund: "Rambursare",
    voucherProposal: (amount: string) =>
      `Din produsele acceptate, ${amount} revin pe voucherul cadou la confirmare, nu în bani; «Rambursare» arată doar banii. Transportul rambursat se împarte în aceeași proporție cu care a fost plătit.`,
    voucherShare: (amount: string) => `Revenit pe voucherul cadou: ${amount}`,
    voucherForfeited: (amount: string) => `Nerestituit (voucher expirat sau anulat): ${amount}`,
    colStock: "Stoc",
    adminNote: "Notă internă",
    adminNoteHelp: "Nu e vizibilă clientului și nu apare în emailuri.",
    saveNote: "Salvează nota",
    awb: "AWB de retur",
    timeline: "Jurnalul returului",
    internal: "intern",
    visible: "vizibil clientului",
    stornoState: {
      queued: "Stornoul parțial e în coadă",
      covered_by_total: "Acoperit de stornoul total al comenzii",
      not_needed: "Facturarea e oprită: nu e nimic de stornat",
      failed: "Stornoul NU s-a putut pune în coadă: verifică în factură",
    } as Record<string, string>,
    refundStatus: {
      requested: "În curs",
      confirmed: "Confirmată",
      failed: "Eșuată",
      manual_required: "Cere acțiune manuală",
    } as Record<string, string>,
    refundOpen: "Deschide rambursarea",
  },
  actions: {
    approve: "Aprobă returul",
    approveNote: "Notă internă (opțional)",
    reject: "Respinge returul",
    rejectReason: "Motivul respingerii (îl vede clientul)",
    rejectConfirm: "Respinge",
    carrier: "Curier",
    awbNumber: "Număr AWB",
    trackingUrl: "Link de urmărire (opțional)",
    saveAwb: "Salvează AWB-ul",
    awaitDropOff: "Așteptăm coletul (fără AWB)",
    received: "Marchează coletul primit",
    inspectTitle: "Inspecția pe linie",
    acceptedQty: "Cantitate acceptată",
    condition: "Stare constatată",
    resellable: "Se poate revinde",
    saveInspection: "Încheie inspecția",
    refundTitle: "Rambursare",
    refundProducts: "Produse acceptate",
    refundShipping: "Transport rambursat manual (lei)",
    refundShippingHelp: "Transportul NU se adaugă singur. Dacă îl rambursezi, scrie motivul.",
    refundShippingReason: "Motivul pentru transport",
    refundButton: "Rambursează",
    refundHint:
      "Rambursarea trece prin serviciul de rambursări (aceleași permisiuni și aceeași limită pentru Suport). Returul se încheie când rambursarea e confirmată; apoi se emite stornoul parțial.",
    /** `text` e numărul cu substantivul acordat («30 de puncte»). */
    pointsBack: (points: number, text: string) =>
      `${points === 1 ? "Se întoarce" : "Se întorc"} ${text} clientului`,
    pointsDiscount: (amount: string) => `Reducerea din puncte aferentă: ${amount}`,
    restock: "Repune pe stoc",
    restockHint:
      "Doar liniile marcate «se poate revinde», o singură dată, doar pentru produsele cu stoc gestionat.",
    confirmTitle: "Confirmi acțiunea?",
    confirmYes: "Da, continuă",
    confirmNo: "Renunță",
    cancel: "Renunță",
    close: "Închide",
    working: "Se lucrează…",
    done: "Acțiunea s-a încheiat.",
    restocked: (n: number, unmanaged: number) =>
      n === 0 && unmanaged === 0
        ? "Nimic de repus pe stoc: liniile sunt deja repuse sau nu sunt revandabile."
        : `${n} ${n === 1 ? "linie repusă" : "linii repuse"} pe stoc${unmanaged > 0 ? `; ${unmanaged} fără stoc gestionat (nicio acțiune)` : ""}.`,
    refundDone: (amount: string) => `Rambursarea de ${amount} a fost pornită.`,
    refundPointsOnly:
      "Returul a fost închis fără rambursare de bani: punctele folosite s-au întors în cont.",
  },
  conditions: {
    as_new: "Ca nou",
    opened: "Desigilat",
    damaged: "Deteriorat",
    defective: "Defect",
    wrong_item: "Alt produs",
  } as Record<string, string>,
  reasons: {
    changed_mind: "S-a răzgândit",
    defective: "Produs defect",
    not_as_described: "Nu corespunde descrierii",
    wrong_item: "Produs greșit",
    damaged_in_transit: "Deteriorat la transport",
    other: "Alt motiv",
  } as Record<string, string>,
  errors: {
    RETURN_NOT_FOUND: "Returul nu există.",
    RETURN_STATE_INVALID: "Starea returului nu permite această acțiune.",
    RETURN_INPUT_INVALID: "Verifică datele introduse.",
    RETURN_AWB_INVALID: "Datele AWB-ului nu sunt valide.",
    RETURN_INSPECTION_INVALID:
      "Inspecția nu e validă: verifică cantitățile și starea fiecărei linii.",
    RETURN_REFUND_INVALID: "Rambursarea nu se poate face: verifică sumele.",
    RETURN_REFUND_PENDING_OTHER:
      "Comanda are o altă rambursare de retur în așteptare: încheie-o înainte.",
    RETURN_REFUND_INVOICE_PENDING: "Factura comenzii nu e emisă: emite-o înainte de rambursare.",
    RETURN_REFUND_COMPLETES_ORDER:
      "Rambursarea ar acoperi toată suma plătită după stornouri parțiale: cazul cere o decizie contabilă.",
    RETURN_RESTOCK_INVALID: "Repunerea pe stoc se face după inspecție.",
    REFUND_OVER_LIMIT: "Suma depășește limita de rambursare a rolului tău.",
    REFUND_LIMIT_UNAVAILABLE: "Limita de rambursare nu se poate citi: rambursarea e refuzată.",
    REFUND_EXCEEDS_PAID: "Suma depășește ce a rămas de rambursat din plată.",
    REFUND_VOUCHER_LIVE:
      "Suma atinge banii unui voucher cadou cumpărat și încă valabil. Aceștia se întorc doar prin «Retragere voucher», care îl anulează.",
    PAYMENT_NOT_REFUNDABLE: "Comanda nu are o plată încasată de rambursat.",
    forbidden: "Nu ai permisiunea pentru această acțiune.",
    failed: "Acțiunea nu s-a putut face. Încearcă din nou.",
    invalid: "Datele nu sunt valide.",
  } as Record<string, string>,
  reasonReport: {
    title: "Raportul de motive de retur",
    description:
      "Câte retururi, linii și bucăți au fost cerute pe fiecare motiv, în perioada aleasă. «Bucăți» numără doar liniile cu unitate întreagă (buc, sac); unitățile cu zecimale (mp, kg) intră la «linii».",
    from: "De la",
    to: "Până la",
    dateHelp: "AAAA-LL-ZZ",
    status: "Stare",
    allExceptCancelled: "Toate, fără cele anulate",
    cols: { reason: "Motiv", returns: "Retururi", lines: "Linii", pieces: "Bucăți" },
    export: "Descarcă CSV (Excel)",
    empty: "Nu există retururi în perioada aleasă.",
    csvHeader: ["Motiv", "Retururi", "Linii", "Bucăți"] as const,
    invalidDate: "Data nu e validă (AAAA-LL-ZZ).",
  },
  orderSection: {
    title: "Retururi",
    none: "Comanda nu are retururi.",
    open: "Deschide",
    windowNotStarted:
      "Comanda nu e încă ridicată: fereastra de retur a clientului pornește la ridicare.",
    windowOpen: (pickedUp: string, until: string) =>
      `Ridicată pe ${pickedUp}. Clientul poate cere retur până pe ${until}.`,
    windowClosed: (pickedUp: string, until: string) =>
      `Ridicată pe ${pickedUp}. Fereastra de retur s-a încheiat pe ${until}.`,
  },
};

export type AdminReturnsMessages = typeof adminReturnsRo;
