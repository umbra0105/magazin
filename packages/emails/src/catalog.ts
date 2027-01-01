import type { EmailBlock } from "./blocks";
import {
  TEMPLATE_KEYS,
  type MerchantModel,
  type OrderEmailModel,
  type TemplateContext,
  type TemplateDefinition,
  type TemplateKey,
  type TemplateVariable,
} from "./template-model";
import type { EmailTexts } from "./texts";

/**
 * Catalogul șabloanelor emailurilor de comenzi (Faza 11, docs/02 §B8). Fiecare șablon are subiect, titlu și text de început
 * implicite (suprascriibile din admin, doar cu variabilele lui) și un corp care NU se suprascrie. Texte în română; nicio
 * valoare de brand: numele magazinului, datele firmei și linkurile vin din `TemplateContext`.
 *
 * Șabloanele cu declanșator în altă fază (retur, cont, marketing) sunt aici cu previzualizare și trimitere de test, dar
 * `wired: false` și fără regulă de declanșare în nucleu; lista și faza responsabilă sunt în `docs/06` (Faza 11).
 */

const v = (name: string, description: string, sample: string): TemplateVariable => ({
  name,
  description,
  sample,
});

const COMMON = {
  magazin: v("magazin", "Numele magazinului", "Magazin Exemplu"),
  client: v("client", "Numele clientului", "Ana Popescu"),
  numar: v("numar", "Numărul comenzii", "WEB-000123"),
  total: v("total", "Totalul comenzii, cu TVA", "1.234,50 lei"),
  link: v("link", "Linkul către urmărirea comenzii", "https://magazin.exemplu/comanda/urmarire"),
} as const;

const para = (text: string, tone?: "muted" | "strong"): EmailBlock => ({
  type: "paragraph",
  text,
  ...(tone ? { tone } : {}),
});

function linesBlock(order: OrderEmailModel, t: EmailTexts): EmailBlock {
  return {
    type: "lines",
    title: t("email.block.order"),
    rows: order.lines.map((line) => ({
      title: line.title,
      detail: line.detail,
      quantity: line.quantity,
      amount: line.amount,
    })),
    totals: [
      { label: t("email.row.products"), value: order.totals.products },
      ...(order.totals.couponDiscount ? [order.totals.couponDiscount] : []),
      ...(order.totals.pointsDiscount
        ? [{ label: t("email.row.pointsDiscount"), value: order.totals.pointsDiscount }]
        : []),
      { label: t("email.row.shipping"), value: order.totals.shipping },
      ...(order.totals.codFee
        ? [{ label: t("email.row.codFee"), value: order.totals.codFee }]
        : []),
      ...(order.totals.vat === null ? [] : [{ label: "din care TVA", value: order.totals.vat }]),
      ...(order.totals.voucher
        ? [
            {
              label: order.totals.vat === null ? "Total comandă" : "Total comandă (TVA inclus)",
              value: order.totals.total,
            },
            { label: order.totals.voucher.label, value: order.totals.voucher.amount },
            { label: "De plătit", value: order.totals.voucher.payable, strong: true },
            { label: t("email.row.voucherRemaining"), value: order.totals.voucher.remaining },
          ]
        : [
            {
              label: order.totals.vat === null ? "Total de plată" : "Total de plată (TVA inclus)",
              value: order.totals.total,
              strong: true,
            },
          ]),
    ],
  };
}

/** Punctele folosite și cele de primit, în confirmarea comenzii (Faza 15b). */
function loyaltyBlocks(order: OrderEmailModel | null, t: EmailTexts): EmailBlock[] {
  const loyalty = order?.loyalty;
  if (!loyalty) return [];
  const sentences = [
    loyalty.pointsUsed ? t("email.loyalty.used", { puncte: loyalty.pointsUsed }) : "",
    loyalty.pointsToEarn ? t("email.loyalty.earn", { puncte: loyalty.pointsToEarn }) : "",
  ].filter((sentence) => sentence !== "");
  return sentences.length > 0 ? [para(sentences.join(" "))] : [];
}

function paymentDeliveryBlock(order: OrderEmailModel, t: EmailTexts): EmailBlock {
  return {
    type: "keyvalue",
    title: t("email.block.paymentDelivery"),
    rows: [
      {
        label: t("email.row.paymentMethod"),
        value: order.payment.note
          ? `${order.payment.methodLabel}. ${order.payment.note}`
          : order.payment.methodLabel,
      },
      ...(order.delivery.transport
        ? [{ label: t("email.row.transport"), value: order.delivery.transport }]
        : []),
      { label: order.delivery.heading, value: order.delivery.text },
      ...(order.delivery.pickupHoursText
        ? [{ label: t("email.row.pickupHours"), value: order.delivery.pickupHoursText }]
        : []),
      ...(order.delivery.termText
        ? [{ label: "Termen de executare", value: order.delivery.termText }]
        : []),
    ],
  };
}

function merchantRows(merchant: MerchantModel): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [
    { label: "Denumire", value: merchant.legalName || merchant.name },
    { label: "CUI", value: merchant.vatId },
    { label: "Număr de înregistrare la Registrul Comerțului", value: merchant.tradeRegisterNo },
    { label: "Sediul", value: merchant.address },
    { label: "Telefon", value: merchant.phone },
    { label: "Email", value: merchant.email },
  ];
  return rows.filter((row) => row.value.trim() !== "");
}

/** Textul formularului-model de retragere (modelul european), ca text simplu, cu datele comerciantului din setări. */
function withdrawalFormLines(merchant: MerchantModel, orderNumber: string): string[] {
  const to = [merchant.legalName || merchant.name, merchant.address, merchant.email]
    .filter((part) => part.trim() !== "")
    .join(", ");
  return [
    `Către: ${to}`,
    `Vă informez prin prezenta că renunț la contractul de vânzare a următoarelor produse: ______________________ (comanda ${orderNumber}).`,
    "Comandat la data de: __________ / primit la data de: __________",
    "Numele consumatorului: ______________________",
    "Adresa consumatorului: ______________________",
    "Semnătura consumatorului (doar dacă formularul este pe hârtie): __________",
    "Data: __________",
  ];
}

function complaintsParagraphs(context: TemplateContext): string[] {
  const { merchant, legal } = context;
  const contact = [merchant.email, merchant.phone]
    .filter((part) => part.trim() !== "")
    .join(" sau ");
  const out = [
    contact
      ? `Pentru reclamații, ne poți scrie sau suna la ${contact}.`
      : "Pentru reclamații, ne poți contacta la datele din acest email.",
    "Dacă nu ajungem la o înțelegere, poți apela la soluționarea alternativă a litigiilor (SAL) a ANPC.",
  ];
  const links = [
    legal.anpcUrl ? `ANPC: ${legal.anpcUrl}` : "",
    legal.salUrl ? `Soluționarea alternativă a litigiilor (SAL): ${legal.salUrl}` : "",
  ].filter((line) => line !== "");
  return [...out, ...links];
}

/**
 * Informațiile precontractuale din emailul de confirmare: identitatea comerciantului, produsele, prețul total cu taxe și
 * costul livrării, plata, livrarea și termenul, dreptul de retragere, formularul-model, garanția, reclamațiile. Formulările
 * juridice deschise sunt prudente și marcate în `docs/INTREBARI-AVOCAT.md` §9; nu se citează temeiuri legale.
 */
function confirmationLegalBlocks(context: TemplateContext, order: OrderEmailModel): EmailBlock[] {
  const blocks: EmailBlock[] = [
    { type: "keyvalue", title: "Cine ți-a vândut", rows: merchantRows(context.merchant) },
    {
      type: "section",
      title: "Dreptul de retragere (14 zile)",
      paragraphs: [
        "Ai dreptul să te retragi din contract, fără să dai vreun motiv, în 14 zile de la primirea produselor. Pentru a te retrage, ne comunici hotărârea ta în mod clar (de exemplu prin email) sau folosești formularul-model de mai jos.",
        order.hasOnOrderLines
          ? "Comanda ta conține produse «La comandă» (aduse special pentru tine), care sunt o excepție de la dreptul de retragere de 14 zile: pentru ele, condițiile sunt cele comunicate înainte de comandă; ne poți scrie pentru lămuriri."
          : "Excepție: produsele marcate «La comandă» (aduse special pentru tine). Comanda aceasta nu conține astfel de produse.",
      ],
    },
    ...(order.withdrawalLink
      ? [
          {
            type: "link",
            text: "Te poți retrage și online, fără cont: completezi datele, apeși «Confirmați retragerea» și primești pe email confirmarea, cu data și ora.",
            label: "Retrageți-vă din contract aici",
            link: order.withdrawalLink,
          } satisfies EmailBlock,
        ]
      : []),
    {
      type: "section",
      title: "Formularul-model de retragere",
      paragraphs: withdrawalFormLines(context.merchant, order.number),
    },
    {
      type: "section",
      title: "Garanția legală",
      paragraphs: [
        "Produsele beneficiază de garanția legală de conformitate. Durata și condițiile ei sunt cele prevăzute de lege; dacă un produs nu corespunde comenzii, ne poți scrie și îți răspundem.",
      ],
    },
    ...(order.guarantee
      ? [
          {
            type: "link" as const,
            text: "Ai garanție legală de conformitate de minimum doi ani pentru bunurile cumpărate. Notificarea Uniunii Europene:",
            label: "Drepturile tale privind garanția legală",
            link: order.guarantee.link,
          },
          {
            type: "link" as const,
            text: "Mai multe despre drepturile tale în Uniunea Europeană:",
            label: "pagina «Your Europe» despre garanții",
            link: order.guarantee.euLink,
          },
        ]
      : []),
    {
      type: "section",
      title: "Reclamații și soluționarea litigiilor",
      paragraphs: complaintsParagraphs(context),
    },
  ];
  return blocks;
}

/** Produsele digitale: regula accesului și bifa legală reluată (dovada acordului, pe suport durabil). Fără link de conținut. */
function digitalBlocks(order: OrderEmailModel, t: EmailTexts): EmailBlock[] {
  const digital = order.digital;
  if (!digital) return [];
  const rule =
    digital.accessRule === "after_delivery"
      ? t("email.digital.afterDelivery")
      : t("email.digital.afterPayment");
  return [
    {
      type: "section",
      title: t("email.digital.title"),
      paragraphs: [
        rule,
        ...(digital.consentText
          ? [`Ai acceptat, separat de termeni: «${digital.consentText}»`]
          : []),
      ],
    },
  ];
}

function orderBody(context: TemplateContext, t: EmailTexts): EmailBlock[] {
  const { order } = context;
  if (!order) return [];
  return [linesBlock(order, t), paymentDeliveryBlock(order, t), ...digitalBlocks(order, t)];
}

const customerVars = (...extra: TemplateVariable[]): TemplateVariable[] => [
  COMMON.magazin,
  COMMON.client,
  COMMON.numar,
  COMMON.total,
  COMMON.link,
  ...extra,
];

const trackButton = (context: TemplateContext, label: string): EmailBlock[] =>
  context.vars["link"] ? [{ type: "button", label, link: context.vars["link"] }] : [];

const DEFINITIONS: readonly TemplateDefinition[] = [
  {
    key: "order.confirmation",
    label: "Confirmare comandă",
    description:
      "Trimis la plasarea comenzii. Conține informațiile precontractuale cerute de lege; acestea nu se pot scoate prin suprascriere.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(v("metodaPlata", "Metoda de plată aleasă", "Ramburs")),
    defaultSubject: "Comanda {{numar}} a fost înregistrată – {{magazin}}",
    heading: "Am primit comanda ta",
    preview: "Comanda {{numar}} a fost înregistrată.",
    defaultIntro:
      "Mulțumim pentru comandă! Am înregistrat comanda {{numar}}, în valoare de {{total}}. Mai jos găsești tot ce trebuie să știi despre ea.",
    build: (context, t) => [
      ...orderBody(context, t),
      ...loyaltyBlocks(context.order, t),
      ...trackButton(context, t("email.button.track")),
      ...(context.order ? confirmationLegalBlocks(context, context.order) : []),
    ],
  },
  {
    key: "order.proforma",
    label: "Proformă (transfer bancar)",
    description:
      "Trimis la plasarea unei comenzi cu transfer bancar: datele de plată și termenul până la care ținem produsele rezervate. Factura PDF vine din Oblio.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(v("termen", "Termenul de plată", "luni, 24 noiembrie 2026, ora 23:59")),
    defaultSubject: "Plata comenzii {{numar}} prin transfer bancar – {{magazin}}",
    heading: "Datele pentru plata prin transfer bancar",
    preview: "Plătește comanda {{numar}} până la {{termen}}.",
    defaultIntro:
      "Ai ales plata prin transfer bancar pentru comanda {{numar}}. Plătește suma de {{total}} până la {{termen}}; până atunci îți rezervăm produsele, iar după termen comanda se anulează automat.",
    build: (context, t) => [
      {
        type: "keyvalue",
        title: t("email.proforma.title"),
        rows: [
          {
            label: t("email.proforma.beneficiary"),
            value: context.merchant.legalName || context.merchant.name,
          },
          { label: t("email.proforma.iban"), value: context.merchant.iban },
          { label: t("email.proforma.bank"), value: context.merchant.bankName },
          { label: "Suma de plată", value: context.vars["total"] ?? "" },
          {
            label: t("email.proforma.reference"),
            value: t("email.proforma.referenceValue", { numar: context.vars["numar"] ?? "" }),
          },
          { label: t("email.proforma.deadline"), value: context.vars["termen"] ?? "" },
        ].filter((row) => row.value.trim() !== ""),
      },
      ...trackButton(context, t("email.button.track")),
    ],
  },
  {
    key: "order.payment_received",
    label: "Plată primită",
    description: "Trimis când plata comenzii a fost confirmată (card sau transfer bancar).",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(),
    defaultSubject: "Am primit plata pentru comanda {{numar}} – {{magazin}}",
    heading: "Plata a fost primită",
    preview: "Plata pentru comanda {{numar}} a fost confirmată.",
    defaultIntro:
      "Am primit plata de {{total}} pentru comanda {{numar}}. Comanda ta este confirmată și trece la pregătire.",
    build: (context, t) => [
      ...orderBody(context, t),
      ...trackButton(context, t("email.button.track")),
    ],
  },
  {
    key: "order.payment_failed",
    label: "Plată eșuată",
    description:
      "Trimis când o plată cu cardul eșuează. Conține linkul «reîncearcă plata», valabil cât timp comanda rămâne în așteptare.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(
      v(
        "linkPlata",
        "Linkul pentru reîncercarea plății",
        "https://magazin.exemplu/comanda/plateste/exemplu",
      ),
      v("termen", "Până când poți reîncerca plata", "marți, 25 noiembrie 2026, ora 12:00"),
    ),
    defaultSubject: "Plata comenzii {{numar}} nu a reușit – {{magazin}}",
    heading: "Plata nu a reușit",
    preview: "Poți reîncerca plata comenzii {{numar}}.",
    defaultIntro:
      "Plata cu cardul pentru comanda {{numar}} nu a reușit. Nu ți s-a luat nicio sumă. Poți reîncerca până la {{termen}}; produsele nu sunt rezervate între încercări.",
    build: (context, t) => [
      ...(context.vars["linkPlata"]
        ? [
            {
              type: "button",
              label: t("email.button.retryPayment"),
              link: context.vars["linkPlata"],
            } satisfies EmailBlock,
          ]
        : []),
      para(t("email.paymentFailed.note"), "muted"),
      ...orderBody(context, t),
    ],
  },
  {
    key: "order.processing",
    label: "Comandă în procesare",
    description: "Trimis când comanda trece în procesare (pregătire).",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(),
    defaultSubject: "Comanda {{numar}} este în pregătire – {{magazin}}",
    heading: "Comanda ta este în pregătire",
    preview: "Pregătim comanda {{numar}}.",
    defaultIntro: "Am început pregătirea comenzii {{numar}}. Te anunțăm când este expediată.",
    build: (context, t) => [
      ...orderBody(context, t),
      ...trackButton(context, t("email.button.track")),
    ],
  },
  {
    key: "order.shipped",
    label: "Comandă expediată",
    description:
      "Trimis la evenimentul «comandă expediată», cu AWB-ul dacă există. Declanșatorul e legat de eveniment; AWB-ul vine din expedierea comenzii (Faza 12).",
    audience: "customer",
    wired: true,
    phaseNote:
      "Evenimentul `order.shipped` (cu `awb` și `carrier` în date) se scrie la expedierea comenzii (Faza 12): la AWB manual și la preluarea coletului de către curier.",
    variables: customerVars(
      v("curier", "Numele curierului", "Curier Demo"),
      v("awb", "Numărul AWB", "1234567890"),
    ),
    defaultSubject: "Comanda {{numar}} a fost expediată – {{magazin}}",
    heading: "Comanda ta a fost expediată",
    preview: "Comanda {{numar}} este pe drum.",
    defaultIntro: "Comanda {{numar}} a fost predată curierului și este pe drum către tine.",
    build: (context, t) => [
      ...(context.vars["awb"]
        ? [
            {
              type: "keyvalue",
              title: t("email.shipped.title"),
              rows: [
                ...(context.vars["curier"]
                  ? [{ label: t("email.shipped.carrier"), value: context.vars["curier"] }]
                  : []),
                { label: t("email.shipped.awb"), value: context.vars["awb"] },
              ],
            } satisfies EmailBlock,
          ]
        : []),
      ...orderBody(context, t),
      ...trackButton(context, t("email.button.track")),
    ],
  },
  {
    key: "order.delivered",
    label: "Comandă livrată",
    description:
      "Trimis la evenimentul «comandă livrată». Evenimentul se scrie la livrare: din sincronizarea stării de la curier (la 10 minute) sau când adminul marchează comanda livrată.",
    audience: "customer",
    wired: true,
    phaseNote:
      "Evenimentul `order.delivered` se scrie la livrare (Faza 12); emailul pleacă o singură dată pe eveniment.",
    variables: customerVars(),
    defaultSubject: "Comanda {{numar}} a fost livrată – {{magazin}}",
    heading: "Comanda ta a fost livrată",
    preview: "Comanda {{numar}} a fost livrată.",
    defaultIntro:
      "Comanda {{numar}} a fost livrată. Îți mulțumim că ai cumpărat de la {{magazin}}!",
    build: (context, t) => [...trackButton(context, t("email.button.view"))],
  },
  {
    key: "digital.ready",
    label: "Produsul digital e gata",
    description:
      "Trimis o singură dată pe eveniment, când accesul la produsele digitale ale comenzii a fost acordat (după plata confirmată, sau la livrarea confirmată, la ramburs mixt). Nu conține linkuri de conținut: trimite în cont.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(v("produse", "Produsele digitale acordate", "Cursul tău de exemplu")),
    defaultSubject: "Produsul tău digital din comanda {{numar}} e gata – {{magazin}}",
    heading: "Produsul tău e gata",
    preview: "Accesul la produsul digital din comanda {{numar}} e activ.",
    defaultIntro:
      "Accesul la {{produse}} (comanda {{numar}}) e activ. Intră în contul tău, la «Produsele mele digitale», ca să vizionezi sau să descarci. Din motive de siguranță, linkurile de acces se creează la fiecare deschidere și expiră repede; nu trimitem linkuri de conținut pe email.",
    build: (context, t) => [...trackButton(context, t("email.button.digital"))],
  },
  {
    key: "order.cancelled",
    label: "Comandă anulată",
    description:
      "Trimis când o comandă este anulată (de magazin sau automat, la expirarea termenului de plată).",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(
      v("motiv", "Motivul anulării", "Termenul de plată a expirat"),
      v(
        "notaPlata",
        "Nota despre plată, când comanda fusese plătită",
        "Ai plătit această comandă: te anunțăm printr-un email separat când rambursarea este confirmată.",
      ),
    ),
    defaultSubject: "Comanda {{numar}} a fost anulată – {{magazin}}",
    heading: "Comanda ta a fost anulată",
    preview: "Comanda {{numar}} a fost anulată.",
    defaultIntro: "Comanda {{numar}} a fost anulată. Motiv: {{motiv}}.",
    build: (context, t) => [
      ...(context.vars["notaPlata"] ? [para(context.vars["notaPlata"])] : []),
      ...orderBody(context, t),
    ],
  },
  {
    key: "order.refunded",
    label: "Rambursare confirmată",
    description:
      "Trimis o singură dată pentru fiecare rambursare CONFIRMATĂ (niciodată înainte de confirmare).",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(v("suma", "Suma rambursată", "250,00 lei")),
    defaultSubject: "Rambursare confirmată pentru comanda {{numar}} – {{magazin}}",
    heading: "Rambursarea a fost confirmată",
    preview: "Am rambursat {{suma}} pentru comanda {{numar}}.",
    defaultIntro:
      "Rambursarea de {{suma}} pentru comanda {{numar}} a fost confirmată. Banii ajung în contul tău în funcție de banca ta.",
    build: (context, t) => [...trackButton(context, t("email.button.view"))],
  },
  {
    key: "order.stock_lost",
    label: "Plată primită după expirarea rezervării",
    description:
      "Trimis când o plată cu cardul ajunge după expirarea rezervării și produsele nu mai sunt în stoc: comanda e anulată, iar suma va fi returnată. Formularea: docs/INTREBARI-AVOCAT §8.1; nu spune «rambursat» până nu e confirmat.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(),
    defaultSubject: "Comanda {{numar}} a fost anulată, iar suma va fi returnată – {{magazin}}",
    heading: "Comanda a fost anulată",
    preview: "Comanda {{numar}} a fost anulată; suma plătită va fi returnată.",
    defaultIntro:
      "Plata a ajuns după expirarea rezervării, iar produsele nu mai sunt în stoc. Comanda {{numar}} a fost anulată, iar suma plătită va fi returnată.",
    build: (context, t) => [para(t("email.refundPending.note"), "muted"), ...orderBody(context, t)],
  },
  {
    key: "voucher.received",
    label: "Voucher cadou: către destinatar",
    description:
      "Trimis o singură dată, destinatarului, după confirmarea plății. Codul stă doar în corpul fix al emailului: nu poate fi pus în subiect sau în textul rescris din admin.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("valoare", "Valoarea voucherului", "200,00 lei"),
      v("dataExpirare", "Până când se poate folosi", "24 noiembrie 2027"),
    ],
    defaultSubject: "Ai primit un voucher cadou de {{valoare}} – {{magazin}}",
    heading: "Ai primit un voucher cadou",
    preview: "Un voucher cadou de {{valoare}} la {{magazin}}.",
    defaultIntro:
      "Ai primit un voucher cadou de {{valoare}} la {{magazin}}. Îl poți folosi până la {{dataExpirare}}, la una sau mai multe comenzi, până se termină soldul.",
    build: (context, t) => [
      {
        type: "keyvalue",
        title: t("email.voucher.title"),
        rows: [
          { label: t("email.voucher.code"), value: context.vars["cod"] || "XXXX-XXXX-XXXX-XXXX" },
          { label: t("email.voucher.value"), value: context.vars["valoare"] ?? "" },
          { label: t("email.voucher.validUntil"), value: context.vars["dataExpirare"] ?? "" },
        ],
      },
      ...(context.vars["mesaj"]
        ? [
            {
              type: "section",
              title: t("email.voucher.message"),
              paragraphs: [context.vars["mesaj"]],
            } as EmailBlock,
          ]
        : []),
      para(
        [
          t("email.voucher.howTo"),
          "Voucherul nu se schimbă în bani.",
          t("email.voucher.keep"),
        ].join(" "),
        "muted",
      ),
      ...trackButton(context, t("email.button.shop")),
    ],
  },
  {
    key: "voucher.purchased",
    label: "Voucher cadou: confirmare către cumpărător",
    description:
      "Trimis o singură dată cumpărătorului, când voucherul cumpărat a fost creat și trimis destinatarului. Nu conține codul.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      COMMON.numar,
      v("valoare", "Valoarea voucherului", "200,00 lei"),
      v("dataExpirare", "Până când se poate folosi", "24 noiembrie 2027"),
      v("destinatar", "Adresa destinatarului", "prieten@exemplu.invalid"),
    ],
    defaultSubject: "Voucherul cadou din comanda {{numar}} a fost trimis – {{magazin}}",
    heading: "Voucherul cadou a fost trimis",
    preview: "Voucherul de {{valoare}} pleacă spre {{destinatar}}.",
    defaultIntro:
      "Am creat voucherul cadou de {{valoare}} din comanda {{numar}} și îl trimitem la {{destinatar}}. Se poate folosi până la {{dataExpirare}}.",
    build: (context, t) => [
      ...(context.vars["codMascat"]
        ? [
            {
              type: "keyvalue",
              rows: [{ label: t("email.voucher.row"), value: context.vars["codMascat"] }],
            } as EmailBlock,
          ]
        : []),
      para(
        [
          t("email.voucher.onlyRecipient"),
          "Poți cere rambursarea în 14 zile de la plată, doar cât voucherul nu a fost folosit deloc.",
        ].join(" "),
        "muted",
      ),
      ...trackButton(context, t("email.button.view")),
    ],
  },
  {
    key: "voucher.expiring",
    label: "Voucher cadou care expiră",
    description:
      "Trimis o singură dată destinatarului, cu atâtea zile înainte de expirare câte spune setarea voucherelor, doar dacă mai are sold.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("sold", "Soldul rămas", "75,00 lei"),
      v("dataExpirare", "Data expirării", "24 noiembrie 2027"),
    ],
    defaultSubject: "Voucherul tău cadou expiră pe {{dataExpirare}} – {{magazin}}",
    heading: "Voucherul tău cadou expiră curând",
    preview: "Mai ai {{sold}} pe voucher, până la {{dataExpirare}}.",
    defaultIntro:
      "Pe voucherul tău cadou de la {{magazin}} mai sunt {{sold}}. Îi poți folosi până la {{dataExpirare}}.",
    build: (context, t) => [
      ...(context.vars["codMascat"]
        ? [
            {
              type: "keyvalue",
              rows: [{ label: t("email.voucher.row"), value: context.vars["codMascat"] }],
            } as EmailBlock,
          ]
        : []),
      para(t("email.voucher.codeInFirstEmail"), "muted"),
      ...trackButton(context, t("email.button.shop")),
    ],
  },
  {
    key: "voucher.forfeited",
    label: "Valoare de voucher nerestituită",
    description:
      "Trimis cumpărătorului comenzii când partea plătită cu voucher nu se poate întoarce pe voucher, fiindcă acesta a expirat sau a fost anulat.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(v("suma", "Valoarea nerestituită", "75,00 lei")),
    defaultSubject: "Despre voucherul folosit la comanda {{numar}} – {{magazin}}",
    heading: "O parte din voucher nu se mai poate restitui",
    preview: "{{suma}} din voucher nu se mai pot restitui.",
    defaultIntro:
      "La comanda {{numar}}, {{suma}} fuseseră plătiți cu un voucher cadou. Voucherul a expirat sau a fost anulat, așa că această valoare nu se poate întoarce pe el.",
    build: (context, t) => [
      para(
        [
          "Valoarea plătită cu un voucher cadou nu se restituie în bani și nu se transformă în alt voucher.",
          t("email.voucher.questions"),
        ].join(" "),
        "muted",
      ),
      ...trackButton(context, t("email.button.view")),
    ],
  },
  {
    key: "order.voucher_lost",
    label: "Plată primită fără soldul de voucher necesar",
    description:
      "Trimis când plata cu cardul ajunge după ce soldul voucherului folosit nu mai ajunge: comanda e anulată, iar suma de pe card va fi returnată.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(),
    defaultSubject: "Comanda {{numar}} a fost anulată, iar suma va fi returnată – {{magazin}}",
    heading: "Comanda a fost anulată",
    preview: "Comanda {{numar}} a fost anulată; suma de pe card va fi returnată.",
    defaultIntro:
      "Plata cu cardul a ajuns după ce voucherul folosit la comanda {{numar}} nu mai avea soldul necesar. Comanda a fost anulată, iar suma plătită cu cardul va fi returnată.",
    build: (context, t) => [para(t("email.refundPending.note"), "muted"), ...orderBody(context, t)],
  },
  {
    key: "offer.payment_link",
    label: "Oferta de plată: linkul către client",
    description:
      "Trimis clientului când adminul îi trimite o ofertă de plată (link personal către o pagină cu produsele, livrarea și plata cu cardul). Linkul nu e o comandă și nu confirmă nimic: comanda se creează abia la plată. Emailul nu se retrimite singur: o retrimitere generează un link nou, iar cel vechi nu mai merge.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      COMMON.client,
      v("numar", "Numărul ofertei", "OF-0012"),
      v("total", "Totalul ofertei, cu TVA", "1.234,50 lei"),
      v("expira", "Până când e valabilă oferta", "vineri, 20 noiembrie 2026, 18:00"),
      v("link", "Linkul personal al ofertei", "https://magazin.exemplu/oferta/exemplu"),
    ],
    defaultSubject: "Oferta {{numar}} de la {{magazin}}: {{total}}",
    heading: "Oferta ta de plată",
    preview: "Oferta {{numar}}, {{total}}: verifică-o și plătește cu cardul.",
    defaultIntro:
      "Ți-am pregătit oferta {{numar}}, în valoare de {{total}}. Deschide pagina ofertei, verifică produsele și livrarea și plătește cu cardul.",
    build: (context, t) => [
      ...(context.vars["link"]
        ? [
            {
              type: "button",
              label: t("email.button.offer"),
              link: context.vars["link"],
            } satisfies EmailBlock,
          ]
        : []),
      para(t("email.offer.note", { expira: context.vars["expira"] ?? "" }), "muted"),
    ],
  },
  {
    key: "auth.admin_invite",
    label: "Invitație în administrare",
    description:
      "Trimis persoanei invitate să administreze magazinul (Setări, Utilizatori). Linkul creează contul, merge o singură dată și expiră; o retrimitere face un link nou, iar cel vechi nu mai merge. Textul e fix: nu se poate modifica din administrare, ca linkul să nu poată fi trimis în altă parte.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    fixedText: true,
    variables: [
      COMMON.magazin,
      v("rol", "Rolul primit", "Manager"),
      v("expira", "Până când e valabil linkul", "vineri, 20 noiembrie 2026, 18:00"),
      v("link", "Linkul de creare a contului", "https://magazin.exemplu/admin/invitatie/exemplu"),
    ],
    defaultSubject: "Invitație în administrarea magazinului {{magazin}}",
    heading: "Invitație în administrare",
    preview: "Creează-ți contul de administrare la {{magazin}}.",
    defaultIntro:
      "Ai primit o invitație în administrarea magazinului {{magazin}}, cu rolul «{{rol}}». Deschide linkul de mai jos și alege-ți numele și parola.",
    build: (context) => [
      ...(context.vars["link"]
        ? [
            {
              type: "button",
              label: "Creează contul",
              link: context.vars["link"],
            } satisfies EmailBlock,
          ]
        : []),
      para(
        `Linkul e valabil până la ${context.vars["expira"] ?? ""} și merge o singură dată. Nu îl da mai departe. Dacă nu te așteptai la acest email, ignoră-l: nu se creează niciun cont.`,
        "muted",
      ),
    ],
  },
  {
    key: "internal.order_new",
    label: "Notificare internă: comandă nouă",
    description: "Trimis echipei (setarea `email.internalRecipients`) la fiecare comandă nouă.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      COMMON.numar,
      COMMON.total,
      v("client", "Numele clientului", "Ana Popescu"),
      v("metodaPlata", "Metoda de plată", "Ramburs"),
      v("linkAdmin", "Linkul comenzii în admin", "https://magazin.exemplu/admin/comenzi/exemplu"),
    ],
    defaultSubject: "Comandă nouă {{numar}} – {{total}}",
    heading: "Comandă nouă",
    preview: "Comandă nouă {{numar}}, {{total}}.",
    defaultIntro:
      "A intrat comanda {{numar}} de la {{client}}, în valoare de {{total}} ({{metodaPlata}}).",
    build: (context, t) => [
      ...orderBody(context, t),
      ...(context.vars["linkAdmin"]
        ? [
            {
              type: "button",
              label: "Deschide comanda",
              link: context.vars["linkAdmin"],
            } satisfies EmailBlock,
          ]
        : []),
    ],
  },
  {
    key: "internal.stock_out",
    label: "Notificare internă: stoc epuizat",
    description:
      "Trimis echipei când un produs gestionat ajunge la stoc disponibil 0 după o comandă.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("produs", "Numele produsului", "Produs exemplu"),
      v("sku", "SKU-ul", "PRODUS-001"),
      v("linkAdmin", "Linkul stocului în admin", "https://magazin.exemplu/admin/produse/stoc"),
    ],
    defaultSubject: "Stoc epuizat: {{produs}} ({{sku}})",
    heading: "Stoc epuizat",
    preview: "{{produs}} a rămas fără stoc disponibil.",
    defaultIntro: "Produsul {{produs}} ({{sku}}) a rămas fără stoc disponibil.",
    build: (context) =>
      context.vars["linkAdmin"]
        ? [{ type: "button", label: "Vezi stocul", link: context.vars["linkAdmin"] }]
        : [],
  },
  {
    key: "internal.installation_request",
    label: "Notificare internă: cerere de instalare",
    description:
      "Trimis echipei (setarea `email.internalRecipients`) când o comandă are cerere de ofertă pentru instalare (docs/15 §4); statusul de urmărire se schimbă din «Cereri de instalare».",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      COMMON.numar,
      v("client", "Numele clientului", "Ana Popescu"),
      v(
        "nota",
        "Observațiile clientului (detalii despre produs, locație, acces)",
        "Etajul 2, acces cu liftul",
      ),
      v("linkAdmin", "Linkul comenzii în admin", "https://magazin.exemplu/admin/comenzi/exemplu"),
    ],
    defaultSubject: "Cerere de instalare la comanda {{numar}}",
    heading: "Cerere de instalare",
    preview: "Comanda {{numar}} cere ofertă pentru instalare.",
    defaultIntro:
      "Clientul {{client}} a cerut o ofertă pentru instalare la comanda {{numar}}. Contactează-l telefonic. Observații: {{nota}}",
    build: (context) => [
      ...(context.vars["linkAdmin"]
        ? [
            {
              type: "button",
              label: "Deschide comanda",
              link: context.vars["linkAdmin"],
            } satisfies EmailBlock,
          ]
        : []),
    ],
  },
  {
    key: "internal.stock_sync_stale",
    label: "Alertă internă: sincronizarea Oblio e neactualizată",
    description:
      "Trimis o singură dată pe episod, către utilizatorii activi cu email verificat și permisiunea de stoc (reverificați la fiecare trimitere).",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("ultima", "Ultima sincronizare reușită", "ieri, 03:30"),
      v("linkAdmin", "Linkul stocului în admin", "https://magazin.exemplu/admin/produse/stoc"),
    ],
    defaultSubject: "Sincronizarea stocului din Oblio e neactualizată – {{magazin}}",
    heading: "Sincronizarea Oblio e neactualizată",
    preview: "Stocul nu s-a mai sincronizat din Oblio.",
    defaultIntro:
      "Stocul nu s-a mai sincronizat din Oblio de la {{ultima}}. Disponibilitatea din magazin poate fi depășită până la următoarea sincronizare.",
    build: (context) =>
      context.vars["linkAdmin"]
        ? [{ type: "button", label: "Vezi stocul", link: context.vars["linkAdmin"] }]
        : [],
  },
  {
    key: "internal.backup_problem",
    label: "Alertă internă: copia de siguranță zilnică nu reușește",
    description:
      "Trimis la apariția problemei și cel mult o dată pe zi cât ține (copia programată a eșuat sau lipsește de peste 26 de ore), către aceiași destinatari ca alerta de stoc: utilizatori activi cu email verificat și permisiunea de stoc, reverificați la trimitere.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("problema", "Ce s-a întâmplat", "Ultima copie programată a eșuat."),
      v("ultima", "Ultima copie programată reușită", "ieri, 03:00"),
      v("linkAdmin", "Linkul panoului din admin", "https://magazin.exemplu/admin"),
    ],
    defaultSubject: "Copia de siguranță zilnică nu reușește – {{magazin}}",
    heading: "Copia de siguranță zilnică nu reușește",
    preview: "Verifică pe server copia de siguranță a magazinului.",
    defaultIntro:
      "{{problema}} Ultima copie reușită: {{ultima}}. Până nu reușește o copie nouă, o defecțiune a serverului poate pierde datele de atunci încoace. Vezi în instrucțiuni capitolul despre copii sau cere ajutorul celui care a instalat magazinul.",
    build: (context) =>
      context.vars["linkAdmin"]
        ? [{ type: "button", label: "Vezi starea copiei", link: context.vars["linkAdmin"] }]
        : [],
  },
  {
    key: "internal.drive_copy_problem",
    label: "Alertă internă: copia din Google Drive are o problemă",
    description:
      "Doar dacă ai pornit copiile în Google Drive. Trimis când trimiterea eșuează, lipsește de peste 36 de ore sau contul e aproape plin, apoi cel mult o dată pe zi cât ține, către cine are permisiunea de stoc (reverificat la trimitere).",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("problema", "Ce s-a întâmplat", "Ultima trimitere în Google Drive a eșuat."),
      v("ultima", "Ultima copie ajunsă în Google Drive", "ieri, 03:30"),
      v("linkAdmin", "Linkul panoului din admin", "https://magazin.exemplu/admin"),
    ],
    defaultSubject: "Copia din Google Drive are o problemă – {{magazin}}",
    heading: "Copia din Google Drive are o problemă",
    preview: "Verifică copia magazinului din Google Drive.",
    defaultIntro:
      "{{problema}} Ultima copie ajunsă în Google Drive: {{ultima}}. Copiile de pe server se fac separat. Vezi în instrucțiuni capitolul despre copii sau cere ajutorul celui care a instalat magazinul.",
    build: (context) =>
      context.vars["linkAdmin"]
        ? [{ type: "button", label: "Vezi starea copiei", link: context.vars["linkAdmin"] }]
        : [],
  },
  {
    key: "internal.contact_message",
    label: "Alertă internă: mesaj nou din formularul de contact",
    description:
      "Trimis către destinatarii interni (email.internalRecipients) la un mesaj valid din pagina «Contact»; mesajele marcate spam nu trimit nimic. Expeditorul nu primește confirmare. Conținutul se citește din mesaj la trimitere: un mesaj șters între timp nu mai pleacă.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("nume", "Numele expeditorului", "Ana Popescu"),
      v("email", "Adresa expeditorului", "ana@magazin.exemplu"),
      v("mesaj", "Textul mesajului", "Bună ziua, în cât timp ajunge comanda?"),
      v("linkAdmin", "Linkul mesajului în admin", "https://magazin.exemplu/admin/continut/mesaje"),
    ],
    defaultSubject: "Mesaj nou din formularul de contact – {{magazin}}",
    heading: "Mesaj nou din formularul de contact",
    preview: "Cineva a scris din pagina «Contact».",
    defaultIntro: "Ai primit un mesaj nou din formularul de contact.",
    build: (context) => [
      {
        type: "keyvalue",
        rows: [
          { label: "Nume", value: context.vars["nume"] ?? "" },
          { label: "Email", value: context.vars["email"] ?? "" },
        ],
      },
      {
        type: "section",
        title: "Mesajul",
        paragraphs: (context.vars["mesaj"] ?? "").split("\n").filter((row) => row.trim() !== ""),
      },
      ...(context.vars["linkAdmin"]
        ? [
            {
              type: "button",
              label: "Deschide mesajul",
              link: context.vars["linkAdmin"],
            } satisfies EmailBlock,
          ]
        : []),
    ],
  },
  {
    key: "withdrawal.acknowledgment",
    label: "Confirmarea primirii declarației de retragere",
    description:
      "Trimis cumpărătorului imediat după «Confirmați retragerea», cu conținutul declarației și data și ora trimiterii (suport durabil cerut de OUG 34/2014 art. 11^1). Conținutul se citește din declarație la trimitere.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("numar", "Numărul declarației", "12"),
      v("nume", "Numele din declarație", "Ana Popescu"),
      v("email", "Emailul din declarație", "ana@magazin.exemplu"),
      v("comanda", "Numărul comenzii scris de cumpărător", "1024"),
      v("produse", "Produsele vizate", "Produs exemplu"),
      v("dataOra", "Data și ora trimiterii", "10 iulie 2030, 14:05"),
    ],
    defaultSubject: "Am primit declarația de retragere nr. {{numar}} – {{magazin}}",
    heading: "Am primit declarația de retragere",
    preview: "Declarația nr. {{numar}} a fost primită pe {{dataOra}}.",
    defaultIntro:
      "Confirmăm primirea declarației tale de retragere din contract. Păstrează acest email ca dovadă.",
    build: (context) => [
      {
        type: "keyvalue",
        title: "Conținutul declarației",
        rows: [
          { label: "Declarația nr.", value: context.vars["numar"] ?? "" },
          { label: "Nume", value: context.vars["nume"] ?? "" },
          { label: "Numărul comenzii", value: context.vars["comanda"] ?? "" },
          { label: "Email pentru confirmare", value: context.vars["email"] ?? "" },
          { label: "Produse vizate", value: context.vars["produse"] ?? "" },
          { label: "Data și ora trimiterii", value: context.vars["dataOra"] ?? "" },
        ],
      },
      {
        type: "section",
        title: "Ce urmează",
        paragraphs: [
          "Verificăm declarația și te contactăm cu pașii pentru returul produselor și pentru rambursare.",
        ],
      },
    ],
  },
  {
    key: "internal.withdrawal",
    label: "Alertă internă: declarație de retragere",
    description:
      "Trimis către destinatarii interni (email.internalRecipients) la fiecare declarație de retragere trimisă din vitrină. Banii și stocul nu se mișcă singuri: declarația se prelucrează din admin.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("numar", "Numărul declarației", "12"),
      v("nume", "Numele din declarație", "Ana Popescu"),
      v("email", "Emailul din declarație", "ana@magazin.exemplu"),
      v("comanda", "Numărul comenzii scris de cumpărător", "1024"),
      v("stare", "Ce trebuie verificat", "Comandă găsită, în termen"),
      v(
        "linkAdmin",
        "Linkul declarației în admin",
        "https://magazin.exemplu/admin/comenzi/retrageri",
      ),
    ],
    defaultSubject: "Declarație de retragere nr. {{numar}} – {{magazin}}",
    heading: "Declarație de retragere nouă",
    preview: "Un cumpărător s-a retras din contract.",
    defaultIntro:
      "Ai primit o declarație de retragere. Rambursarea și returul se fac din comandă, ca de obicei.",
    build: (context) => [
      {
        type: "keyvalue",
        rows: [
          { label: "Declarația nr.", value: context.vars["numar"] ?? "" },
          { label: "Nume", value: context.vars["nume"] ?? "" },
          { label: "Email", value: context.vars["email"] ?? "" },
          { label: "Numărul comenzii", value: context.vars["comanda"] ?? "" },
          { label: "De verificat", value: context.vars["stare"] ?? "" },
        ],
      },
      ...(context.vars["linkAdmin"]
        ? [
            {
              type: "button",
              label: "Deschide declarația",
              link: context.vars["linkAdmin"],
            } satisfies EmailBlock,
          ]
        : []),
    ],
  },
  {
    key: "internal.invoice_failed",
    label: "Alertă internă: factura nu s-a putut emite",
    description:
      "Trimis o singură dată pe document (după 3 eșecuri de emitere, la un rezultat nesigur sau la o diferență de sumă), către utilizatorii activi cu email verificat și permisiunea de facturare (reverificați la fiecare trimitere). Nu conține date ale clientului.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      COMMON.numar,
      v("motiv", "Motivul scurt", "3 încercări eșuate de emitere"),
      v("linkAdmin", "Linkul comenzii în admin", "https://magazin.exemplu/admin/comenzi/exemplu"),
    ],
    defaultSubject: "Factura comenzii {{numar}} nu s-a putut emite – {{magazin}}",
    heading: "Factura nu s-a putut emite",
    preview: "Documentul fiscal al comenzii {{numar}} cere atenție.",
    defaultIntro:
      "Documentul fiscal al comenzii {{numar}} nu s-a putut emite ({{motiv}}). Comanda nu e blocată; deschide comanda din admin ca să vezi jurnalul documentului și să reîncerci.",
    build: (context) =>
      context.vars["linkAdmin"]
        ? [{ type: "button", label: "Vezi comanda", link: context.vars["linkAdmin"] }]
        : [],
  },
  {
    key: "internal.report_sales",
    label: "Raport programat: vânzări",
    description:
      "Rezumatul vânzărilor, trimis săptămânal sau lunar conturilor de personal alese în «Rapoarte programate» (reverificate la fiecare trimitere: email verificat, acces în admin și permisiunea rapoartelor financiare). Doar cifre agregate și un link către raport în administrare; fără atașament și fără date personale.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("perioada", "Perioada raportului", "2030-06-10 – 2030-06-16"),
      v("comenzi", "Comenzile plasate în perioadă", "42"),
      v("vanzari", "Vânzările din perioadă", "12.345,00 lei"),
      v("incasat", "Încasat în perioadă", "11.000,00 lei"),
      v(
        "linkAdmin",
        "Linkul raportului în admin",
        "https://magazin.exemplu/admin/rapoarte/vanzari",
      ),
    ],
    defaultSubject: "Raport de vânzări {{perioada}} – {{magazin}}",
    heading: "Raport de vânzări",
    preview: "Rezumatul vânzărilor din {{perioada}}.",
    defaultIntro:
      "Perioada {{perioada}}: {{comenzi}} comenzi plasate, vânzări {{vanzari}}, încasat {{incasat}}. Detaliile și exportul sunt în administrare, după autentificare.",
    build: (context) =>
      context.vars["linkAdmin"]
        ? [{ type: "button", label: "Deschide raportul", link: context.vars["linkAdmin"] }]
        : [],
  },
  {
    key: "internal.report_late",
    label: "Raport programat: colete întârziate",
    description:
      "Trimis zilnic conturilor de personal alese în «Rapoarte programate», doar dacă există cel puțin un colet întârziat (reverificate la fiecare trimitere: email verificat, acces în admin și permisiunea rapoartelor). Doar numere și un link către raport; fără date personale ale clienților.",
    audience: "internal",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("total", "Câte colete sunt întârziate", "3"),
      v("neridicate", "Câte nu au fost ridicate de curier", "1"),
      v("nelivrate", "Câte nu au fost livrate", "2"),
      v(
        "linkAdmin",
        "Linkul raportului în admin",
        "https://magazin.exemplu/admin/rapoarte/colete-intarziate",
      ),
    ],
    defaultSubject: "{{total}} colete întârziate – {{magazin}}",
    heading: "Colete întârziate",
    preview: "{{total}} colete au depășit pragul de zile lucrătoare.",
    defaultIntro:
      "{{total}} colete au depășit pragul de zile lucrătoare: {{neridicate}} neridicate de curier și {{nelivrate}} nelivrate. Lista, cu numerele comenzilor, este în administrare, după autentificare.",
    build: (context) =>
      context.vars["linkAdmin"]
        ? [{ type: "button", label: "Deschide raportul", link: context.vars["linkAdmin"] }]
        : [],
  },
  // --- șabloane înregistrate, declanșatorul vine în altă fază ---
  // --- retururi (Faza 14): emailurile de la fiecare tranziție; fără date interne (nota internă a adminului nu intră niciodată) ---
  ...(
    [
      [
        "return.received",
        "Retur: cerere primită",
        "Cererea ta de retur a fost primită",
        "Am primit cererea ta de retur {{retur}} pentru comanda {{numar}}. Revenim cu un răspuns.",
      ],
      [
        "return.approved",
        "Retur: aprobat, cu instrucțiuni",
        "Returul a fost aprobat",
        "Returul {{retur}} pentru comanda {{numar}} a fost aprobat. Mai jos găsești adresa la care trimiți produsele și pașii următori.",
      ],
      [
        "return.awb",
        "Retur: AWB de retur",
        "Ai primit datele de trimitere pentru retur",
        "Pentru returul {{retur}} (comanda {{numar}}) poți trimite coletul cu AWB-ul de mai jos.",
      ],
      [
        "return.rejected",
        "Retur: respins",
        "Returul nu a putut fi aprobat",
        "Returul {{retur}} pentru comanda {{numar}} nu a putut fi aprobat. Motivul: {{motiv}}",
      ],
      [
        "return.parcel_received",
        "Retur: colet primit",
        "Am primit coletul returnat",
        "Am primit coletul pentru returul {{retur}} (comanda {{numar}}). Îl verificăm și revenim cu rezultatul inspecției.",
      ],
      [
        "return.inspected",
        "Retur: inspecție încheiată",
        "Inspecția returului s-a încheiat",
        "Am încheiat inspecția pentru returul {{retur}} (comanda {{numar}}). Urmează rambursarea produselor acceptate.",
      ],
      [
        "return.refunded",
        "Retur: rambursare făcută",
        "Rambursarea returului a fost făcută",
        "Am rambursat {{suma}} pentru returul {{retur}} (comanda {{numar}}), în aceeași modalitate de plată. Banii pot apărea în cont în câteva zile lucrătoare.",
      ],
      [
        "return.refunded_points",
        "Retur: încheiat, punctele s-au întors",
        "Returul s-a încheiat",
        "Returul {{retur}} pentru comanda {{numar}} s-a încheiat. Produsele returnate fuseseră plătite cu puncte de loialitate, așa că nu există bani de rambursat: punctele s-au întors în contul tău.",
      ],
      [
        "return.cancelled",
        "Retur: anulat",
        "Returul a fost anulat",
        "Returul {{retur}} pentru comanda {{numar}} a fost anulat.",
      ],
    ] as const
  ).map(([key, label, heading, intro]): TemplateDefinition => ({
    key,
    label,
    description:
      "Trimis la tranziția corespunzătoare a returului (cerere, aprobare, AWB, respingere, recepție, inspecție, rambursare, anulare), către clientul care a cerut returul. Nu conține note interne.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: customerVars(
      v("retur", "Numărul returului", "R-12"),
      v("motiv", "Motivul respingerii (vizibil clientului)", "Produsul a fost folosit"),
      v("suma", "Suma rambursată", "199,00 lei"),
      v("awb", "Numărul AWB de retur", "1234567890"),
      v("curier", "Curierul pentru retur", "Curier Exemplu"),
      v(
        "linkUrmarire",
        "Linkul de urmărire al AWB-ului de retur",
        "https://curier.exemplu/awb/1234567890",
      ),
      v(
        "adresaRetur",
        "Adresa la care se trimite returul",
        "Str. Exemplu 1, 100100 Ploiești, Prahova",
      ),
    ),
    defaultSubject: `${heading} – {{magazin}}`,
    heading,
    preview: heading,
    defaultIntro: intro,
    build: (context, t) => {
      const rows: { label: string; value: string }[] = [];
      const vars = context.vars;
      if (key === "return.approved" && vars["adresaRetur"]) {
        rows.push({ label: t("email.return.sendTo"), value: vars["adresaRetur"] });
      }
      if ((key === "return.approved" || key === "return.awb") && vars["awb"]) {
        rows.push({ label: t("email.return.awb"), value: vars["awb"] });
        if (vars["curier"]) rows.push({ label: t("email.return.carrier"), value: vars["curier"] });
        if (vars["linkUrmarire"])
          rows.push({ label: t("email.return.tracking"), value: vars["linkUrmarire"] });
      }
      return [
        ...(rows.length > 0
          ? [{ type: "keyvalue", title: t("email.return.title"), rows } as EmailBlock]
          : []),
        // rambursare cu bani pentru produse plătite parțial cu puncte: partea de puncte nu se transformă în bani
        ...(key === "return.refunded" && vars["puncteIntoarse"]
          ? [para(t("email.return.pointsBack"))]
          : []),
        ...(key === "return.approved" ? [para(t("email.return.packing"), "muted")] : []),
        ...(vars["link"]
          ? [{ type: "button", label: t("email.button.return"), link: vars["link"] } as EmailBlock]
          : []),
      ];
    },
  })),
  {
    key: "loyalty.expiry_warning",
    label: "Puncte de loialitate care expiră",
    description:
      "Trimis o singură dată pentru fiecare lot de puncte, cu atâtea zile înainte de expirare câte spune setarea de loialitate.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("puncte", "Punctele care expiră, cu cuvântul («47 de puncte»)", "47 de puncte"),
      v("valoare", "Valoarea lor", "47,00 lei"),
      v("dataExpirare", "Data expirării", "24 noiembrie 2026"),
      v("link", "Linkul către punctele din cont", "https://magazin.exemplu/cont/puncte"),
    ],
    defaultSubject: "Punctele tale expiră pe {{dataExpirare}} – {{magazin}}",
    heading: "Ai puncte care expiră",
    preview: "{{puncte}} expiră pe {{dataExpirare}}.",
    defaultIntro:
      "La {{magazin}} ai {{puncte}} de loialitate, în valoare de {{valoare}}, cu expirare pe {{dataExpirare}}. Le poți folosi la o comandă până atunci.",
    build: (context, t) => [...trackButton(context, t("email.button.points"))],
  },
  {
    key: "account.welcome",
    label: "Bun venit",
    description: "Șablon înregistrat; declanșatorul vine în Faza 14 (cont client).",
    audience: "customer",
    wired: false,
    phaseNote: "Declanșatorul se leagă în Faza 14 (cont client).",
    variables: [COMMON.magazin, COMMON.client, COMMON.link],
    defaultSubject: "Bine ai venit la {{magazin}}",
    heading: "Bine ai venit",
    preview: "Contul tău la {{magazin}} este gata.",
    defaultIntro: "Contul tău la {{magazin}} este gata. Îți mulțumim că te-ai înscris!",
    build: () => [],
  },
  ...(
    [
      [
        "marketing.abandoned_cart_1",
        "Coș abandonat (1)",
        "Ai uitat ceva în coș",
        "Ai lăsat produse în coș la {{magazin}}. Le păstrăm pentru tine cât timp sunt disponibile.",
      ],
      [
        "marketing.abandoned_cart_2",
        "Coș abandonat (2)",
        "Produsele tale te așteaptă",
        "Produsele din coșul tău sunt încă disponibile la {{magazin}}.",
      ],
      [
        "marketing.abandoned_cart_3",
        "Coș abandonat (3)",
        "Ultima reamintire despre coșul tău",
        "Aceasta este ultima reamintire despre produsele din coșul tău de la {{magazin}}.",
      ],
    ] as const
  ).map(([key, label, heading, intro]): TemplateDefinition => ({
    key,
    label,
    description:
      "Trimis doar clienților cu cont care au bifat «oferte și noutăți» și au un coș nemodificat de la ultima reamintire; nu se trimite după o comandă plasată, dacă acordul a fost retras sau dacă produsele nu mai sunt disponibile. Emailul numește cel mult trei produse, fără prețuri și fără cupon, și conține mereu linkul de dezabonare (nu se poate scoate prin suprascriere). Momentele (implicit după 1 oră, 24 de ore și 72 de ore) se schimbă din «Coș abandonat».",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      COMMON.client,
      v(
        "produse",
        "Până la trei produse din coș, separate prin virgulă",
        "Produs exemplu 1, Produs exemplu 2",
      ),
      v("link", "Linkul către coș", "https://magazin.exemplu/cos"),
      v(
        "dezabonare",
        "Linkul de dezabonare (semnat, fără termen)",
        "https://magazin.exemplu/dezabonare-newsletter/exemplu",
      ),
    ],
    defaultSubject: `${heading} – {{magazin}}`,
    heading,
    preview: heading,
    defaultIntro: intro,
    build: (context, t) => [
      ...(context.vars["produse"]
        ? [para(t("email.cart.items", { produse: context.vars["produse"] }))]
        : []),
      ...trackButton(context, t("email.button.cart")),
      ...(context.vars["dezabonare"]
        ? ([
            {
              type: "link",
              text: "Nu mai vrei astfel de mesaje?",
              label: "Dezabonează-te",
              link: context.vars["dezabonare"],
            },
          ] as EmailBlock[])
        : []),
    ],
  })),
  {
    key: "marketing.review_request",
    label: "Cerere de recenzie",
    description:
      "Trimis o singură dată pe comandă, la câteva zile după livrare, clienților cu cont verificat care nu s-au dezabonat și au produse încă neevaluate. Conține mereu linkul de dezabonare; nu se poate scoate prin suprascriere.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      COMMON.client,
      COMMON.numar,
      v(
        "produse",
        "Până la trei produse de evaluat, separate prin virgulă",
        "Produs exemplu 1, Produs exemplu 2",
      ),
      v("link", "Linkul către «Recenziile mele» din cont", "https://magazin.exemplu/cont/recenzii"),
      v(
        "dezabonare",
        "Linkul de dezabonare de la cererile de recenzie (semnat, valabil o perioadă setată)",
        "https://magazin.exemplu/dezabonare-recenzii/exemplu",
      ),
    ],
    defaultSubject: "Cum a fost comanda {{numar}}? – {{magazin}}",
    heading: "Spune-ne cum a fost",
    preview: "Părerea ta contează.",
    defaultIntro:
      "Ți-a plăcut ce ai comandat de la {{magazin}}? Părerea ta ne ajută pe noi și pe ceilalți clienți.",
    build: (context, t) => [
      ...(context.vars["produse"]
        ? [para(t("email.review.items", { produse: context.vars["produse"] }))]
        : []),
      ...trackButton(context, t("email.button.review")),
      ...(context.vars["dezabonare"]
        ? ([
            {
              type: "link",
              text: "Nu mai vrei astfel de mesaje?",
              label: "Nu mai primi cereri de recenzie",
              link: context.vars["dezabonare"],
            },
          ] as EmailBlock[])
        : []),
    ],
  },
  {
    key: "marketing.newsletter_confirm",
    label: "Newsletter: confirmarea abonării",
    description:
      "Trimis o singură dată pe zi pe adresă, după ce cineva cere abonarea (dublu opt-in): abonarea devine activă abia după apăsarea butonului. Nu conține link de dezabonare și nu e mesaj de marketing; dacă destinatarul nu a cerut nimic, ignoră mesajul și nu primește nimic.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v(
        "link",
        "Linkul de confirmare (semnat, cu termen)",
        "https://magazin.exemplu/confirmare-newsletter/exemplu",
      ),
      v("zile", "Câte zile mai e valabil linkul", "7"),
    ],
    defaultSubject: "Confirmă abonarea la newsletter – {{magazin}}",
    heading: "Confirmă-ți abonarea",
    preview: "Mai e un singur pas: confirmă abonarea.",
    defaultIntro:
      "Ai cerut să primești oferte și noutăți de la {{magazin}}. Apasă butonul de mai jos ca să confirmi. Dacă nu ai cerut tu acest lucru, ignoră mesajul: nu vei primi nimic.",
    build: (context) => [
      ...trackButton(context, "Confirmă abonarea"),
      para(
        `Linkul e valabil ${context.vars["zile"] ?? ""} zile. După confirmare te poți dezabona oricând, dintr-un singur click, din fiecare mesaj.`,
        "muted",
      ),
    ],
  },
  {
    key: "marketing.newsletter_welcome",
    label: "Newsletter: bun venit, cu cupon",
    description:
      "Trimis o singură dată pe abonat, după PRIMA confirmare, dacă cuponul de bun venit e pornit în setări. Codul stă doar în corpul fix al emailului (nu se poate pune în subiect sau în textul rescris din admin) și conține mereu linkul de dezabonare.",
    audience: "customer",
    wired: true,
    phaseNote: null,
    variables: [
      COMMON.magazin,
      v("reducere", "Reducerea cuponului", "10%"),
      v("dataExpirare", "Până când e valabil cuponul", "24 decembrie 2026"),
      v("minim", "Valoarea minimă a produselor, dacă există (gol = fără minim)", "300,00 lei"),
      v("link", "Linkul către magazin", "https://magazin.exemplu/"),
      v(
        "dezabonare",
        "Linkul de dezabonare de la newsletter (semnat, fără termen)",
        "https://magazin.exemplu/dezabonare-newsletter/exemplu",
      ),
    ],
    defaultSubject: "Bine ai venit! Ai o reducere de {{reducere}} – {{magazin}}",
    heading: "Bine ai venit",
    preview: "Un cod de reducere de {{reducere}}, doar pentru tine.",
    defaultIntro:
      "Îți mulțumim că te-ai abonat! Ca să începem bine, ai un cod de reducere de {{reducere}} la prima ta comandă din {{magazin}}.",
    build: (context, t) => [
      {
        type: "keyvalue",
        title: t("email.coupon.title"),
        rows: [
          { label: t("email.coupon.code"), value: context.vars["cod"] || "BV-XXXXXXXXXXXX" },
          { label: t("email.coupon.discount"), value: context.vars["reducere"] ?? "" },
          { label: t("email.coupon.validUntil"), value: context.vars["dataExpirare"] ?? "" },
        ],
      },
      para(
        context.vars["minim"]
          ? t("email.coupon.conditionsMin", { minim: context.vars["minim"] })
          : t("email.coupon.conditions"),
        "muted",
      ),
      ...trackButton(context, t("email.button.shop")),
      ...(context.vars["dezabonare"]
        ? ([
            {
              type: "link",
              text: "Nu mai vrei astfel de mesaje?",
              label: "Dezabonează-te",
              link: context.vars["dezabonare"],
            },
          ] as EmailBlock[])
        : []),
    ],
  },
  {
    key: "marketing.newsletter",
    label: "Newsletter",
    description:
      "Șablon înregistrat și NELEGAT, intenționat: campaniile de newsletter nu se trimit din magazin, ci din unealta externă de email marketing a proprietarului, din lista de abonați exportată (Faza 17c).",
    audience: "customer",
    wired: false,
    phaseNote:
      "Nu se trimite din magazin: campaniile se trimit din unealta externă, din exportul listei de abonați (Faza 17c).",
    variables: [COMMON.magazin, COMMON.client],
    defaultSubject: "Noutăți de la {{magazin}}",
    heading: "Noutăți",
    preview: "Noutăți de la {{magazin}}.",
    defaultIntro: "Iată ce e nou la {{magazin}}.",
    build: () => [],
  },
];

export const TEMPLATE_CATALOG: readonly TemplateDefinition[] = DEFINITIONS;

export function templateDefinition(key: string): TemplateDefinition | null {
  return DEFINITIONS.find((definition) => definition.key === key) ?? null;
}

export function isTemplateKey(value: string): value is TemplateKey {
  return (TEMPLATE_KEYS as readonly string[]).includes(value);
}

/** Variabilele unui șablon cu valorile de probă (previzualizare și email de test). */
export function sampleVars(definition: TemplateDefinition): Record<string, string> {
  return Object.fromEntries(
    definition.variables.map((variable) => [variable.name, variable.sample]),
  );
}
