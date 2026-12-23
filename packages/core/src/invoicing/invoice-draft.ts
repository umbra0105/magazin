import { discountShareForReturn } from "../pricing/points";
import {
  DomainError,
  INVOICE_QUANTITY_TICK_MULTIPLE,
  QUANTITY_FACTOR,
  exactFromMinor,
  type InvoiceDocLine,
  lineByUnitPrice,
  quantityFromTicks,
  roundHalfUp,
  vatFromGross,
} from "@ecom/shared";

/**
 * Construirea liniilor unei facturi sau proforme DIN comanda înghețată (Faza 13). Funcții PURE: fără bază de date, fără ceas.
 *
 * Regula de aur (BANI): ce iese pe factură, pe fiecare linie și pe total, e EXACT ce a încasat magazinul. Liniile de produs vin
 * din liniile comenzii (total și TVA deja calculate de motorul de prețuri, o rotunjire pe linie); transportul și taxa de ramburs
 * sunt linii separate, cu TVA-ul extras din brut (ca pe comandă). Totalul facturii = suma liniilor, TVA-ul = suma TVA-urilor pe
 * linii. Construcția REFUZĂ (`INVOICE_TOTAL_MISMATCH`) dacă suma liniilor sau TVA-ul nu coincid cu comanda: nu se emite o factură
 * cu alt număr decât cel încasat.
 */
export const INVOICE_DRAFT_CODES = [
  "INVOICE_TOTAL_MISMATCH",
  "INVOICE_QUANTITY_PRECISION",
  "INVOICE_UNSUPPORTED_ORDER",
  "INVOICE_RETURN_INVALID",
  /** Stornourile existente depășesc factura (cantitate sau brut): nu se mai creează niciun document peste ele. */
  "INVOICE_STORNO_EXCEEDS_TOTAL",
] as const;
export type InvoiceDraftCode = (typeof INVOICE_DRAFT_CODES)[number];

export class InvoiceDraftError extends DomainError {
  constructor(code: InvoiceDraftCode, message: string, details?: unknown) {
    super(code, message, details);
  }
}

export interface DraftOrderLine {
  id: string;
  sku: string;
  title: string;
  variantTitle: string | null;
  quantityTicks: bigint;
  unitSymbol: string;
  unitPriceMinor: number;
  lineTotalMinor: number;
  netMinor: number;
  taxMinor: number;
  taxRateBps: number;
  /** Linia are stoc gestionat (angajare la comandă): se poate descărca din gestiune la furnizor. */
  dischargeable: boolean;
  /**
   * Produs digital (Faza 14b): intră pe factură ca orice linie, dar NICIODATĂ cu descărcare de gestiune, și nu oprește descărcarea
   * celorlalte linii (are un singur `useStock` pe factură, iar o linie digitală nu are stoc de descărcat).
   */
  digital?: boolean;
  /** Partea de reducere din puncte a liniei și TVA-ul ei (Faza 15b); lipsesc sau 0 fără puncte. */
  loyaltyDiscountMinor?: number;
  loyaltyDiscountTaxMinor?: number;
  /** Partea de cupon a liniei și TVA-ul ei (Faza 17a); lipsesc sau 0 fără cupon. */
  couponDiscountMinor?: number;
  couponDiscountTaxMinor?: number;
  /** Partea din linie plătită cu voucher cadou (Faza 15c); lipsește sau 0 fără voucher. */
  voucherShareMinor?: number;
}

export interface DraftOrder {
  lines: readonly DraftOrderLine[];
  discountMinor: number;
  shippingMinor: number;
  shippingTaxMinor: number;
  codFeeMinor: number;
  codFeeTaxMinor: number;
  taxMinor: number;
  totalMinor: number;
  taxRateBps: number;
  /**
   * Voucherul folosit pe comandă (Faza 15c). Totalul și TVA-ul comenzii rămân cele dinaintea voucherului; factura iese pe
   * suma de plătit. Se dau doar ultimele 4 caractere ale codului.
   */
  voucher?: { amountMinor: number; shippingMinor: number; lastFour: string };
}

/** `discount`, `voucher` și `refund_offset`: sume POZITIVE aici și în `invoice_line`; în totaluri se SCAD (semnul îl dă tipul). */
export type DraftLineKind = InvoiceDocLine["kind"];

/** Rândurile care se scad din total. Cele de reducere și de voucher se stornează după VALOARE, nu după cantitate. */
export const isInvoiceDeduction = (kind: string): boolean =>
  kind === "discount" || kind === "voucher" || kind === "refund_offset";
const isDeduction = isInvoiceDeduction;

/** Rândurile care poartă doar bani (fără marfă): stornoul unei rambursări și scăderea lui de pe un storno de marfă. */
const isMoneyKind = (kind: string): boolean => kind === "refund" || kind === "refund_offset";

/** TVA-ul conținut în partea plătită cu voucher: extras din fiecare sumă, pe rândul ei. */
export function voucherTaxMinor(order: {
  lines: ReadonlyArray<{ voucherShareMinor?: number; taxRateBps: number }>;
  voucherShippingMinor: number;
  taxRateBps: number;
}): number {
  return order.lines.reduce(
    (acc, l) => acc + (l.voucherShareMinor ? vatFromGross(l.voucherShareMinor, l.taxRateBps) : 0),
    order.voucherShippingMinor > 0 ? vatFromGross(order.voucherShippingMinor, order.taxRateBps) : 0,
  );
}

export interface DraftLine {
  kind: DraftLineKind;
  orderLineId: string | null;
  sku: string | null;
  title: string;
  unitName: string;
  quantityTicks: bigint;
  unitPriceMinor: number;
  lineTotalMinor: number;
  netMinor: number;
  taxMinor: number;
  taxRateBps: number;
  dischargeStock: boolean;
}

export interface DraftLabels {
  shipping: string;
  codFee: string;
  /** Unitatea pentru servicii (transport, taxă): numele din contul furnizorului. */
  serviceUnit: string;
  /** Denumirea rândului de reducere din puncte (se completează cu numele produsului). */
  pointsDiscount?: string;
  /** Rândul de reducere al unui cupon și al cuponului împreună cu punctele (Faza 17a). */
  couponDiscount?: string;
  couponAndPoints?: string;
  /** Denumirea rândului de folosire a unui voucher cadou (urmează «…XXXX» și rândul acoperit). */
  voucherUse?: string;
}

export interface BuildDraftOptions {
  /** Numele unității din contul furnizorului, pornind de la simbolul unității din magazin. */
  unitName: (symbol: string) => string;
  labels: DraftLabels;
}

export interface InvoiceDraft {
  lines: DraftLine[];
  totalMinor: number;
  taxMinor: number;
  /** Factura cere descărcarea de gestiune: există produse și TOATE se descarcă (o singură bifă pe factură). */
  useStock: boolean;
  /** Pozițiile (de la 1) liniilor emise «cantitate 1», fiindcă prețul unitar rotunjit × cantitatea nu dă totalul încasat. */
  collapsedPositions: number[];
}

const ONE_UNIT_TICKS = QUANTITY_FACTOR;

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

/** Contribuția unei linii la total și la TVA: rândurile de reducere se scad. */
const signOf = (line: { kind: string }): 1 | -1 => (isDeduction(line.kind) ? -1 : 1);
const signedTotal = (lines: ReadonlyArray<{ kind: string; lineTotalMinor: number }>): number =>
  sum(lines.map((l) => signOf(l) * l.lineTotalMinor));
const signedTax = (lines: ReadonlyArray<{ kind: string; taxMinor: number }>): number =>
  sum(lines.map((l) => signOf(l) * l.taxMinor));

/** Un rând care se scade (reducere din puncte sau voucher): o bucată de serviciu, cu valoarea lui și TVA-ul ei. */
function deductionLine(input: {
  kind: "discount" | "voucher" | "refund_offset";
  /** `null` la voucherul care acoperă transportul și la scăderea banilor deja stornați. */
  orderLineId: string | null;
  title: string;
  unitName: string;
  amountMinor: number;
  taxMinor: number;
  taxRateBps: number;
}): DraftLine {
  return {
    kind: input.kind,
    orderLineId: input.orderLineId,
    sku: null,
    title: input.title,
    unitName: input.unitName,
    quantityTicks: ONE_UNIT_TICKS,
    unitPriceMinor: input.amountMinor,
    lineTotalMinor: input.amountMinor,
    netMinor: input.amountMinor - input.taxMinor,
    taxMinor: input.taxMinor,
    taxRateBps: input.taxRateBps,
    dischargeStock: false,
  };
}

/** Cantitatea are cel mult 2 zecimale (multiplu de 100 de zecimi de miime): altfel programul de facturare ar putea rotunji în tăcere. */
export function isInvoiceQuantity(ticks: bigint): boolean {
  const abs = ticks < 0n ? -ticks : ticks;
  return abs % INVOICE_QUANTITY_TICK_MULTIPLE === 0n;
}

/** `round(preț unitar × cantitate)`, o singură rotunjire half-up, exact ca motorul de prețuri pe o linie cu preț unitar întreg. */
export function lineTotalFromUnit(unitPriceMinor: number, quantityTicks: bigint): number {
  const abs = quantityTicks < 0n ? -quantityTicks : quantityTicks;
  const total = Number(
    roundHalfUp(lineByUnitPrice(exactFromMinor(unitPriceMinor), quantityFromTicks(abs))),
  );
  return quantityTicks < 0n ? -total : total;
}

function serviceLine(
  kind: "shipping" | "cod_fee",
  title: string,
  unitName: string,
  grossMinor: number,
  taxMinor: number,
  taxRateBps: number,
): DraftLine {
  return {
    kind,
    orderLineId: null,
    sku: null,
    title,
    unitName,
    quantityTicks: ONE_UNIT_TICKS,
    unitPriceMinor: grossMinor,
    lineTotalMinor: grossMinor,
    netMinor: grossMinor - taxMinor,
    taxMinor,
    taxRateBps,
    dischargeStock: false,
  };
}

export function buildInvoiceDraft(order: DraftOrder, options: BuildDraftOptions): InvoiceDraft {
  const lineDiscounts = sum(
    order.lines.map((l) => (l.loyaltyDiscountMinor ?? 0) + (l.couponDiscountMinor ?? 0)),
  );
  if (order.discountMinor !== lineDiscounts) {
    // singurele reduceri cunoscute sunt cuponul și punctele, repartizate pe linii; altceva nu se ghicește
    throw new InvoiceDraftError(
      "INVOICE_UNSUPPORTED_ORDER",
      "Comanda are o reducere la nivel de comandă, pe care factura nu o poate reprezenta încă",
    );
  }
  const voucher = order.voucher;
  const covered =
    sum(order.lines.map((l) => l.voucherShareMinor ?? 0)) + (voucher?.shippingMinor ?? 0);
  if (covered !== (voucher?.amountMinor ?? 0)) {
    throw new InvoiceDraftError(
      "INVOICE_TOTAL_MISMATCH",
      "Părțile de voucher de pe linii și transport nu dau suma plătită cu voucher",
      { covered, voucherMinor: voucher?.amountMinor ?? 0 },
    );
  }
  const voucherRow = (
    orderLineId: string | null,
    name: string,
    amountMinor: number,
    taxRateBps: number,
  ): DraftLine =>
    deductionLine({
      kind: "voucher",
      orderLineId,
      title: `${options.labels.voucherUse ?? "Voucher"} …${voucher?.lastFour ?? ""}: ${name}`,
      unitName: options.labels.serviceUnit,
      amountMinor,
      taxMinor: vatFromGross(amountMinor, taxRateBps),
      taxRateBps,
    });
  const lines: DraftLine[] = [];
  const collapsed: number[] = [];
  for (const line of order.lines) {
    if (!isInvoiceQuantity(line.quantityTicks)) {
      throw new InvoiceDraftError(
        "INVOICE_QUANTITY_PRECISION",
        `Produsul ${line.sku}: cantitatea comandată are mai mult de 2 zecimale, iar factura acceptă cel mult 2`,
        { sku: line.sku },
      );
    }
    const unitName = options.unitName(line.unitSymbol);
    const exact =
      lineTotalFromUnit(line.unitPriceMinor, line.quantityTicks) === line.lineTotalMinor;
    if (exact) {
      lines.push({
        kind: "product",
        orderLineId: line.id,
        sku: line.sku,
        title: line.variantTitle ? `${line.title} (${line.variantTitle})` : line.title,
        unitName,
        quantityTicks: line.quantityTicks,
        unitPriceMinor: line.unitPriceMinor,
        lineTotalMinor: line.lineTotalMinor,
        netMinor: line.netMinor,
        taxMinor: line.taxMinor,
        taxRateBps: line.taxRateBps,
        dischargeStock: line.dischargeable && line.digital !== true,
      });
    } else {
      // prețul unitar rotunjit × cantitatea nu dă totalul încasat (preț de grup fracționar sau cupon): linia se emite cu
      // cantitatea 1 și totalul EXACT încasat, ca factura să nu difere cu 1 ban; nu se descarcă din gestiune
      collapsed.push(lines.length + 1);
      lines.push({
        kind: "product",
        orderLineId: line.id,
        sku: line.sku,
        title: line.variantTitle ? `${line.title} (${line.variantTitle})` : line.title,
        unitName: options.labels.serviceUnit,
        quantityTicks: ONE_UNIT_TICKS,
        unitPriceMinor: line.lineTotalMinor,
        lineTotalMinor: line.lineTotalMinor,
        netMinor: line.netMinor,
        taxMinor: line.taxMinor,
        taxRateBps: line.taxRateBps,
        dischargeStock: false,
      });
    }
    // un singur rând de reducere pe produs (cupon și puncte), numit după ce conține; TVA-ul e suma celor salvate pe linie
    const points = line.loyaltyDiscountMinor ?? 0;
    const coupon = line.couponDiscountMinor ?? 0;
    if (points + coupon > 0) {
      const name = line.variantTitle ? `${line.title} (${line.variantTitle})` : line.title;
      const label =
        coupon === 0
          ? options.labels.pointsDiscount
          : points === 0
            ? options.labels.couponDiscount
            : options.labels.couponAndPoints;
      lines.push(
        deductionLine({
          kind: "discount",
          orderLineId: line.id,
          title: `${label ?? "Reducere"}: ${name}`,
          unitName: options.labels.serviceUnit,
          amountMinor: points + coupon,
          taxMinor: (line.loyaltyDiscountTaxMinor ?? 0) + (line.couponDiscountTaxMinor ?? 0),
          taxRateBps: line.taxRateBps,
        }),
      );
    }
    if (line.voucherShareMinor) {
      const name = line.variantTitle ? `${line.title} (${line.variantTitle})` : line.title;
      lines.push(voucherRow(line.id, name, line.voucherShareMinor, line.taxRateBps));
    }
  }
  if (order.shippingMinor > 0) {
    lines.push(
      serviceLine(
        "shipping",
        options.labels.shipping,
        options.labels.serviceUnit,
        order.shippingMinor,
        order.shippingTaxMinor,
        order.taxRateBps,
      ),
    );
  }
  if (voucher && voucher.shippingMinor > 0) {
    lines.push(voucherRow(null, options.labels.shipping, voucher.shippingMinor, order.taxRateBps));
  }
  if (order.codFeeMinor > 0) {
    lines.push(
      serviceLine(
        "cod_fee",
        options.labels.codFee,
        options.labels.serviceUnit,
        order.codFeeMinor,
        order.codFeeTaxMinor,
        order.taxRateBps,
      ),
    );
  }

  const totalMinor = signedTotal(lines);
  const taxMinor = signedTax(lines);
  // verificarea pe comandă: fără rândurile de voucher, factura trebuie să dea EXACT totalul și TVA-ul comenzii
  const beforeVoucher = lines.filter((l) => l.kind !== "voucher");
  const linesTotal = signedTotal(beforeVoucher);
  const linesTax = signedTax(beforeVoucher);
  if (linesTotal !== order.totalMinor || linesTax !== order.taxMinor) {
    throw new InvoiceDraftError(
      "INVOICE_TOTAL_MISMATCH",
      `Liniile facturii (total ${linesTotal}, TVA ${linesTax}) nu coincid cu comanda (total ${order.totalMinor}, TVA ${order.taxMinor})`,
      {
        linesTotal,
        orderTotal: order.totalMinor,
        linesTax,
        orderTax: order.taxMinor,
      },
    );
  }
  const products = lines.filter((l) => l.kind === "product");
  // liniile digitale nu au stoc de descărcat: nu influențează bifa, dar nici nu o pot cere singure
  const digitalIds = new Set(order.lines.filter((l) => l.digital === true).map((l) => l.id));
  const stocked = products.filter(
    (l) => !(l.orderLineId !== null && digitalIds.has(l.orderLineId)),
  );
  return {
    lines,
    totalMinor,
    taxMinor,
    useStock: stocked.length > 0 && stocked.every((l) => l.dischargeStock),
    collapsedPositions: collapsed,
  };
}

// ---------------------------------------------------------------------------
// Storno parțial (retur parțial): doar pe produse; transportul NU se stornează automat (decizia 2026-11-22)
// ---------------------------------------------------------------------------

export interface StornoSourceLine {
  orderLineId: string;
  sku: string;
  title: string;
  unitName: string;
  quantityTicks: bigint;
  unitPriceMinor: number;
  lineTotalMinor: number;
  taxMinor: number;
  taxRateBps: number;
  /** Valoarea rândului de reducere din puncte al liniei pe factură (Faza 15b). */
  discountMinor?: number;
  /** Denumirea rândului de reducere, ca pe factură. */
  discountTitle?: string;
  discountUnitName?: string;
  /** Valoarea rândului de voucher al liniei pe factură (Faza 15c). */
  voucherMinor?: number;
  voucherTitle?: string;
  voucherUnitName?: string;
}

/** Ce s-a stornat deja din linia originală (suma documentelor storno emise sau în coadă). */
export interface StornoReturned {
  quantityTicks: bigint;
  lineTotalMinor: number;
  taxMinor: number;
}

export interface StornoRequestLine {
  orderLineId: string;
  quantityTicks: bigint;
}

export interface PartialStorno {
  /** Liniile cu cantitate și sume POZITIVE (așa se păstrează în `invoice_line`); spre furnizor se trimit negate (`negateLines`). */
  lines: DraftLine[];
  totalMinor: number;
  taxMinor: number;
}

/**
 * Liniile unui storno parțial. Suma unei returnări parțiale = `round(preț unitar × cantitate)`; ULTIMA bucată din linie ia
 * restul exact al TOTALULUI (total original minus ce s-a stornat deja), ca suma stornourilor unei linii să fie EXACT totalul liniei.
 * Cantitatea totală stornată nu poate depăși cantitatea facturată.
 */
export function buildPartialStorno(
  source: readonly StornoSourceLine[],
  returned: ReadonlyMap<string, StornoReturned>,
  requested: readonly StornoRequestLine[],
): PartialStorno {
  if (requested.length === 0) {
    throw new InvoiceDraftError("INVOICE_RETURN_INVALID", "Stornoul parțial nu are nicio linie");
  }
  const seen = new Set<string>();
  const lines: DraftLine[] = [];
  for (const req of requested) {
    if (seen.has(req.orderLineId)) {
      throw new InvoiceDraftError("INVOICE_RETURN_INVALID", "O linie apare de două ori în storno");
    }
    seen.add(req.orderLineId);
    const original = source.find((l) => l.orderLineId === req.orderLineId);
    if (!original) {
      throw new InvoiceDraftError(
        "INVOICE_RETURN_INVALID",
        "Linia nu face parte din factura originală",
      );
    }
    if (req.quantityTicks <= 0n || !isInvoiceQuantity(req.quantityTicks)) {
      throw new InvoiceDraftError(
        "INVOICE_RETURN_INVALID",
        `Produsul ${original.sku}: cantitatea returnată trebuie să fie pozitivă, cu cel mult 2 zecimale`,
      );
    }
    const done = returned.get(req.orderLineId) ?? {
      quantityTicks: 0n,
      lineTotalMinor: 0,
      taxMinor: 0,
    };
    const remaining = original.quantityTicks - done.quantityTicks;
    if (req.quantityTicks > remaining) {
      throw new InvoiceDraftError(
        "INVOICE_RETURN_INVALID",
        `Produsul ${original.sku}: se returnează mai mult decât a rămas din cantitatea facturată`,
      );
    }
    const isLast = req.quantityTicks === remaining;
    const total = isLast
      ? original.lineTotalMinor - done.lineTotalMinor
      : lineTotalFromUnit(original.unitPriceMinor, req.quantityTicks);
    // TVA-ul fiecărei linii se extrage din brutul ei, ca la orice linie (și cum o calculează furnizorul); suma TVA-urilor unei linii
    // stornate în bucăți poate diferi cu cel mult câțiva bani de TVA-ul liniei originale (de confirmat cu contabilul)
    const tax = vatFromGross(total, original.taxRateBps);
    lines.push({
      kind: "product",
      orderLineId: original.orderLineId,
      sku: original.sku,
      title: original.title,
      unitName: original.unitName,
      quantityTicks: req.quantityTicks,
      unitPriceMinor: original.unitPriceMinor,
      lineTotalMinor: total,
      netMinor: total - tax,
      taxMinor: tax,
      taxRateBps: original.taxRateBps,
      dischargeStock: false,
    });
    const deductions = [
      {
        kind: "discount" as const,
        amount: original.discountMinor,
        title: original.discountTitle,
        unitName: original.discountUnitName,
      },
      {
        kind: "voucher" as const,
        amount: original.voucherMinor,
        title: original.voucherTitle,
        unitName: original.voucherUnitName,
      },
    ];
    // ce a rămas din linie după reducere, înaintea și acum: voucherul e o plată peste acest rest (Faza 17a). Fără reducere,
    // restul e chiar brutul, ca înainte.
    let base = original.lineTotalMinor;
    let before = done.lineTotalMinor;
    let now = total;
    for (const deduction of deductions) {
      if (!deduction.amount) continue;
      // partea bucăților stornate: aceeași regulă ca la rambursare (cumulat, ultima bucată ia restul)
      const share = discountShareForReturn({
        lineDiscountMinor: deduction.amount,
        lineGrossMinor: base,
        grossBeforeMinor: before,
        grossNowMinor: now,
      });
      if (deduction.kind === "discount") {
        const taken = discountShareForReturn({
          lineDiscountMinor: deduction.amount,
          lineGrossMinor: base,
          grossBeforeMinor: 0,
          grossNowMinor: before,
        });
        base -= deduction.amount;
        before -= taken;
        now -= share;
      }
      if (share > 0) {
        lines.push(
          deductionLine({
            kind: deduction.kind,
            orderLineId: original.orderLineId,
            title: deduction.title ?? original.title,
            unitName: deduction.unitName ?? original.unitName,
            amountMinor: share,
            taxMinor: vatFromGross(share, original.taxRateBps),
            taxRateBps: original.taxRateBps,
          }),
        );
      }
    }
  }
  return {
    lines,
    totalMinor: signedTotal(lines),
    taxMinor: signedTax(lines),
  };
}

// ---------------------------------------------------------------------------
// Stornoul «total» ca REST nestornat (mini-faza storno-total, decizia 2026-11-23)
// ---------------------------------------------------------------------------

/** O linie a facturii de stornat (produs, transport sau taxă de ramburs), așa cum e înghețată pe documentul emis. */
export interface StornoParentLine {
  kind: DraftLineKind;
  orderLineId: string | null;
  sku: string | null;
  title: string;
  unitName: string;
  quantityTicks: bigint;
  unitPriceMinor: number;
  lineTotalMinor: number;
  netMinor: number;
  taxMinor: number;
  taxRateBps: number;
}

/** O linie dintr-un storno existent (parțial), cu cantitate și sume POZITIVE, ca în `invoice_line`. */
export interface StornoEarlierLine {
  kind: string;
  orderLineId: string | null;
  quantityTicks: bigint;
  lineTotalMinor: number;
  taxMinor: number;
}

/** Denumirea și unitatea rândului prin care un storno de marfă scade banii deja stornați. */
export interface RefundOffsetLabels {
  title: string;
  unitName: string;
}

/** Banii stornați prin rambursări și încă nescăzuți de pe un storno de marfă, cu TVA-ul lor. */
export function openRefunds(
  earlier: ReadonlyArray<{ kind: string; lineTotalMinor: number; taxMinor: number }>,
): { totalMinor: number; taxMinor: number } {
  const money = earlier.filter((l) => isMoneyKind(l.kind));
  const signed = (value: "lineTotalMinor" | "taxMinor"): number =>
    money.reduce((acc, l) => acc + signOf(l) * l[value], 0);
  return { totalMinor: signed("lineTotalMinor"), taxMinor: signed("taxMinor") };
}

/** Cota comună a liniilor; o factură cu mai multe cote nu are o cotă sigură pentru un rând doar de bani. */
export function singleTaxRate(lines: ReadonlyArray<{ taxRateBps: number }>): number {
  const [first, ...rest] = new Set(lines.map((l) => l.taxRateBps));
  if (first === undefined || rest.length > 0) {
    throw new InvoiceDraftError(
      "INVOICE_RETURN_INVALID",
      "Factura are mai multe cote de TVA: suma de bani nu se poate storna automat",
    );
  }
  return first;
}

/** Rândul care scade, de pe un storno de marfă, banii deja stornați. TVA-ul e cel al stornourilor de bani, la ban. */
export function refundOffsetLine(
  amount: { totalMinor: number; taxMinor: number },
  taxRateBps: number,
  labels: RefundOffsetLabels,
): DraftLine {
  return deductionLine({
    kind: "refund_offset",
    orderLineId: null,
    title: labels.title,
    unitName: labels.unitName,
    amountMinor: amount.totalMinor,
    taxMinor: amount.taxMinor,
    taxRateBps,
  });
}

/**
 * Stornoul unei rambursări de bani fără retur: o singură linie cu suma rambursată, TVA extras din brut la cota facturii, fără
 * stoc. Refuză orice sumă care ar duce stornourile peste totalul facturii.
 */
export function buildRefundStorno(input: {
  amountMinor: number;
  /** Suma celorlalte stornouri ale facturii. */
  stornoedMinor: number;
  invoiceTotalMinor: number;
  taxRateBps: number;
  title: string;
  unitName: string;
}): PartialStorno {
  const { amountMinor } = input;
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new InvoiceDraftError(
      "INVOICE_RETURN_INVALID",
      "Suma de stornat trebuie să fie pozitivă",
    );
  }
  if (input.stornoedMinor + amountMinor > input.invoiceTotalMinor) {
    throw new InvoiceDraftError(
      "INVOICE_STORNO_EXCEEDS_TOTAL",
      `Rambursarea (${amountMinor} bani) depășește ce a rămas nestornat din factură`,
    );
  }
  const taxMinor = vatFromGross(amountMinor, input.taxRateBps);
  const line: DraftLine = {
    kind: "refund",
    orderLineId: null,
    sku: null,
    title: input.title,
    unitName: input.unitName,
    quantityTicks: ONE_UNIT_TICKS,
    unitPriceMinor: amountMinor,
    lineTotalMinor: amountMinor,
    netMinor: amountMinor - taxMinor,
    taxMinor,
    taxRateBps: input.taxRateBps,
    dischargeStock: false,
  };
  return { lines: [line], totalMinor: amountMinor, taxMinor };
}

/**
 * Restul nestornat al unei facturi: pe fiecare linie, cantitatea și brutul rămase după toate stornourile existente (ultima bucată ia
 * restul EXACT al brutului liniei). Liniile neatinse de stornouri se copiază cu valorile lor din factură (inclusiv TVA); liniile
 * atinse primesc TVA extras din brutul restului, ca orice storno (decizia 2026-11-23: suma TVA poate diferi de TVA-ul liniei cu cel
 * mult 1 ban, de confirmat cu contabilul). Transportul și taxa de ramburs intră în rest cât timp nu au fost stornate.
 *
 * Refuză (nu ascunde): stornouri care depășesc cantitatea sau brutul unei linii, sau un total care nu se închide la ban
 * (`brut stornat anterior + brut rest = brutul facturii`).
 */
export function buildRemainderStorno(
  parent: readonly StornoParentLine[],
  earlier: readonly StornoEarlierLine[],
  offset: RefundOffsetLabels = { title: "", unitName: "" },
): PartialStorno {
  // rândurile de reducere și de voucher au aceeași linie de comandă ca produsul: cheia îi ține separați (voucherul de pe
  // transport nu are linie de comandă, deci are și el cheia lui)
  const keyOf = (l: { kind: string; orderLineId: string | null }): string =>
    isDeduction(l.kind) ? `${l.kind}:${l.orderLineId}` : (l.orderLineId ?? `kind:${l.kind}`);
  const done = new Map<string, { quantityTicks: bigint; lineTotalMinor: number }>();
  for (const e of earlier.filter((l) => !isMoneyKind(l.kind))) {
    const prev = done.get(keyOf(e)) ?? { quantityTicks: 0n, lineTotalMinor: 0 };
    done.set(keyOf(e), {
      quantityTicks: prev.quantityTicks + e.quantityTicks,
      lineTotalMinor: prev.lineTotalMinor + e.lineTotalMinor,
    });
  }
  const known = new Set(parent.map(keyOf));
  for (const key of done.keys()) {
    if (!known.has(key)) {
      throw new InvoiceDraftError(
        "INVOICE_RETURN_INVALID",
        "Un storno existent are o linie care nu face parte din factura originală",
      );
    }
  }
  const lines: DraftLine[] = [];
  for (const p of parent) {
    const d = done.get(keyOf(p)) ?? { quantityTicks: 0n, lineTotalMinor: 0 };
    const remainingTotal = p.lineTotalMinor - d.lineTotalMinor;
    // rândurile care se scad se stornează după VALOARE (fiecare storno are câte «o bucată» din ele): rămâne o bucată cât e
    // valoare
    const remainingQty = isDeduction(p.kind)
      ? remainingTotal > 0
        ? p.quantityTicks
        : 0n
      : p.quantityTicks - d.quantityTicks;
    if (remainingQty < 0n || remainingTotal < 0) {
      throw new InvoiceDraftError(
        "INVOICE_STORNO_EXCEEDS_TOTAL",
        `Stornourile existente depășesc factura la linia «${p.title}»`,
        { orderLineId: p.orderLineId, kind: p.kind },
      );
    }
    if (remainingQty === 0n) {
      if (remainingTotal !== 0) {
        throw new InvoiceDraftError(
          "INVOICE_TOTAL_MISMATCH",
          `Linia «${p.title}» e stornată integral ca cantitate, dar brutul stornat și cel al facturii nu coincid`,
          { remainingTotal },
        );
      }
      continue;
    }
    const untouched = d.quantityTicks === 0n && d.lineTotalMinor === 0;
    const tax = untouched ? p.taxMinor : vatFromGross(remainingTotal, p.taxRateBps);
    lines.push({
      kind: p.kind,
      orderLineId: p.orderLineId,
      sku: p.sku,
      title: p.title,
      unitName: p.unitName,
      quantityTicks: remainingQty,
      unitPriceMinor: isDeduction(p.kind) ? remainingTotal : p.unitPriceMinor,
      lineTotalMinor: remainingTotal,
      netMinor: untouched ? p.netMinor : remainingTotal - tax,
      taxMinor: tax,
      taxRateBps: p.taxRateBps,
      dischargeStock: false,
    });
  }
  // banii deja stornați fără marfă se scad din restul de marfă; când acoperă tot, nu mai e nimic de stornat
  const money = openRefunds(earlier);
  if (money.totalMinor > 0) {
    const goodsMinor = signedTotal(lines);
    if (money.totalMinor > goodsMinor) {
      throw new InvoiceDraftError(
        "INVOICE_STORNO_EXCEEDS_TOTAL",
        "Banii deja stornați depășesc ce a mai rămas din factură",
        { moneyMinor: money.totalMinor, goodsMinor },
      );
    }
    if (money.totalMinor === goodsMinor) lines.length = 0;
    else lines.push(refundOffsetLine(money, singleTaxRate(parent), offset));
  }
  const totalMinor = signedTotal(lines);
  const earlierMinor = signedTotal(earlier);
  const invoiceMinor = signedTotal(parent);
  if (earlierMinor + totalMinor !== invoiceMinor) {
    throw new InvoiceDraftError(
      "INVOICE_TOTAL_MISMATCH",
      `Brutul stornat (${earlierMinor} + ${totalMinor} bani) nu coincide cu brutul facturii (${invoiceMinor} bani)`,
      { earlierMinor, remainderMinor: totalMinor, invoiceMinor },
    );
  }
  return { lines, totalMinor, taxMinor: signedTax(lines) };
}

/**
 * Liniile restului, pregătite pentru furnizor: dacă `round(preț unitar × cantitate)` nu dă brutul rămas al liniei (ultima bucată ia
 * restul EXACT, iar furnizorul recalculează preț × cantitate), linia pleacă «cantitatea 1 × brutul rămas», ca la factură
 * (`buildInvoiceDraft`, aceeași regulă: documentul nu diferă cu 1 ban de ce s-a încasat). În baza noastră rămân cantitatea reală.
 */
export function collapseInexactLines(
  lines: readonly DraftLine[],
  serviceUnit: string,
): DraftLine[] {
  return lines.map((l) => {
    if (lineTotalFromUnit(l.unitPriceMinor, l.quantityTicks) === l.lineTotalMinor) return l;
    return {
      ...l,
      quantityTicks: ONE_UNIT_TICKS,
      unitPriceMinor: l.lineTotalMinor,
      unitName: serviceUnit,
      dischargeStock: false,
    };
  });
}

/** Liniile unui storno parțial așa cum le primește furnizorul: cantitate și sume cu semn schimbat (factură cu cantități negative). */
export function negateLines<
  T extends { quantityTicks: bigint; lineTotalMinor: number; taxMinor: number },
>(lines: readonly T[]): T[] {
  return lines.map((l) => ({
    ...l,
    quantityTicks: -l.quantityTicks,
    lineTotalMinor: -l.lineTotalMinor,
    taxMinor: -l.taxMinor,
  }));
}

/**
 * Linia așa cum o cere contractul furnizorului (`InvoiceDocLine`): denumirea și SKU-ul, fără câmpuri interne. Rândul de
 * reducere pleacă cu cantitate și sume cu semn schimbat (preț unitar pozitiv), ca documentul să dea suma de plătit.
 */
export function toDocLines(lines: readonly DraftLine[]): InvoiceDocLine[] {
  return lines.map((l) => ({
    kind: l.kind,
    name: l.title,
    code: l.sku,
    unitName: l.unitName,
    quantityTicks: signOf(l) === 1 ? l.quantityTicks : -l.quantityTicks,
    unitPriceMinor: l.unitPriceMinor,
    lineTotalMinor: signOf(l) * l.lineTotalMinor,
    taxMinor: signOf(l) * l.taxMinor,
    taxRateBps: l.taxRateBps,
    dischargeStock: l.dischargeStock,
  }));
}
