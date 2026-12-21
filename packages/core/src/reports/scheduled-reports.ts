import type { Prisma, PrismaClient } from "@ecom/db";
import { localDateTime } from "@ecom/shared";
import { enqueueDispatches } from "../email/dispatch";
import { can, hasAdminAccess, type PermissionSubject } from "../rbac/can";
import type { PermissionKey } from "../rbac/catalog";
import { PermissionService } from "../rbac/permission-service";
import { getSettingSchema } from "../settings/registry";
import { listLateShipments, type LateSettings } from "../shipping/late-shipments";
import { addCalendarDays, resolveReportPeriod, type ReportPeriod } from "./period";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Rapoartele programate pe email (Faza 20a): doar două, «Vânzări» (săptămânal sau lunar) și «Colete întârziate» (zilnic, doar dacă
 * există cel puțin unul). Configurația stă în `Setting` (`reports.*`). Destinatari: DOAR conturi de personal existente, alese din
 * listă, cu email verificat, cont neanonimizat, acces în admin și permisiunea raportului (`reports.financial` pentru vânzări,
 * `reports.read` pentru colete), verificată din nou LA TRIMITERE. Emailul are un rezumat scurt și un link către raport în
 * administrare: fără atașament, fără date personale. Idempotent pe (raport, destinatar, perioadă): cheia evenimentului conține
 * raportul și perioada LOCALĂ, iar unicitatea (eveniment, șablon, destinatar) din `email_dispatch` o garantează; o rulare care vine
 * după o pauză a workerului calculează aceeași «ultimă perioadă încheiată», deci ce n-a plecat pleacă, iar ce a plecat nu se repetă.
 */

export const SALES_REPORT_TEMPLATE = "internal.report_sales";
export const LATE_REPORT_TEMPLATE = "internal.report_late";
export const SALES_REPORT_PERMISSION: PermissionKey = "reports.financial";
export const LATE_REPORT_PERMISSION: PermissionKey = "reports.read";

export type ReportFrequency = "weekly" | "monthly";

export interface ScheduledReportsConfig {
  salesEnabled: boolean;
  salesFrequency: ReportFrequency;
  /** Id-urile conturilor de personal alese. */
  salesRecipients: readonly string[];
  lateEnabled: boolean;
  lateRecipients: readonly string[];
}

/** Ultima perioadă ÎNCHEIATĂ în ziua locală a magazinului: săptămâna luni–duminică sau luna calendaristică. */
export function lastCompletePeriod(
  frequency: ReportFrequency,
  now: Date,
  timeZone: string,
): ReportPeriod {
  if (frequency === "monthly") return resolveReportPeriod({ preset: "lastMonth" }, timeZone, now);
  const today = resolveReportPeriod({ preset: "today" }, timeZone, now).firstDay;
  const weekday = localDateTime(now, timeZone).weekday; // 1 = luni … 7 = duminică
  const lastSunday = addCalendarDays(today, -weekday);
  return resolveReportPeriod(
    { from: addCalendarDays(lastSunday, -6), to: lastSunday },
    timeZone,
    now,
  );
}

const range = (period: ReportPeriod): string => `${period.firstDay}_${period.lastDay}`;

export const salesEventKey = (frequency: ReportFrequency, period: ReportPeriod): string =>
  `report-sales:${frequency}:${range(period)}`;

export const lateEventKey = (now: Date, timeZone: string): string =>
  `report-late:${resolveReportPeriod({ preset: "today" }, timeZone, now).firstDay}`;

/** Cine primește un raport: conturile alese care sunt acum eligibile (cu permisiunea raportului). */
async function eligibleRecipients(
  db: Db,
  userIds: readonly string[],
  permission: PermissionKey,
): Promise<Array<{ userId: string; email: string; subject: PermissionSubject }>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return [];
  const users = await db.user.findMany({
    where: { id: { in: unique }, emailVerified: true, anonymizedAt: null },
    orderBy: [{ email: "asc" }, { id: "asc" }],
    select: { id: true, email: true },
  });
  const permissions = new PermissionService(db as never);
  const result: Array<{ userId: string; email: string; subject: PermissionSubject }> = [];
  for (const user of users) {
    const subject = await permissions.loadSubject(user.id);
    if (hasAdminAccess(subject) && can(subject, permission)) {
      result.push({ userId: user.id, email: user.email.trim().toLowerCase(), subject });
    }
  }
  return result;
}

export interface ScheduledContext {
  now: Date;
  timeZone: string;
  late: LateSettings;
}

export interface EnqueueResult {
  sales: number;
  late: number;
}

/**
 * Pune în coadă rapoartele programate datorate acum. Destinatarii se calculează acum și se REVERIFICĂ la trimitere
 * (`isScheduledReportRecipient`). La «Colete întârziate» nu se trimite nimic dacă nu există niciun colet întârziat. Scrie doar în
 * `email_dispatch` (outbox), niciodată în comenzi, plăți, stoc, facturi sau expedieri.
 */
export async function enqueueScheduledReports(
  db: Db,
  config: ScheduledReportsConfig,
  context: ScheduledContext,
): Promise<EnqueueResult> {
  let sales = 0;
  let late = 0;
  if (config.salesEnabled) {
    const period = lastCompletePeriod(config.salesFrequency, context.now, context.timeZone);
    const recipients = await eligibleRecipients(
      db,
      config.salesRecipients,
      SALES_REPORT_PERMISSION,
    );
    sales = await enqueueDispatches(
      db,
      recipients.map((r) => ({
        template: SALES_REPORT_TEMPLATE,
        eventKey: salesEventKey(config.salesFrequency, period),
        recipient: r.email,
        audience: "internal" as const,
        data: {
          userId: r.userId,
          frequency: config.salesFrequency,
          from: period.firstDay,
          to: period.lastDay,
        },
      })),
    );
  }
  if (config.lateEnabled) {
    const recipients = await eligibleRecipients(db, config.lateRecipients, LATE_REPORT_PERMISSION);
    const first = recipients[0];
    if (first) {
      const rows = await listLateShipments(db, first.subject, context.late, context.now);
      if (rows.length > 0) {
        late = await enqueueDispatches(
          db,
          recipients.map((r) => ({
            template: LATE_REPORT_TEMPLATE,
            eventKey: lateEventKey(context.now, context.timeZone),
            recipient: r.email,
            audience: "internal" as const,
            data: { userId: r.userId },
          })),
        );
      }
    }
  }
  return { sales, late };
}

/**
 * La trimitere: destinatarul mai e un cont de personal eligibil ȘI mai e ales în configurația curentă a raportului (rol retras,
 * cont anonimizat sau scos din listă între timp = nu primește nimic, fără eroare). Întoarce subiectul lui, ca emailul să se
 * calculeze cu permisiunile lui (serviciile verifică din nou).
 */
export async function scheduledReportRecipient(
  db: Db,
  dispatch: { template: string; recipient: string; data: unknown },
): Promise<PermissionSubject | null> {
  const isSales = dispatch.template === SALES_REPORT_TEMPLATE;
  const permission = isSales ? SALES_REPORT_PERMISSION : LATE_REPORT_PERMISSION;
  const data = (dispatch.data ?? {}) as Record<string, unknown>;
  const userId = typeof data["userId"] === "string" ? data["userId"] : "";
  if (!userId) return null;
  const prefix = isSales ? "reports.sales" : "reports.late";
  const [enabled, recipients] = await Promise.all([
    db.setting.findUnique({ where: { key: `${prefix}Enabled` }, select: { value: true } }),
    db.setting.findUnique({ where: { key: `${prefix}Recipients` }, select: { value: true } }),
  ]);
  const chosen = Array.isArray(recipients?.value) ? (recipients.value as unknown[]) : [];
  if (enabled?.value !== true || !chosen.includes(userId)) return null;
  const [match] = await eligibleRecipients(db, [userId], permission);
  if (!match || match.email !== dispatch.recipient.trim().toLowerCase()) return null;
  return match.subject;
}

/**
 * Setările de care depinde «colet întârziat» (fus, zile nelucrătoare, prag), citite direct din `Setting` cu valorile implicite ale
 * registrului: pentru worker, care nu are serviciul de setări cu cache.
 */
export async function readLateSettings(db: Db): Promise<LateSettings> {
  const keys = [
    "regional.timezone",
    "regional.nonWorkingDates",
    "shipping.lateAfterWorkdays",
  ] as const;
  const rows = await db.setting.findMany({
    where: { key: { in: [...keys] } },
    select: { key: true, value: true },
  });
  const raw = new Map(rows.map((row) => [row.key, row.value] as const));
  const read = <T>(key: (typeof keys)[number]): T =>
    getSettingSchema(key)!.parse(raw.get(key)) as T;
  return {
    timeZone: read<string>("regional.timezone"),
    nonWorkingDates: read<string[]>("regional.nonWorkingDates"),
    lateAfterWorkdays: read<number>("shipping.lateAfterWorkdays"),
  };
}

export interface ReportRecipientCandidate {
  userId: string;
  name: string;
  email: string;
}

/**
 * Conturile de personal care pot fi alese ca destinatari ai unui raport: email verificat, cont neanonimizat, acces în admin și
 * permisiunea raportului. Lista din ecranul de configurare; aceeași regulă ca la punerea în coadă și la trimitere.
 */
export async function reportRecipientCandidates(
  db: Db,
  permission: PermissionKey,
): Promise<ReportRecipientCandidate[]> {
  const users = await db.user.findMany({
    where: { emailVerified: true, anonymizedAt: null, roles: { some: {} } },
    orderBy: [{ name: "asc" }, { email: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const eligible = await eligibleRecipients(
    db,
    users.map((u) => u.id),
    permission,
  );
  const names = await db.user.findMany({
    where: { id: { in: eligible.map((e) => e.userId) } },
    select: { id: true, name: true },
  });
  const nameOf = new Map(names.map((n) => [n.id, n.name] as const));
  return eligible
    .map((e) => ({ userId: e.userId, name: nameOf.get(e.userId) ?? e.email, email: e.email }))
    .sort((a, b) => a.name.localeCompare(b.name, "ro") || a.email.localeCompare(b.email));
}
