import { randomUUID } from "node:crypto";
import { Prisma, type Discount } from "@ecom/db";
import { DomainError, ValidationError } from "@ecom/shared";
import { z } from "zod";
import type { AuditService } from "../audit/audit-service";
import { SHIPPING_CLASSES } from "../catalog/constants";
import {
  readContentProducts,
  searchContentProducts,
  type ContentProductOption,
} from "../cms/content-products";
import { formatStoreDateTime, parseStoreDateTime } from "../cms/store-datetime";
import { inTx, type Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { generateDiscountCode, normalizeDiscountCode, parseDiscountPrefix } from "./discount-codes";
import type { DiscountType } from "./discount-rules";

/**
 * Administrarea cupoanelor (Faza 17a). Citirea cere `discounts.read`, orice scriere `discounts.write`, verificate AICI. Datele se
 * scriu în ora magazinului și se păstrează în UTC. Starea unui cupon și cifrele lui se calculează din date, nu se stochează.
 * ⚠️ Jurnalul primește id-ul, numele, tipul și numărul de coduri, NICIODATĂ codul.
 */
export interface DiscountAdminDeps {
  db: Db;
  audit: AuditService;
  /** Fusul orar al magazinului (`regional.timezone`). */
  getTimeZone: () => Promise<string>;
  /** `discounts.maxBatchSize`. */
  getMaxBatchSize: () => Promise<number>;
  now?: () => Date;
}

export class DiscountAdminError extends DomainError {
  constructor(code: "DISCOUNT_NOT_FOUND" | "DISCOUNT_USED", message: string) {
    super(code, message);
  }
}

export const DISCOUNT_STATUSES = [
  "active",
  "scheduled",
  "exhausted",
  "expired",
  "stopped",
] as const;
export type DiscountStatus = (typeof DISCOUNT_STATUSES)[number];

export const DISCOUNT_NAME_MAX = 120;
export const DISCOUNT_IDS_MAX = 500;
const MONEY_MAX = 1_000_000_000;
export const DISCOUNT_PAGE_SIZE = 50;

export interface DiscountInput {
  name: string;
  /** Gol = se generează. */
  code: string;
  type: DiscountType;
  percentBps: number | null;
  amountMinor: number | null;
  maxDiscountMinor: number | null;
  minSubtotalMinor: number | null;
  excludedProductIds: string[];
  excludedCategoryIds: string[];
  customerGroupIds: string[];
  notForDiscountedGroups: boolean;
  firstOrderOnly: boolean;
  usageLimit: number | null;
  usageLimitPerCustomer: number | null;
  /** «zz.ll.aaaa oo:mm» în ora magazinului; gol = fără limită. */
  startsAt: string;
  endsAt: string;
  freeShippingClasses: string[];
  maxShippingMinor: number | null;
  isActive: boolean;
}

export type GenerateDiscountsInput = DiscountInput & { prefix: string; count: number };

export interface DiscountListItem {
  id: string;
  name: string;
  code: string;
  type: DiscountType;
  percentBps: number | null;
  amountMinor: number | null;
  startsAt: string;
  endsAt: string;
  usageLimit: number | null;
  activeUsages: number;
  status: DiscountStatus;
  batchId: string | null;
}

export type DiscountEditorData = DiscountInput & {
  id: string;
  status: DiscountStatus;
  /** Cuponul are cel puțin o folosire (și eliberată): nu se mai poate șterge. */
  used: boolean;
  batchId: string | null;
};

export interface DiscountFormOptions {
  categories: { id: string; name: string; depth: number }[];
  groups: { id: string; name: string }[];
}

export interface DiscountStatistics {
  activeUsages: number;
  releasedUsages: number;
  /** Reducerile date (produse și transport), pe folosirile active. */
  discountMinor: number;
  /** Totalul comenzilor cu cod, pe folosirile active. */
  salesMinor: number;
  orders: number;
}

const optionalInt = (max: number) => z.number().int().min(0).max(max).nullable();
const ids = z.array(z.string().min(1).max(64)).max(DISCOUNT_IDS_MAX);

const fields = z.object({
  name: z.string().trim().max(DISCOUNT_NAME_MAX),
  code: z.string().max(100),
  type: z.enum(["percent", "fixed", "free_shipping"]),
  percentBps: optionalInt(10_000),
  amountMinor: optionalInt(MONEY_MAX),
  maxDiscountMinor: optionalInt(MONEY_MAX),
  minSubtotalMinor: optionalInt(MONEY_MAX),
  excludedProductIds: ids,
  excludedCategoryIds: ids,
  customerGroupIds: ids,
  notForDiscountedGroups: z.boolean(),
  firstOrderOnly: z.boolean(),
  usageLimit: optionalInt(1_000_000),
  usageLimitPerCustomer: optionalInt(1_000_000),
  startsAt: z.string().max(40),
  endsAt: z.string().max(40),
  freeShippingClasses: z.array(z.enum(SHIPPING_CLASSES)).max(SHIPPING_CLASSES.length),
  maxShippingMinor: optionalInt(MONEY_MAX),
  isActive: z.boolean(),
});
const discountSchema = z.strictObject(fields.shape);
const generateSchema = z.strictObject({
  ...fields.shape,
  prefix: z.string().max(40),
  count: z.number().int(),
});

const listSchema = z.strictObject({
  q: z.string().trim().max(120).optional(),
  status: z.enum(DISCOUNT_STATUSES).optional(),
  page: z.number().int().min(1).max(100_000).optional(),
});

interface Issue {
  path: string;
  message: string;
}

const invalid = (issues: Issue[]) =>
  new ValidationError("Datele cuponului nu sunt valide", { issues });

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw invalid(
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: "Valoare invalidă.",
      })),
    );
  }
  return parsed.data;
}

const notFound = () => new DiscountAdminError("DISCOUNT_NOT_FOUND", "Cuponul nu există.");
const DUPLICATE_CODE = "Există deja un cupon cu acest cod.";

const isDuplicateCode = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

type DiscountData = Omit<
  Prisma.DiscountUncheckedCreateInput,
  "id" | "code" | "createdById" | "batchId"
>;

/** Regulile unui cupon, fără ce îl identifică (id, cod, lot, momente): ce se copiază la «Duplică». */
const rulesOf = (row: Discount) => ({
  type: row.type,
  percentBps: row.percentBps,
  amountMinor: row.amountMinor,
  maxDiscountMinor: row.maxDiscountMinor,
  minSubtotalMinor: row.minSubtotalMinor,
  excludedProductIds: row.excludedProductIds,
  excludedCategoryIds: row.excludedCategoryIds,
  customerGroupIds: row.customerGroupIds,
  notForDiscountedGroups: row.notForDiscountedGroups,
  firstOrderOnly: row.firstOrderOnly,
  usageLimit: row.usageLimit,
  usageLimitPerCustomer: row.usageLimitPerCustomer,
  startsAt: row.startsAt,
  endsAt: row.endsAt,
  freeShippingClasses: row.freeShippingClasses,
  maxShippingMinor: row.maxShippingMinor,
});

export class DiscountAdminService {
  constructor(private readonly deps: DiscountAdminDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  // ---------------------------------------------------------------- citire

  async list(
    subject: PermissionSubject | null,
    input: unknown,
  ): Promise<{ items: DiscountListItem[]; total: number; page: number; pages: number }> {
    assertCan(subject, "discounts.read");
    const { q, status, page = 1 } = parse(listSchema, input);
    const now = this.now();
    const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    // starea e calculată din date: aceeași ordine de întâietate ca în `statusOf`
    const rows = await this.deps.db.$queryRaw<
      (Discount & { activeUsages: number; status: DiscountStatus; total: number })[]
    >`
      SELECT *, (count(*) OVER ())::int AS total FROM (
        SELECT d.*, u.used AS "activeUsages",
          CASE
            WHEN NOT d."isActive" THEN 'stopped'
            WHEN d."endsAt" IS NOT NULL AND d."endsAt" <= ${now}::timestamptz AT TIME ZONE 'utc' THEN 'expired'
            WHEN d."usageLimit" IS NOT NULL AND u.used >= d."usageLimit" THEN 'exhausted'
            WHEN d."startsAt" IS NOT NULL AND d."startsAt" > ${now}::timestamptz AT TIME ZONE 'utc' THEN 'scheduled'
            ELSE 'active'
          END AS status
        FROM discount d
        CROSS JOIN LATERAL (
          SELECT count(*)::int AS used FROM discount_usage x WHERE x."discountId" = d.id AND x.status = 'active'
        ) u
        WHERE ${pattern}::text IS NULL OR d.name ILIKE ${pattern} OR d.code ILIKE ${pattern}
      ) listed
      WHERE ${status ?? null}::text IS NULL OR listed.status = ${status ?? null}
      ORDER BY "createdAt" DESC, id
      LIMIT ${DISCOUNT_PAGE_SIZE} OFFSET ${(page - 1) * DISCOUNT_PAGE_SIZE}`;
    const total = rows[0]?.total ?? 0;
    const zone = await this.deps.getTimeZone();
    const text = (date: Date | null) => (date ? formatStoreDateTime(date, zone) : "");
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        type: row.type as DiscountType,
        percentBps: row.percentBps,
        amountMinor: row.amountMinor,
        startsAt: text(row.startsAt),
        endsAt: text(row.endsAt),
        usageLimit: row.usageLimit,
        activeUsages: row.activeUsages,
        status: row.status,
        batchId: row.batchId,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / DISCOUNT_PAGE_SIZE)),
    };
  }

  async get(subject: PermissionSubject | null, id: string): Promise<DiscountEditorData> {
    assertCan(subject, "discounts.read");
    const row = await this.deps.db.discount.findUnique({ where: { id } });
    if (!row) throw notFound();
    const [active, any, zone] = await Promise.all([
      this.deps.db.discountUsage.count({ where: { discountId: id, status: "active" } }),
      this.deps.db.discountUsage.count({ where: { discountId: id } }),
      this.deps.getTimeZone(),
    ]);
    const text = (date: Date | null) => (date ? formatStoreDateTime(date, zone) : "");
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      type: row.type as DiscountType,
      percentBps: row.percentBps,
      amountMinor: row.amountMinor,
      maxDiscountMinor: row.maxDiscountMinor,
      minSubtotalMinor: row.minSubtotalMinor,
      excludedProductIds: row.excludedProductIds,
      excludedCategoryIds: row.excludedCategoryIds,
      customerGroupIds: row.customerGroupIds,
      notForDiscountedGroups: row.notForDiscountedGroups,
      firstOrderOnly: row.firstOrderOnly,
      usageLimit: row.usageLimit,
      usageLimitPerCustomer: row.usageLimitPerCustomer,
      startsAt: text(row.startsAt),
      endsAt: text(row.endsAt),
      freeShippingClasses: row.freeShippingClasses,
      maxShippingMinor: row.maxShippingMinor,
      isActive: row.isActive,
      status: this.statusOf(row, active),
      used: any > 0,
      batchId: row.batchId,
    };
  }

  /** Cifrele unui cupon sau, fără `discountId`, ale tuturor. */
  async statistics(
    subject: PermissionSubject | null,
    discountId?: string,
  ): Promise<DiscountStatistics> {
    assertCan(subject, "discounts.read");
    const id = discountId ?? null;
    const rows = await this.deps.db.$queryRaw<DiscountStatistics[]>`
      SELECT
        count(*) FILTER (WHERE u.status = 'active')::int AS "activeUsages",
        count(*) FILTER (WHERE u.status = 'released')::int AS "releasedUsages",
        COALESCE(sum(u."discountMinor" + u."shippingDiscountMinor") FILTER (WHERE u.status = 'active'), 0)::float8
          AS "discountMinor",
        COALESCE(sum(o."totalMinor") FILTER (WHERE u.status = 'active'), 0)::float8 AS "salesMinor",
        count(DISTINCT u."orderId") FILTER (WHERE u.status = 'active')::int AS "orders"
      FROM discount_usage u JOIN customer_order o ON o.id = u."orderId"
      WHERE ${id}::text IS NULL OR u."discountId" = ${id}`;
    return rows[0]!;
  }

  /** Categoriile (în ordinea arborelui) și grupurile de clienți din care se aleg condițiile. */
  async formOptions(subject: PermissionSubject | null): Promise<DiscountFormOptions> {
    assertCan(subject, "discounts.read");
    const [categories, groups] = await Promise.all([
      this.deps.db.category.findMany({
        orderBy: { path: "asc" },
        select: { id: true, name: true, depth: true },
      }),
      this.deps.db.customerGroup.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
    ]);
    return { categories, groups };
  }

  /** Căutarea din selectorul de produse excluse: doar identificator, titlu și SKU, fără prețuri. */
  async searchProducts(
    subject: PermissionSubject | null,
    query: string,
  ): Promise<ContentProductOption[]> {
    assertCan(subject, "discounts.read");
    return searchContentProducts(this.deps.db, query);
  }

  async describeProducts(
    subject: PermissionSubject | null,
    productIds: readonly string[],
  ): Promise<ContentProductOption[]> {
    assertCan(subject, "discounts.read");
    return readContentProducts(this.deps.db, productIds.slice(0, DISCOUNT_IDS_MAX));
  }

  // ---------------------------------------------------------------- scriere

  async create(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "discounts.write");
    const parsed = parse(discountSchema, input);
    const data = await this.toData(parsed);
    const code = this.codeOf(parsed.code);
    const row = await this.deps.db.discount
      .create({ data: { ...data, code, createdById: subject.userId }, select: { id: true } })
      .catch((error: unknown) => {
        if (isDuplicateCode(error)) throw invalid([{ path: "code", message: DUPLICATE_CODE }]);
        throw error;
      });
    await this.record(subject, "discount.create", row.id, data);
    return row;
  }

  async update(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "discounts.write");
    const parsed = parse(discountSchema, input);
    const data = await this.toData(parsed);
    const current = await this.deps.db.discount.findUnique({
      where: { id },
      select: { code: true },
    });
    if (!current) throw notFound();
    const code = parsed.code.trim() === "" ? current.code : this.codeOf(parsed.code);
    await this.deps.db.discount
      .update({ where: { id }, data: { ...data, code } })
      .catch((error: unknown) => {
        if (isDuplicateCode(error)) throw invalid([{ path: "code", message: DUPLICATE_CODE }]);
        throw error;
      });
    await this.record(subject, "discount.update", id, data);
  }

  async setActive(subject: PermissionSubject | null, id: string, isActive: boolean): Promise<void> {
    assertCan(subject, "discounts.write");
    const row = await this.deps.db.discount.findUnique({ where: { id } });
    if (!row) throw notFound();
    if (row.isActive === isActive) return;
    await this.deps.db.discount.update({ where: { id }, data: { isActive } });
    await this.record(subject, isActive ? "discount.activate" : "discount.deactivate", id, row);
  }

  /** O copie oprită, cu cod nou, ca să poată fi ajustată înainte de pornire. */
  async duplicate(subject: PermissionSubject | null, id: string): Promise<{ id: string }> {
    assertCan(subject, "discounts.write");
    const row = await this.deps.db.discount.findUnique({ where: { id } });
    if (!row) throw notFound();
    const copy = await this.deps.db.discount.create({
      data: {
        ...rulesOf(row),
        name: `${row.name} (copie)`.slice(0, DISCOUNT_NAME_MAX),
        code: generateDiscountCode(""),
        isActive: false,
        createdById: subject.userId,
      },
      select: { id: true, name: true, type: true },
    });
    await this.record(subject, "discount.create", copy.id, copy);
    return { id: copy.id };
  }

  /** Doar un cupon nefolosit; altfel se dezactivează. */
  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "discounts.write");
    const row = await inTx(this.deps.db, async (tx) => {
      // blocarea oprește o plasare simultană să-l folosească între verificare și ștergere
      await tx.$queryRaw`SELECT id FROM discount WHERE id = ${id} FOR UPDATE`;
      const found = await tx.discount.findUnique({ where: { id } });
      if (!found) throw notFound();
      if ((await tx.discountUsage.count({ where: { discountId: id } })) > 0) {
        throw new DiscountAdminError(
          "DISCOUNT_USED",
          "Cuponul a fost folosit: se poate doar dezactiva.",
        );
      }
      await tx.discount.delete({ where: { id } });
      return found;
    });
    await this.record(subject, "discount.delete", id, row);
  }

  /** Un lot de coduri cu aceleași reguli, într-o singură tranzacție; unicitatea o păzește baza. */
  async generate(
    subject: PermissionSubject | null,
    input: unknown,
  ): Promise<{ batchId: string; count: number }> {
    assertCan(subject, "discounts.write");
    const { prefix: rawPrefix, count, ...rules } = parse(generateSchema, input);
    const max = await this.deps.getMaxBatchSize();
    const prefix = parseDiscountPrefix(rawPrefix);
    const issues: Issue[] = [];
    if (prefix === null) {
      issues.push({ path: "prefix", message: "Cel mult 20 de litere și cifre, fără spații." });
    }
    if (count < 1 || count > max) {
      issues.push({ path: "count", message: `Un număr între 1 și ${max}.` });
    }
    if (issues.length > 0 || prefix === null) throw invalid(issues);
    const data = await this.toData({ ...rules, usageLimit: rules.usageLimit ?? 1 });
    const batchId = randomUUID();
    await inTx(this.deps.db, async (tx) => {
      let made = 0;
      // o coliziune (practic imposibilă) se sare, iar tura următoare completează lotul
      for (let round = 0; made < count && round < 5; round += 1) {
        const created = await tx.discount.createMany({
          data: Array.from({ length: count - made }, () => ({
            ...data,
            code: generateDiscountCode(prefix),
            batchId,
            createdById: subject.userId,
          })),
          skipDuplicates: true,
        });
        made += created.count;
      }
      if (made < count) throw new Error("Nu s-au putut genera coduri unice");
    });
    await this.record(subject, "discount.generate", batchId, data, count);
    return { batchId, count };
  }

  /** Rândurile listei de coduri a unui lot (antetul primul); fișierul îl scrie funcția comună de CSV. */
  async exportBatch(
    subject: PermissionSubject | null,
    batchId: string,
  ): Promise<{ rows: string[][] }> {
    assertCan(subject, "discounts.write");
    const found = await this.deps.db.discount.findMany({
      where: { batchId },
      orderBy: { code: "asc" },
    });
    const first = found[0];
    if (!first) throw notFound();
    const zone = await this.deps.getTimeZone();
    const text = (date: Date | null) => (date ? formatStoreDateTime(date, zone) : "");
    await this.record(subject, "discount.export", batchId, first, found.length);
    return {
      rows: [
        ["Cod", "Nume", "Folosiri permise", "Valabil de la", "Valabil până la"],
        ...found.map((row) => [
          row.code,
          row.name,
          row.usageLimit === null ? "nelimitat" : String(row.usageLimit),
          text(row.startsAt),
          text(row.endsAt),
        ]),
      ],
    };
  }

  // ---------------------------------------------------------------- interne

  private statusOf(row: Discount, activeUsages: number): DiscountStatus {
    const now = this.now().getTime();
    if (!row.isActive) return "stopped";
    if (row.endsAt && row.endsAt.getTime() <= now) return "expired";
    if (row.usageLimit !== null && activeUsages >= row.usageLimit) return "exhausted";
    if (row.startsAt && row.startsAt.getTime() > now) return "scheduled";
    return "active";
  }

  private codeOf(raw: string): string {
    if (raw.trim() === "") return generateDiscountCode("");
    const code = normalizeDiscountCode(raw);
    if (!code) {
      throw invalid([
        { path: "code", message: "Între 3 și 40 de litere, cifre și liniuțe, fără diacritice." },
      ]);
    }
    return code;
  }

  /** Regulile care leagă câmpurile între ele; ce nu privește tipul ales se golește. */
  private async toData(
    input: Omit<DiscountInput, "code"> & { code?: string },
  ): Promise<DiscountData> {
    const issues: Issue[] = [];
    const problem = (path: string, message: string) => issues.push({ path, message });
    const percent = input.type === "percent";
    const fixed = input.type === "fixed";
    const shipping = input.type === "free_shipping";
    if (input.name === "") problem("name", "Numele este obligatoriu.");
    if (percent && !input.percentBps) problem("percentBps", "Scrie un procent mai mare decât 0.");
    if (fixed && !input.amountMinor) problem("amountMinor", "Scrie o sumă mai mare decât 0.");
    const zone = await this.deps.getTimeZone();
    const moment = (path: "startsAt" | "endsAt"): Date | null => {
      if (input[path].trim() === "") return null;
      const parsed = parseStoreDateTime(input[path], zone);
      if (!parsed) problem(path, "Scrie data ca zz.ll.aaaa oo:mm, de exemplu 05.12.2026 08:00.");
      return parsed;
    };
    const startsAt = moment("startsAt");
    const endsAt = moment("endsAt");
    if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
      problem("endsAt", "Sfârșitul trebuie să fie după început.");
    }
    if (issues.length > 0) throw invalid(issues);
    const positive = (value: number | null) => (value ? value : null);
    return {
      name: input.name,
      type: input.type,
      percentBps: percent ? input.percentBps : null,
      amountMinor: fixed ? input.amountMinor : null,
      maxDiscountMinor: shipping ? null : positive(input.maxDiscountMinor),
      minSubtotalMinor: positive(input.minSubtotalMinor),
      excludedProductIds: [...new Set(input.excludedProductIds)],
      excludedCategoryIds: [...new Set(input.excludedCategoryIds)],
      customerGroupIds: [...new Set(input.customerGroupIds)],
      notForDiscountedGroups: input.notForDiscountedGroups,
      firstOrderOnly: input.firstOrderOnly,
      usageLimit: positive(input.usageLimit),
      usageLimitPerCustomer: positive(input.usageLimitPerCustomer),
      startsAt,
      endsAt,
      freeShippingClasses: shipping ? [...new Set(input.freeShippingClasses)] : [],
      maxShippingMinor: shipping ? positive(input.maxShippingMinor) : null,
      isActive: input.isActive,
    };
  }

  private record(
    subject: PermissionSubject,
    action: string,
    entityId: string,
    data: { name: string; type: string },
    codes = 1,
  ): Promise<void> {
    return this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "discount",
      entityId,
      after: { name: data.name, type: data.type, codes },
    });
  }
}
