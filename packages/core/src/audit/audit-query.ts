import type { Prisma, PrismaClient } from "@ecom/db";
import { REDACTED, redactSensitive } from "@ecom/shared";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { isValidCalendarDate } from "../inventory/workdays";
import { addCalendarDays, startOfLocalDay } from "../reports/period";
import type { AuditOutcome } from "./audit-service";
import { flattenValue } from "./diff";

/**
 * Ecranul jurnalului (Faza 20c): DOAR citire peste `audit_log`, cu `audit.read` verificat aici. Lista nu întoarce
 * «înainte/după»; detaliul le întoarce mascate încă o dată la citire, ca un secret scris cândva în clar (rând vechi,
 * o cale greșită) să nu ajungă pe ecran. Rândurile se citesc în ordinea indexului `createdAt`.
 */
export const AUDIT_JOURNAL_PAGE_SIZE = 50;
export const AUDIT_OUTCOMES: readonly AuditOutcome[] = ["success", "denied", "failed"];
/** Peste atât, filtrele se strâng; paginarea cu decalaj mare ar citi degeaba. */
const MAX_PAGE = 1000;

export interface AuditSearch {
  /** Zile calendaristice ale magazinului (AAAA-LL-ZZ), ambele incluse. */
  from?: string;
  to?: string;
  /** O parte din adresa autorului. */
  actor?: string;
  /** Începutul codului acțiunii (`product.`). */
  action?: string;
  entity?: string;
  entityId?: string;
  outcome?: string;
  page?: number;
}

export interface AuditListRow {
  id: string;
  createdAt: Date;
  actorLabel: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  outcome: string;
}

export interface AuditPage {
  rows: AuditListRow[];
  page: number;
  hasNext: boolean;
  /** Data scrisă greșit sau intervalul inversat: nu se caută nimic. */
  invalidPeriod: boolean;
}

export interface AuditField {
  field: string;
  before: string | null;
  after: string | null;
  changed: boolean;
}

export interface AuditDetail extends AuditListRow {
  requestId: string | null;
  fields: AuditField[];
}

const LIST_FIELDS = {
  id: true,
  createdAt: true,
  actorLabel: true,
  action: true,
  entity: true,
  entityId: true,
  outcome: true,
} as const;

const EXACT_SECRET_KEYS = new Set(["otp", "totp", "totpuri", "otpauth", "pin"]);
const SECRET_KEY_PARTS = [
  "backupcode",
  "privatekey",
  "accesskey",
  "vouchercode",
  "couponcode",
  "totpsecret",
];
/** La aceste entități, câmpul `code` este chiar codul de reducere sau de voucher. */
const CODE_ENTITIES = new Set(["voucher", "giftVoucher", "gift_voucher", "discount", "coupon"]);
const SECRET_VALUES = [
  /^otpauth:/i,
  /[?&](token|key|secret|sig|signature|password)=/i,
  /^bearer\s/i,
  /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/,
];

function mask(value: unknown, maskCode: boolean): unknown {
  if (typeof value === "string") {
    return SECRET_VALUES.some((pattern) => pattern.test(value)) ? REDACTED : value;
  }
  if (Array.isArray(value)) return value.map((item) => mask(item, maskCode));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => {
      const lower = key.toLowerCase();
      const secret =
        EXACT_SECRET_KEYS.has(lower) ||
        SECRET_KEY_PARTS.some((part) => lower.includes(part)) ||
        (maskCode && lower === "code");
      return [key, secret ? REDACTED : mask(inner, maskCode)];
    }),
  );
}

const show = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : JSON.stringify(value);
};

function fieldsOf(entity: string, before: unknown, after: unknown): AuditField[] {
  const flat = (value: unknown) =>
    value === null || value === undefined
      ? {}
      : flattenValue(mask(redactSensitive(value), CODE_ENTITIES.has(entity)));
  const a = flat(before);
  const b = flat(after);
  // alfabetic: `jsonb` nu păstrează ordinea în care au fost scrise cheile
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().map((field) => {
    const old = show(a[field]);
    const next = show(b[field]);
    return { field, before: old, after: next, changed: old !== next };
  });
}

/** Condițiile de timp în zilele magazinului; `null` = interval greșit. */
function period(search: AuditSearch, timeZone: string): Prisma.DateTimeFilter | null {
  const { from, to } = search;
  if ((from && !isValidCalendarDate(from)) || (to && !isValidCalendarDate(to))) return null;
  if (from && to && from > to) return null;
  return {
    ...(from ? { gte: startOfLocalDay(from, timeZone) } : {}),
    ...(to ? { lt: startOfLocalDay(addCalendarDays(to, 1), timeZone) } : {}),
  };
}

const clean = (value: string | undefined): string | undefined => value?.trim() || undefined;

export class AuditQueryService {
  constructor(private readonly db: Pick<PrismaClient, "auditLog">) {}

  async search(
    subject: PermissionSubject | null,
    search: AuditSearch,
    timeZone: string,
  ): Promise<AuditPage> {
    assertCan(subject, "audit.read");
    const requested = Math.trunc(search.page ?? 1);
    const page = requested >= 1 ? Math.min(requested, MAX_PAGE) : 1;
    const createdAt = period(
      { ...search, from: clean(search.from), to: clean(search.to) },
      timeZone,
    );
    if (!createdAt) return { rows: [], page: 1, hasNext: false, invalidPeriod: true };

    const actor = clean(search.actor);
    const action = clean(search.action);
    const rows = await this.db.auditLog.findMany({
      where: {
        createdAt,
        actorLabel: actor ? { contains: actor, mode: "insensitive" } : undefined,
        action: action ? { startsWith: action } : undefined,
        entity: clean(search.entity),
        entityId: clean(search.entityId),
        outcome: AUDIT_OUTCOMES.find((value) => value === search.outcome),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * AUDIT_JOURNAL_PAGE_SIZE,
      take: AUDIT_JOURNAL_PAGE_SIZE + 1,
      select: LIST_FIELDS,
    });
    return {
      rows: rows.slice(0, AUDIT_JOURNAL_PAGE_SIZE),
      page,
      hasNext: rows.length > AUDIT_JOURNAL_PAGE_SIZE && page < MAX_PAGE,
      invalidPeriod: false,
    };
  }

  async detail(subject: PermissionSubject | null, id: string): Promise<AuditDetail | null> {
    assertCan(subject, "audit.read");
    const row = await this.db.auditLog.findUnique({
      where: { id },
      select: { ...LIST_FIELDS, requestId: true, before: true, after: true },
    });
    if (!row) return null;
    const { before, after, ...rest } = row;
    return { ...rest, fields: fieldsOf(row.entity, before, after) };
  }
}
