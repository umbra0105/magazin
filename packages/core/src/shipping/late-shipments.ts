import type { Prisma, PrismaClient } from "@ecom/db";
import { localDateTime } from "@ecom/shared";
import { samedayStatus, wootproStatus } from "@ecom/integrations";
import { addWorkdaysEndOfDay, MAX_RESERVATION_WORKDAYS } from "../inventory/workdays";
import {
  notifyAdmins,
  orderContext,
  type NewNotification,
} from "../notifications/admin-notifications";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { col, type ReportTable } from "../reports/report-table";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Colete întârziate (Faza 20a). DOAR CITIRE din datele deja sincronizate (`Shipment`, `ShipmentEvent`): nu apelează curierii, nu
 * declanșează sincronizări, nu schimbă starea nicio expediere sau comandă și nu comunică nimic clientului. Singura scriere e
 * notificarea internă din clopoțel (`shipment_late`, un rând în tabela existentă, o singură dată pe expediere și fel).
 *
 * Definiția (documentată în `docs/RAPOARTE.md`): expedieri `outbound`, nelivrate și neanulate (`cancelledAt` nul), în două feluri:
 *  - **Neridicat** (`not_picked_up`): starea `created`; ziua de start e ziua creării (`createdAt`, ziua LOCALĂ a magazinului);
 *  - **Nelivrat** (`not_delivered`): starea `picked_up` sau `in_transit`; ziua de start e ziua primului eveniment de ridicare
 *    (dacă lipsește, ziua creării).
 *
 * «Peste prag» folosește aceeași regulă ca rezervările prin transfer bancar (`addWorkdaysEndOfDay`): ziua de start NU se
 * numără; termenul e SFÂRȘITUL (23:59:59.999, ora magazinului) celei de-a `shipping.lateAfterWorkdays`-a zile lucrătoare după ea
 * (sâmbăta, duminica și zilele din `regional.nonWorkingDates` nu se numără); coletul e întârziat de la prima clipă de după
 * termen. Un singur calendar: nu există o a doua implementare de zile lucrătoare.
 *
 * Datele personale (nume, email, telefon, adresă) NU intră în nicio structură de aici: un rând poartă numărul comenzii,
 * curierul, AWB-ul, felul, zilele scurse și legătura spre comandă.
 */

export const LATE_SHIPMENT_KINDS = ["not_picked_up", "not_delivered"] as const;
export type LateShipmentKind = (typeof LATE_SHIPMENT_KINDS)[number];

/** Pragul `shipping.lateAfterWorkdays`: întreg între 1 și 30 (la fel de strict ca setarea din registru). */
export const MIN_LATE_WORKDAYS = 1;
export const MAX_LATE_WORKDAYS = 30;

/** Câte expedieri deschise citește o rulare (plafon de siguranță; o expediere deschisă nu stă luni de zile). */
export const LATE_SHIPMENTS_SCAN_LIMIT = 5000;

export interface LateCalendar {
  timeZone: string;
  /** `regional.nonWorkingDates`: date locale `AAAA-LL-ZZ`. */
  nonWorkingDates?: readonly string[];
}

export interface LateSettings extends LateCalendar {
  /** `shipping.lateAfterWorkdays`. */
  lateAfterWorkdays: number;
}

function assertThreshold(workdays: number): void {
  if (!Number.isInteger(workdays) || workdays < MIN_LATE_WORKDAYS || workdays > MAX_LATE_WORKDAYS) {
    throw new RangeError(
      `Pragul coletelor întârziate trebuie să fie un întreg între ${MIN_LATE_WORKDAYS} și ${MAX_LATE_WORKDAYS} zile lucrătoare`,
    );
  }
}

/** A trecut `now` de termenul (sfârșitul celei de-a `workdays`-a zile lucrătoare după ziua lui `startedAt`)? */
export function isPastLateThreshold(
  startedAt: Date,
  now: Date,
  workdays: number,
  timeZone: string,
  nonWorkingDates: readonly string[] = [],
): boolean {
  assertThreshold(workdays);
  return (
    now.getTime() > addWorkdaysEndOfDay(startedAt, workdays, timeZone, nonWorkingDates).getTime()
  );
}

/**
 * Câte zile lucrătoare COMPLETE au trecut de după ziua lui `startedAt` până la `now` (ziua de start nu se numără). Coerent cu
 * pragul: `isPastLateThreshold(…, n)` ⇔ `completedWorkdaysSince(…) ≥ n`. Se calculează din același calendar (căutare binară peste
 * `addWorkdaysEndOfDay`), plafonat la durata maximă a calendarului de rezervări.
 */
export function completedWorkdaysSince(
  startedAt: Date,
  now: Date,
  timeZone: string,
  nonWorkingDates: readonly string[] = [],
): number {
  let low = 0;
  let high = MAX_RESERVATION_WORKDAYS;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (now.getTime() > addWorkdaysEndOfDay(startedAt, mid, timeZone, nonWorkingDates).getTime()) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low;
}

export interface TrackingEventLike {
  code: string;
  label: string;
  occurredAt: Date;
}

/** Este evenimentul unul de ridicare, după codurile curierului? (Starea normalizată nu se păstrează pe eveniment.) */
function isPickupEvent(provider: string, event: TrackingEventLike): boolean {
  if (provider === "wootpro") {
    const id = Number(event.code);
    return event.code.trim() !== "" && Number.isInteger(id) && wootproStatus(id) === "picked_up";
  }
  if (provider === "sameday") return samedayStatus(event.label) === "picked_up";
  if (provider === "demo") return event.code === "picked_up";
  return false;
}

/** Momentul primului eveniment de ridicare, sau `null` (expediere manuală, curier necunoscut sau fără eveniment de ridicare). */
export function pickupStartedAt(
  provider: string | null,
  events: readonly TrackingEventLike[],
): Date | null {
  if (!provider) return null;
  let first: Date | null = null;
  for (const event of events) {
    if (!isPickupEvent(provider, event)) continue;
    if (first === null || event.occurredAt.getTime() < first.getTime()) first = event.occurredAt;
  }
  return first;
}

export interface LateCandidate {
  kind: string;
  status: string;
  provider: string | null;
  createdAt: Date;
  cancelledAt: Date | null;
}

/** Felul întârzierii și ziua de start, sau `null` dacă expedierea nu intră în definiție (livrată, anulată, întoarsă, retur). */
export function lateStartOf(
  shipment: LateCandidate,
  events: readonly TrackingEventLike[],
): { kind: LateShipmentKind; startedAt: Date } | null {
  if (shipment.kind !== "outbound" || shipment.cancelledAt !== null) return null;
  if (shipment.status === "created") {
    return { kind: "not_picked_up", startedAt: shipment.createdAt };
  }
  if (shipment.status === "picked_up" || shipment.status === "in_transit") {
    return {
      kind: "not_delivered",
      startedAt: pickupStartedAt(shipment.provider, events) ?? shipment.createdAt,
    };
  }
  return null;
}

export const LATE_KIND_LABELS: Readonly<Record<LateShipmentKind, string>> = {
  not_picked_up: "Neridicat peste prag",
  not_delivered: "Nelivrat peste prag",
};

export const LATE_NOTIFICATION_TITLE = "Colet întârziat";

export function lateDedupKey(row: { shipmentId: string; kind: LateShipmentKind }): string {
  return `shipment_late:${row.shipmentId}:${row.kind}`;
}

/**
 * Notificarea din clopoțel: titlu și context FĂRĂ date personale («Comanda WEB-000123 · Nelivrat peste prag»), legătură spre
 * comandă, vizibilă cu `reports.read`, o singură dată pe expediere și fel (`dedupKey`).
 */
export function lateNotificationOf(row: {
  shipmentId: string;
  orderId: string;
  orderNumber: string;
  kind: LateShipmentKind;
}): NewNotification {
  return {
    kind: "shipment_late",
    title: LATE_NOTIFICATION_TITLE,
    context: orderContext(row.orderNumber, LATE_KIND_LABELS[row.kind]),
    href: `/admin/comenzi/${row.orderId}`,
    permission: "reports.read",
    dedupKey: lateDedupKey(row),
  };
}

export interface LateShipmentRow {
  shipmentId: string;
  orderId: string;
  orderNumber: string;
  carrier: string;
  awb: string;
  kind: LateShipmentKind;
  /** Zile lucrătoare complete scurse de la ziua de start. */
  workdaysElapsed: number;
  startedAt: Date;
  /** Legătura spre comandă, în administrare. */
  href: string;
}

/** Expedierile întârziate la momentul `now`, cele mai întârziate primele. Doar citire; fără date personale. */
async function findLateShipments(
  db: Db,
  settings: LateSettings,
  now: Date,
): Promise<LateShipmentRow[]> {
  assertThreshold(settings.lateAfterWorkdays);
  const shipments = await db.shipment.findMany({
    where: {
      kind: "outbound",
      cancelledAt: null,
      status: { in: ["created", "picked_up", "in_transit"] },
    },
    select: {
      id: true,
      orderId: true,
      carrier: true,
      awb: true,
      provider: true,
      status: true,
      kind: true,
      createdAt: true,
      cancelledAt: true,
      order: { select: { number: true } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: LATE_SHIPMENTS_SCAN_LIMIT,
  });
  const delivering = shipments.filter((s) => s.status !== "created").map((s) => s.id);
  const events =
    delivering.length === 0
      ? []
      : await db.shipmentEvent.findMany({
          where: { shipmentId: { in: delivering } },
          select: { shipmentId: true, code: true, label: true, occurredAt: true },
          orderBy: { occurredAt: "asc" },
        });
  const byShipment = new Map<string, TrackingEventLike[]>();
  for (const event of events) {
    const list = byShipment.get(event.shipmentId) ?? [];
    list.push({ code: event.code, label: event.label, occurredAt: event.occurredAt });
    byShipment.set(event.shipmentId, list);
  }
  const nonWorking = settings.nonWorkingDates ?? [];
  const rows: LateShipmentRow[] = [];
  for (const shipment of shipments) {
    const start = lateStartOf(shipment, byShipment.get(shipment.id) ?? []);
    if (!start) continue;
    if (
      !isPastLateThreshold(
        start.startedAt,
        now,
        settings.lateAfterWorkdays,
        settings.timeZone,
        nonWorking,
      )
    ) {
      continue;
    }
    rows.push({
      shipmentId: shipment.id,
      orderId: shipment.orderId,
      orderNumber: shipment.order.number,
      carrier: shipment.carrier,
      awb: shipment.awb,
      kind: start.kind,
      workdaysElapsed: completedWorkdaysSince(start.startedAt, now, settings.timeZone, nonWorking),
      startedAt: start.startedAt,
      href: `/admin/comenzi/${shipment.orderId}`,
    });
  }
  return rows.sort(
    (a, b) =>
      b.workdaysElapsed - a.workdaysElapsed ||
      a.startedAt.getTime() - b.startedAt.getTime() ||
      a.shipmentId.localeCompare(b.shipmentId),
  );
}

export interface LateShipmentFilter {
  kind?: LateShipmentKind;
  carrier?: string;
}

/** Lista coletelor întârziate pentru ecran, raport, export, Panou și email. Cere `reports.read`, verificat AICI. */
export async function listLateShipments(
  db: Db,
  subject: PermissionSubject | null,
  settings: LateSettings,
  now: Date,
  filter: LateShipmentFilter = {},
): Promise<LateShipmentRow[]> {
  assertCan(subject, "reports.read");
  const rows = await findLateShipments(db, settings, now);
  return rows.filter(
    (row) =>
      (filter.kind === undefined || row.kind === filter.kind) &&
      (filter.carrier === undefined || row.carrier === filter.carrier),
  );
}

export interface LateNotificationResult {
  late: number;
  created: number;
}

/**
 * Jobul zilnic: scrie notificarea internă pentru fiecare expediere întârziată care nu are încă una (o singură dată pe expediere
 * și fel; `INSERT … ON CONFLICT DO NOTHING` pe `dedupKey`, deci nici retry-ul, nici două workere, nici două rulări în aceeași zi nu o
 * dublează). O expediere rezolvată (livrată, anulată) nu mai produce notificări noi; cele vechi nu se șterg. Nimic altceva nu se
 * scrie: nicio stare, niciun email către client, niciun apel către curier.
 */
export async function notifyLateShipments(
  db: Db,
  settings: LateSettings,
  now: Date,
): Promise<LateNotificationResult> {
  const rows = await findLateShipments(db, settings, now);
  let created = 0;
  for (const row of rows) {
    if (await notifyAdmins(db, lateNotificationOf(row))) created++;
  }
  return { late: rows.length, created };
}

/** Ziua locală `AAAA-LL-ZZ` a unui moment, în fusul magazinului. */
function localDay(at: Date, timeZone: string): string {
  const l = localDateTime(at, timeZone);
  return `${String(l.year).padStart(4, "0")}-${String(l.month).padStart(2, "0")}-${String(l.day).padStart(2, "0")}`;
}

/**
 * Coletele întârziate ca tabel de raport (aceeași formă ca celelalte rapoarte: ecran, export și email). Doar numărul comenzii, curierul,
 * AWB-ul, felul, zilele scurse și ziua de start: nicio dată personală.
 */
export function lateShipmentsTable(
  rows: readonly LateShipmentRow[],
  timeZone: string,
): ReportTable {
  return {
    columns: [
      col("orderNumber", "text"),
      col("carrier", "text"),
      col("awb", "text"),
      col("kind", "text"),
      col("elapsed", "int"),
      col("startedAt", "text"),
    ],
    rows: rows.map((row) => ({
      orderNumber: row.orderNumber,
      carrier: row.carrier,
      awb: row.awb,
      kind: row.kind,
      elapsed: row.workdaysElapsed,
      startedAt: localDay(row.startedAt, timeZone),
    })),
    totals: null,
    total: rows.length,
    page: 1,
    pageSize: rows.length,
  };
}
