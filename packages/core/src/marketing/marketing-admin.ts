import { DomainError, ValidationError } from "@ecom/shared";
import {
  NEWSLETTER_SOURCES,
  NEWSLETTER_STATUSES,
  type NewsletterSource,
  type NewsletterStatus,
} from "@ecom/shared/marketing-constants";
import type { Prisma } from "@ecom/db";
import type { AuditService } from "../audit/audit-service";
import { inTx, type Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { getSettingSchema, type SettingKey } from "../settings/registry";
import { abandonedCartSettingsFrom, readAbandonedCartSettings } from "./abandoned-cart-settings";
import { newsletterSettingsFrom, readNewsletterSettings } from "./newsletter-settings";
import { unsubscribeRow } from "./subscriber-state";

/**
 * Administrarea abonaților și a coșului abandonat (Faza 17c). Citirea cere `marketing.read`, orice scriere `marketing.manage`,
 * verificate AICI. ⚠️ Jurnalul primește doar id-ul abonatului, starea și numere: NICIODATĂ adresa de email sau codul unui cupon.
 * Exportul listei e el însuși o acțiune auditată (numărul de rânduri și scopul). Nu există adăugare manuală și nici import de
 * adrese (nu avem dovada acordului).
 */
export class MarketingError extends DomainError {
  constructor(code: "MARKETING_SUBSCRIBER_NOT_FOUND", message: string) {
    super(code, message);
  }
}

export interface MarketingAdminDeps {
  db: Db;
  audit: AuditService;
  now?: () => Date;
  /** Scrie o setare (cu jurnalul ei); validarea valorii o face serviciul, înainte de apel. */
  updateSetting: (key: SettingKey, value: unknown, subject: PermissionSubject) => Promise<void>;
}

export const SUBSCRIBER_PAGE_SIZE = 50;

export interface SubscriberFilters {
  status?: string | undefined;
  source?: string | undefined;
  q?: string | undefined;
  page?: number | undefined;
}

export interface SubscriberListItem {
  id: string;
  email: string;
  status: NewsletterStatus;
  source: NewsletterSource;
  hasAccount: boolean;
  consentAt: Date;
  confirmedAt: Date | null;
  unsubscribedAt: Date | null;
  createdAt: Date;
}

export interface SubscriberList {
  items: SubscriberListItem[];
  total: number;
  page: number;
  pageCount: number;
  counts: Record<NewsletterStatus, number>;
  filters: { status: NewsletterStatus | null; source: NewsletterSource | null; q: string };
}

export interface AbandonedCartOverview {
  sentByStep: Record<1 | 2 | 3, number>;
  skippedByReason: Record<string, number>;
  queued: number;
  /** Comenzi plasate de același client în 7 zile după un email trimis: doar NUMĂRUL, fără sume. */
  ordersAfterEmail: number;
}

export type MarketingSettingsInput = {
  newsletter?: Record<string, unknown>;
  abandonedCart?: Record<string, unknown>;
};
export type SaveMarketingSettingsResult =
  { ok: true } | { ok: false; errors: Record<string, string> };

const NEWSLETTER_FIELDS = [
  "confirmationDays",
  "confirmationResendHours",
  "welcomeEnabled",
  "welcomePercentBps",
  "welcomeValidityDays",
  "welcomeMinSubtotalMinor",
  "signupPerIpPerHour",
  "signupPerEmailPerDay",
  "signupUnknownIpPerHour",
] as const;
const ABANDONED_FIELDS = ["stepsMinutes", "maxCartAgeDays", "minDaysBetweenSeries"] as const;

const oneOf = <T extends string>(allowed: readonly T[], value: unknown): T | null =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null;

export class MarketingAdminService {
  constructor(private readonly deps: MarketingAdminDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  // ---------------------------------------------------------------- citire

  async listSubscribers(
    subject: PermissionSubject | null,
    filters: SubscriberFilters,
  ): Promise<SubscriberList> {
    assertCan(subject, "marketing.read");
    const status = oneOf(NEWSLETTER_STATUSES, filters.status);
    const source = oneOf(NEWSLETTER_SOURCES, filters.source);
    const q = (filters.q ?? "").trim().slice(0, 120);
    const requested =
      Number.isInteger(filters.page) && (filters.page ?? 0) >= 1 ? filters.page! : 1;
    const where: Prisma.NewsletterSubscriberWhereInput = {
      ...(status && { status }),
      ...(source && { source }),
      ...(q !== "" && { email: { contains: q, mode: "insensitive" } }),
    };
    const { db } = this.deps;
    const [total, grouped] = await Promise.all([
      db.newsletterSubscriber.count({ where }),
      db.newsletterSubscriber.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
    const pageCount = Math.max(1, Math.ceil(total / SUBSCRIBER_PAGE_SIZE));
    const page = Math.min(requested, pageCount);
    const rows = await db.newsletterSubscriber.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * SUBSCRIBER_PAGE_SIZE,
      take: SUBSCRIBER_PAGE_SIZE,
      select: {
        id: true,
        email: true,
        status: true,
        source: true,
        userId: true,
        consentAt: true,
        confirmedAt: true,
        unsubscribedAt: true,
        createdAt: true,
      },
    });
    const counts: Record<NewsletterStatus, number> = { pending: 0, confirmed: 0, unsubscribed: 0 };
    for (const group of grouped) {
      const key = oneOf(NEWSLETTER_STATUSES, group.status);
      if (key) counts[key] = group._count._all;
    }
    return {
      items: rows.map((row) => ({
        id: row.id,
        email: row.email,
        status: row.status as NewsletterStatus,
        source: row.source as NewsletterSource,
        hasAccount: row.userId !== null,
        consentAt: row.consentAt,
        confirmedAt: row.confirmedAt,
        unsubscribedAt: row.unsubscribedAt,
        createdAt: row.createdAt,
      })),
      total,
      page,
      pageCount,
      counts,
      filters: { status, source, q },
    };
  }

  /** Cifrele coșului abandonat, calculate din date (fără sume). */
  async abandonedCartOverview(subject: PermissionSubject | null): Promise<AbandonedCartOverview> {
    assertCan(subject, "marketing.read");
    const { db } = this.deps;
    const [byStep, bySkip, queued, orders] = await Promise.all([
      db.abandonedCartReminder.groupBy({
        by: ["step"],
        where: { status: "sent" },
        _count: { _all: true },
      }),
      db.abandonedCartReminder.groupBy({
        by: ["skipReason"],
        where: { status: "skipped" },
        _count: { _all: true },
      }),
      db.abandonedCartReminder.count({ where: { status: "queued" } }),
      db.$queryRaw<{ orders: number }[]>`
        SELECT count(DISTINCT o.id)::int AS orders
        FROM customer_order o
        JOIN abandoned_cart_reminder r ON r."userId" = o."customerId"
        WHERE r.status = 'sent'
          AND o."placedAt" > r."sentAt"
          AND o."placedAt" <= r."sentAt" + interval '7 days'`,
    ]);
    const sentByStep: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
    for (const group of byStep) {
      if (group.step === 1 || group.step === 2 || group.step === 3) {
        sentByStep[group.step] = group._count._all;
      }
    }
    const skippedByReason: Record<string, number> = {};
    for (const group of bySkip) {
      if (group.skipReason) skippedByReason[group.skipReason] = group._count._all;
    }
    return { sentByStep, skippedByReason, queued, ordersAfterEmail: orders[0]?.orders ?? 0 };
  }

  // ---------------------------------------------------------------- scriere

  async unsubscribeSubscriber(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "marketing.manage");
    const from = await inTx(this.deps.db, async (tx) => {
      const row = await tx.newsletterSubscriber.findUnique({
        where: { id },
        select: { id: true, status: true, userId: true },
      });
      if (!row) throw notFound();
      await unsubscribeRow(tx, row, this.now());
      return row.status;
    });
    // o a doua dezabonare nu schimbă nimic, deci nu se scrie din nou în jurnal
    if (from !== "unsubscribed") await this.record(subject, "newsletter.unsubscribe", id, { from });
  }

  /** Ștergere definitivă (la cererea abonatului): rândul, legătura cuponului (cuponul se oprește) și, la un cont, acordul. */
  async deleteSubscriber(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "marketing.manage");
    const info = await inTx(this.deps.db, async (tx) => {
      const row = await tx.newsletterSubscriber.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          userId: true,
          welcomeCoupon: { select: { discountId: true } },
        },
      });
      if (!row) throw notFound();
      await unsubscribeRow(tx, { ...row, status: "unsubscribed" }, this.now());
      await tx.newsletterSubscriber.delete({ where: { id } });
      if (row.welcomeCoupon) {
        await tx.discount.updateMany({
          where: { id: row.welcomeCoupon.discountId },
          data: { isActive: false },
        });
      }
      return { status: row.status, hadAccount: row.userId !== null };
    });
    await this.record(subject, "newsletter.delete", id, info);
  }

  /** Rândurile exportului (antetul primul); fișierul îl scrie funcția comună de CSV. Auditat: scop și număr de rânduri. */
  async exportSubscribers(
    subject: PermissionSubject | null,
    input: { scope: "confirmed" | "all" },
  ): Promise<{ rows: string[][] }> {
    assertCan(subject, "marketing.manage");
    if (input.scope !== "confirmed" && input.scope !== "all") {
      throw new ValidationError("Alege ce abonați se exportă");
    }
    const rows = await this.deps.db.newsletterSubscriber.findMany({
      where: input.scope === "confirmed" ? { status: "confirmed" } : {},
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        email: true,
        status: true,
        source: true,
        consentAt: true,
        confirmedAt: true,
        unsubscribedAt: true,
      },
    });
    const date = (value: Date | null): string => (value ? value.toISOString() : "");
    await this.record(subject, "newsletter.export", "export", {
      scope: input.scope,
      rows: rows.length,
    });
    return {
      rows: [
        ["Email", "Stare", "Sursă", "Acord dat la", "Confirmat la", "Dezabonat la"],
        ...rows.map((row) => [
          row.email,
          STATUS_LABEL[row.status as NewsletterStatus] ?? row.status,
          SOURCE_LABEL[row.source as NewsletterSource] ?? row.source,
          date(row.consentAt),
          date(row.confirmedAt),
          date(row.unsubscribedAt),
        ]),
      ],
    };
  }

  /** Setările newsletterului și ale coșului abandonat: fiecare valoare se validează cu schema din registru; se scrie doar ce s-a schimbat. */
  async saveSettings(
    subject: PermissionSubject | null,
    input: MarketingSettingsInput,
  ): Promise<SaveMarketingSettingsResult> {
    assertCan(subject, "marketing.manage");
    const errors: Record<string, string> = {};
    const next: [SettingKey, unknown][] = [];
    const collect = (
      group: "newsletter" | "abandonedCart",
      allowed: readonly string[],
      values?: Record<string, unknown>,
    ) => {
      for (const [name, value] of Object.entries(values ?? {})) {
        const key = `${group}.${name}`;
        const schema = allowed.includes(name) ? getSettingSchema(key) : undefined;
        if (!schema || !schema.safeParse(value).success) errors[key] = "invalid";
        else next.push([key as SettingKey, schema.parse(value)]);
      }
    };
    collect("newsletter", NEWSLETTER_FIELDS, input.newsletter);
    collect("abandonedCart", ABANDONED_FIELDS, input.abandonedCart);
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    const [news, cart] = await Promise.all([
      readNewsletterSettings(this.deps.db),
      readAbandonedCartSettings(this.deps.db),
    ]);
    const current: Record<string, unknown> = {};
    for (const field of NEWSLETTER_FIELDS) current[`newsletter.${field}`] = news[field];
    for (const field of ABANDONED_FIELDS) current[`abandonedCart.${field}`] = cart[field];
    for (const [key, value] of next) {
      if (JSON.stringify(current[key]) === JSON.stringify(value)) continue;
      await this.deps.updateSetting(key, value, subject);
    }
    return { ok: true };
  }

  // ---------------------------------------------------------------- interne

  private async record(
    subject: PermissionSubject,
    action: string,
    entityId: string,
    after: Record<string, unknown>,
  ): Promise<void> {
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "newsletter_subscriber",
      entityId,
      // fără adresa abonatului și fără coduri de cupon: doar id-ul, starea și numere
      after,
    });
  }
}

const notFound = () => new MarketingError("MARKETING_SUBSCRIBER_NOT_FOUND", "Abonatul nu există.");

const STATUS_LABEL: Record<NewsletterStatus, string> = {
  pending: "În așteptare",
  confirmed: "Confirmat",
  unsubscribed: "Dezabonat",
};
const SOURCE_LABEL: Record<NewsletterSource, string> = {
  footer: "Subsol",
  checkout: "Comandă",
  account: "Cont",
};

// păstrate pentru verificările de formă din teste și din ecrane
export { abandonedCartSettingsFrom, newsletterSettingsFrom };
