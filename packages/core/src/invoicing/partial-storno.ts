import { vatFromGross } from "@ecom/shared";
import { inTx, type Db } from "../db-tx";
import { addOrderEvent } from "../orders/order-service";
import {
  InvoiceDraftError,
  buildPartialStorno,
  buildRefundStorno,
  openRefunds,
  refundOffsetLine,
  singleTaxRate,
  type StornoRequestLine,
  type StornoReturned,
  type StornoSourceLine,
} from "./invoice-draft";
import {
  DOC_KEY_INVOICE,
  DOC_KEY_STORNO_REFUND_PREFIX,
  DOC_KEY_STORNO_TOTAL,
  offsetLabels,
  refuseStorno,
} from "./invoice-schedule";
import { InvoiceServiceError } from "./invoice-service-error";
import { readInvoicingSettings } from "./invoice-settings";

/**
 * Storno PARȚIAL pe produse (retur parțial), mutat din `InvoiceService.requestPartialStorno` fără nicio schimbare de logică, ca să
 * poată fi apelat și din tranzacția care confirmă rambursarea unui retur (Faza 14). `reference` identifică returul (unic pe comandă:
 * aceeași cerere repetată nu emite al doilea document). Transportul NU se stornează automat (decizia 2026-11-22; întrebarea #11 din
 * INTREBARI-CONTABIL, 🟡).
 */
export async function queuePartialStorno(
  db: Db,
  orderId: string,
  reference: string,
  returns: readonly StornoRequestLine[],
  actorLabel: string,
): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(reference)) {
    throw new InvoiceServiceError("INVOICE_STATE_INVALID", "Referința returului nu e validă");
  }
  return inTx(db, async (tx) => {
    await tx.$queryRaw`SELECT id FROM customer_order WHERE id = ${orderId} FOR UPDATE`;
    const parent = await tx.invoice.findUnique({
      where: { orderId_docKey: { orderId, docKey: "invoice" } },
      include: { lines: true },
    });
    if (!parent || parent.status !== "issued") {
      throw new InvoiceServiceError(
        "INVOICE_STATE_INVALID",
        "Comanda nu are o factură emisă de stornat",
      );
    }
    const total = await tx.invoice.findUnique({
      where: { orderId_docKey: { orderId, docKey: "storno:total" } },
      select: { status: true },
    });
    if (total && total.status !== "skipped") {
      throw new InvoiceServiceError("INVOICE_STATE_INVALID", "Factura a fost deja stornată total");
    }
    const earlier = await tx.invoice.findMany({
      where: {
        orderId,
        kind: "storno",
        docKey: { startsWith: "storno:" },
        parentId: parent.id,
        status: { not: "skipped" },
      },
      include: { lines: true },
    });
    const returned = new Map<string, StornoReturned>();
    for (const s of earlier) {
      for (const l of s.lines) {
        // cantitatea și brutul stornate se numără din rândurile de PRODUS; rândul de reducere se deduce din ele
        if (!l.orderLineId || l.kind !== "product") continue;
        const prev = returned.get(l.orderLineId) ?? {
          quantityTicks: 0n,
          lineTotalMinor: 0,
          taxMinor: 0,
        };
        returned.set(l.orderLineId, {
          quantityTicks: prev.quantityTicks + l.quantityTicks,
          lineTotalMinor: prev.lineTotalMinor + l.lineTotalMinor,
          taxMinor: prev.taxMinor + l.taxMinor,
        });
      }
    }
    const source: StornoSourceLine[] = parent.lines
      .filter((l) => l.kind === "product" && l.orderLineId !== null)
      .map((l) => {
        const deductionOf = (kind: string) =>
          parent.lines.find((d) => d.kind === kind && d.orderLineId === l.orderLineId);
        const discount = deductionOf("discount");
        const voucher = deductionOf("voucher");
        return {
          orderLineId: l.orderLineId as string,
          sku: l.sku as string,
          title: l.title,
          unitName: l.unitName,
          quantityTicks: l.quantityTicks,
          unitPriceMinor: l.unitPriceMinor,
          lineTotalMinor: l.lineTotalMinor,
          taxMinor: l.taxMinor,
          taxRateBps: l.taxRateBps,
          ...(discount
            ? {
                discountMinor: discount.lineTotalMinor,
                discountTitle: discount.title,
                discountUnitName: discount.unitName,
              }
            : {}),
          ...(voucher
            ? {
                voucherMinor: voucher.lineTotalMinor,
                voucherTitle: voucher.title,
                voucherUnitName: voucher.unitName,
              }
            : {}),
        };
      });
    const storno = buildPartialStorno(source, returned, returns);
    // suma stornourilor (brut) nu depășește niciodată totalul facturii: ce s-a stornat deja în bani (rambursare fără retur) se
    // scade, pe un rând separat; orice altă depășire se refuză
    let { lines, totalMinor, taxMinor } = storno;
    const earlierMinor = earlier.reduce((acc, s) => acc + s.totalMinor, 0);
    const excess = earlierMinor + totalMinor - parent.totalMinor;
    if (excess > 0) {
      const money = openRefunds(earlier.flatMap((s) => s.lines));
      if (excess > money.totalMinor) {
        throw new InvoiceServiceError(
          "INVOICE_STORNO_EXCEEDS_TOTAL",
          "Stornoul ar duce suma stornată peste totalul facturii",
        );
      }
      const rate = singleTaxRate(lines);
      const tax = excess === money.totalMinor ? money.taxMinor : vatFromGross(excess, rate);
      const offset = refundOffsetLine(
        { totalMinor: excess, taxMinor: tax },
        rate,
        await offsetLabels(tx),
      );
      lines = [...lines, offset];
      totalMinor -= excess;
      taxMinor -= tax;
      // banii acoperă deja toată marfa cerută: nu mai e nimic de stornat
      if (totalMinor === 0) return null;
    }
    const created = await tx.invoice.createManyAndReturn({
      data: [
        {
          orderId,
          kind: "storno",
          docKey: `storno:${reference}`,
          parentId: parent.id,
          totalMinor,
          taxMinor,
          requestedBy: actorLabel,
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });
    const id = created[0]?.id ?? null;
    if (!id) return null;
    await tx.invoiceLine.createMany({
      data: lines.map((l, index) => ({
        invoiceId: id,
        position: index + 1,
        kind: l.kind,
        orderLineId: l.orderLineId,
        sku: l.sku,
        title: l.title,
        unitName: l.unitName,
        quantityTicks: l.quantityTicks,
        unitPriceMinor: l.unitPriceMinor,
        lineTotalMinor: l.lineTotalMinor,
        netMinor: l.netMinor,
        taxMinor: l.taxMinor,
        taxRateBps: l.taxRateBps,
        dischargeStock: false,
      })),
    });
    await tx.invoiceEvent.create({
      data: {
        invoiceId: id,
        type: "queued",
        message: "Stornoul parțial a fost pus în coadă",
        data: { reference },
      },
    });
    await addOrderEvent(tx, orderId, {
      type: "invoice.partial_storno_requested",
      message: `Stornoul parțial a fost cerut de ${actorLabel} (în coadă)`,
      actorLabel,
      data: { invoiceId: id, reference },
    });
    return id;
  });
}

/**
 * Storno pentru o rambursare PARȚIALĂ de bani fără retur (decizia 2026-12-23): o singură linie cu suma rambursată, TVA extras din
 * brut la cota facturii, fără stoc. Se apelează din tranzacția care confirmă rambursarea. Un document pe rambursare (cheia poartă
 * id-ul ei). Nu se creează nimic dacă nu există factură sau dacă stornoul total o acoperă deja; o sumă peste ce a rămas
 * nestornat se refuză cu alertă, fără să blocheze rambursarea (banii s-au întors deja).
 */
export async function queueRefundStorno(
  db: Db,
  orderId: string,
  refund: { refundId: string; amountMinor: number },
): Promise<string | null> {
  return inTx(db, async (tx) => {
    await tx.$queryRaw`SELECT id FROM customer_order WHERE id = ${orderId} FOR UPDATE`;
    const parent = await tx.invoice.findUnique({
      where: { orderId_docKey: { orderId, docKey: DOC_KEY_INVOICE } },
      select: { id: true, status: true, totalMinor: true },
    });
    if (!parent || parent.status === "skipped") return null;
    await tx.$queryRaw`SELECT id FROM invoice WHERE id = ${parent.id} FOR UPDATE`;
    const docKey = `${DOC_KEY_STORNO_REFUND_PREFIX}${refund.refundId}`;
    const stornos = await tx.invoice.findMany({
      where: { orderId, kind: "storno", parentId: parent.id, status: { not: "skipped" } },
      select: { docKey: true, totalMinor: true },
    });
    if (stornos.some((s) => s.docKey === docKey || s.docKey === DOC_KEY_STORNO_TOTAL)) return null;

    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { taxRateBps: true, lines: { select: { taxRateBps: true } } },
    });
    const settings = await readInvoicingSettings(tx);
    let storno;
    try {
      storno = buildRefundStorno({
        amountMinor: refund.amountMinor,
        stornoedMinor: stornos.reduce((acc, s) => acc + s.totalMinor, 0),
        invoiceTotalMinor: parent.totalMinor,
        taxRateBps: singleTaxRate([order, ...order.lines]),
        title: settings.refundLabel,
        unitName: settings.serviceUnit,
      });
    } catch (error) {
      if (!(error instanceof InvoiceDraftError)) throw error;
      await refuseStorno(tx, { id: parent.id, orderId }, error.message, {
        trigger: "payment.refunded",
        dedupKey: `${parent.id}:${refund.refundId}`,
        context: "Rambursare fără storno",
      });
      return null;
    }
    const created = await tx.invoice.createManyAndReturn({
      data: [
        {
          orderId,
          kind: "storno",
          docKey,
          parentId: parent.id,
          totalMinor: storno.totalMinor,
          taxMinor: storno.taxMinor,
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });
    const id = created[0]?.id ?? null;
    if (!id) return null;
    await tx.invoiceLine.createMany({
      data: storno.lines.map((l, index) => ({ invoiceId: id, position: index + 1, ...l })),
    });
    await tx.invoiceEvent.create({
      data: {
        invoiceId: id,
        type: "queued",
        message: "Stornoul rambursării parțiale a fost pus în coadă",
        data: { refundId: refund.refundId },
      },
    });
    await addOrderEvent(tx, orderId, {
      type: "invoice.partial_storno_requested",
      message: "Stornoul rambursării parțiale a fost pus în coadă",
      data: { invoiceId: id, refundId: refund.refundId },
    });
    return id;
  });
}
