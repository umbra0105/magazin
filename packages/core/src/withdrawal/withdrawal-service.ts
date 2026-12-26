import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@ecom/db";
import { DomainError, ValidationError } from "@ecom/shared";
import { z } from "zod";
import type { AuditService } from "../audit/audit-service";
import type { CounterStore } from "../auth/counter-store";
import { inTx, type Db } from "../db-tx";
import { enqueueDispatches } from "../email/dispatch";
import { internalRecipients } from "../email/order-email-triggers";
import { assertCan, can, type PermissionSubject } from "../rbac/can";
import { resolveReturnWindow } from "../returns/return-delivery";
import { returnWindowEnd } from "../returns/return-eligibility";

/**
 * Funcția de retragere din contract (OUG 34/2014 art. 11^1). Reguli:
 *  - o declarație nu se refuză și nu se pierde: comandă negăsită, email diferit, termen depășit sau produs exceptat = se
 *    înregistrează și se marchează pentru administrator;
 *  - răspunsul public nu depinde de existența comenzii sau a emailului;
 *  - banii, stocul și stările comenzii NU se schimbă: administratorul procesează cu fluxurile existente;
 *  - coada de email ține doar identificatorul declarației; conținutul se citește la trimitere;
 *  - jurnalul primește doar identificatori.
 */
export const WITHDRAWAL_ACK_TEMPLATE = "withdrawal.acknowledgment";
export const WITHDRAWAL_INTERNAL_TEMPLATE = "internal.withdrawal";
export const WITHDRAWAL_PAGE_SIZE = 25;
/** Termenul legal minim; magazinul poate acorda mai mult prin `returns.windowDays`. */
export const LEGAL_WITHDRAWAL_DAYS = 14;
export const WITHDRAWAL_LIMITS = {
  perIpPerHour: 20,
  unknownIpPerHour: 100,
  perEmailPerHour: 5,
} as const;
export const WITHDRAWAL_MAX = { name: 120, orderRef: 40, email: 200, items: 1000 } as const;

const HOUR = 3600;

export const WITHDRAWAL_MATCHES = ["matched", "email_mismatch", "not_found"] as const;
export type WithdrawalMatch = (typeof WITHDRAWAL_MATCHES)[number];
export const WITHDRAWAL_DEADLINES = ["within", "expired", "unknown"] as const;
export type WithdrawalDeadline = (typeof WITHDRAWAL_DEADLINES)[number];
export const WITHDRAWAL_VIEWS = ["open", "handled", "all"] as const;
export type WithdrawalView = (typeof WITHDRAWAL_VIEWS)[number];

export const WITHDRAWAL_ERROR_CODES = ["WITHDRAWAL_NOT_FOUND"] as const;

export class WithdrawalError extends DomainError {}

/** Codurile mesajelor pe câmp; textele românești stau în aplicație. */
export type WithdrawalFieldCode = "required" | "invalid" | "tooLong" | "link";

/** Un link în nume sau în lista produselor ar transforma emailul de confirmare într-un releu de spam. */
const LINK = /(?:[a-z][a-z0-9+.-]*:\/\/|www\.)/i;
const noLink = (value: string) => !LINK.test(value);

const inputSchema = z.object({
  name: z
    .string({ error: "required" })
    .trim()
    .min(2, "required")
    .max(WITHDRAWAL_MAX.name, "tooLong")
    .refine(noLink, "link"),
  orderRef: z
    .string({ error: "required" })
    .trim()
    .min(1, "required")
    .max(WITHDRAWAL_MAX.orderRef, "tooLong")
    .refine(noLink, "link"),
  email: z
    .string({ error: "required" })
    .trim()
    .toLowerCase()
    .min(1, "required")
    .max(WITHDRAWAL_MAX.email, "tooLong")
    .pipe(z.email("invalid")),
  items: z.string().trim().max(WITHDRAWAL_MAX.items, "tooLong").refine(noLink, "link").default(""),
  clientKey: z.string().trim().min(8).max(64).catch(""),
});

export type WithdrawalInput = z.output<typeof inputSchema>;

/** Validează datele formularului; aruncă `ValidationError` cu un cod pe fiecare câmp greșit. */
export function parseWithdrawalInput(raw: unknown): WithdrawalInput {
  const parsed = inputSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  const fields: Record<string, WithdrawalFieldCode> = {};
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? "name");
    fields[field] ??= issue.message as WithdrawalFieldCode;
  }
  throw new ValidationError("Datele declarației nu sunt complete.", { fields });
}

export type WithdrawalResult =
  | { outcome: "accepted"; number: number; submittedAt: Date }
  | { outcome: "limited"; retryAfterSeconds: number };

export interface WithdrawalDeps {
  db: Db;
  audit: AuditService;
  counter: CounterStore;
  now: () => Date;
}

export interface WithdrawalRow {
  id: string;
  number: number;
  name: string;
  email: string;
  orderRef: string;
  orderId: string | null;
  orderNumber: string | null;
  orderMatch: WithdrawalMatch;
  deadline: WithdrawalDeadline;
  hasException: boolean;
  submittedAt: Date;
  handledAt: Date | null;
  needsAttention: boolean;
}

export interface WithdrawalDetail extends WithdrawalRow {
  items: string | null;
  handledBy: string | null;
  handledNote: string | null;
}

export interface WithdrawalList {
  rows: WithdrawalRow[];
  total: number;
  page: number;
  pageCount: number;
  openCount: number;
}

const listSchema = z.object({
  view: z.enum(WITHDRAWAL_VIEWS).catch("open").default("open"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});

const select = {
  id: true,
  number: true,
  name: true,
  email: true,
  orderRef: true,
  items: true,
  orderId: true,
  order: { select: { number: true } },
  orderMatch: true,
  deadline: true,
  hasException: true,
  submittedAt: true,
  handledAt: true,
  handledBy: true,
  handledNote: true,
} satisfies Prisma.WithdrawalStatementSelect;

type Stored = Prisma.WithdrawalStatementGetPayload<{ select: typeof select }>;

/** Fără `customers.read_pii`, numele, adresa și textul liber rămân ascunse (goale). */
const toDetail = ({ order, ...row }: Stored, pii: boolean): WithdrawalDetail => {
  const orderMatch = row.orderMatch as WithdrawalMatch;
  const deadline = row.deadline as WithdrawalDeadline;
  return {
    ...row,
    orderMatch,
    deadline,
    orderNumber: order?.number ?? null,
    ...(!pii && { name: "", email: "", items: null, handledNote: null }),
    needsAttention: orderMatch !== "matched" || deadline === "expired" || row.hasException,
  };
};

const toRow = (stored: Stored, pii: boolean): WithdrawalRow => {
  // lista nu poartă textul liber și cine a prelucrat: doar pagina declarației
  const row: Partial<WithdrawalDetail> = toDetail(stored, pii);
  delete row.items;
  delete row.handledBy;
  delete row.handledNote;
  return row as WithdrawalRow;
};

const notFound = () => new WithdrawalError("WITHDRAWAL_NOT_FOUND", "Declarația nu există.");

/** Cheia limitei pe email nu poartă adresa în clar. */
const emailKey = (email: string): string =>
  `withdrawal:email:${createHash("sha256").update(email).digest("base64url")}`;

/** «#1001», « 1001 » și «ec-1001» înseamnă același număr de comandă. */
const orderNumberFrom = (ref: string): string => ref.replace(/^[\s#]+/, "").trim();

export class WithdrawalService {
  constructor(private readonly deps: WithdrawalDeps) {}

  /** Confirmarea retragerii (al doilea pas). Aruncă `ValidationError` doar pentru date greșite. */
  async submit(raw: unknown, from: { ip: string | null }): Promise<WithdrawalResult> {
    const input = parseWithdrawalInput(raw);
    const repeated = await this.findRepeated(input);
    if (repeated) return repeated;
    const { counter } = this.deps;
    const byIp = await counter.increment(`withdrawal:ip:${from.ip ?? "unknown"}`, HOUR);
    const ipLimit = from.ip ? WITHDRAWAL_LIMITS.perIpPerHour : WITHDRAWAL_LIMITS.unknownIpPerHour;
    if (byIp.count > ipLimit) return { outcome: "limited", retryAfterSeconds: byIp.ttlSeconds };
    // limita pe adresă apără și emailurile: cineva nu poate umple căsuța altcuiva cu confirmări
    const byEmail = await counter.increment(emailKey(input.email), HOUR);
    if (byEmail.count > WITHDRAWAL_LIMITS.perEmailPerHour) {
      return { outcome: "limited", retryAfterSeconds: byEmail.ttlSeconds };
    }
    return this.save(input);
  }

  async list(subject: PermissionSubject | null, query: unknown): Promise<WithdrawalList> {
    assertCan(subject, "returns.view");
    const { view, page } = listSchema.parse(query ?? {});
    const where: Prisma.WithdrawalStatementWhereInput =
      view === "all" ? {} : { handledAt: view === "open" ? null : { not: null } };
    const [rows, total, openCount] = await Promise.all([
      this.deps.db.withdrawalStatement.findMany({
        where,
        orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * WITHDRAWAL_PAGE_SIZE,
        take: WITHDRAWAL_PAGE_SIZE,
        select,
      }),
      this.deps.db.withdrawalStatement.count({ where }),
      this.deps.db.withdrawalStatement.count({ where: { handledAt: null } }),
    ]);
    const pii = can(subject, "customers.read_pii");
    return {
      rows: rows.map((row) => toRow(row, pii)),
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / WITHDRAWAL_PAGE_SIZE)),
      openCount,
    };
  }

  async get(subject: PermissionSubject | null, id: string): Promise<WithdrawalDetail> {
    assertCan(subject, "returns.view");
    const row = await this.deps.db.withdrawalStatement.findUnique({ where: { id }, select });
    if (!row) throw notFound();
    return toDetail(row, can(subject, "customers.read_pii"));
  }

  async listForOrder(subject: PermissionSubject | null, orderId: string): Promise<WithdrawalRow[]> {
    assertCan(subject, "returns.view");
    const rows = await this.deps.db.withdrawalStatement.findMany({
      where: { orderId },
      orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
      select,
    });
    const pii = can(subject, "customers.read_pii");
    return rows.map((row) => toRow(row, pii));
  }

  /** Marchează declarația ca prelucrată. Nu pornește nicio rambursare și nu schimbă comanda. */
  async markHandled(subject: PermissionSubject | null, id: string, note: string): Promise<void> {
    assertCan(subject, "returns.manage");
    const handledNote = z.string().trim().max(1000).parse(note) || null;
    const changed = await this.deps.db.withdrawalStatement.updateMany({
      where: { id, handledAt: null },
      data: { handledAt: this.deps.now(), handledBy: subject.email, handledNote },
    });
    if (changed.count === 0) throw notFound();
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action: "withdrawal.handled",
      entity: "withdrawal_statement",
      entityId: id,
    });
  }

  // ---------------------------------------------------------------- interne

  /** Aceeași cheie, aceeași comandă și același email = același clic: se întoarce declarația deja salvată. */
  private async findRepeated(input: WithdrawalInput): Promise<WithdrawalResult | null> {
    if (!input.clientKey) return null;
    const row = await this.deps.db.withdrawalStatement.findUnique({
      where: { clientKey: input.clientKey },
      select: { number: true, submittedAt: true, email: true, orderRef: true },
    });
    if (!row || row.email !== input.email || row.orderRef !== input.orderRef) return null;
    return { outcome: "accepted", number: row.number, submittedAt: row.submittedAt };
  }

  private async save(input: WithdrawalInput): Promise<WithdrawalResult> {
    const now = this.deps.now();
    try {
      return await inTx(this.deps.db, async (tx) => {
        const order = await tx.order.findFirst({
          where: { number: { equals: orderNumberFrom(input.orderRef), mode: "insensitive" } },
          select: { id: true, email: true, digitalConsentAt: true, voucherConsentAt: true },
        });
        const orderMatch: WithdrawalMatch = !order
          ? "not_found"
          : order.email.trim().toLowerCase() === input.email
            ? "matched"
            : "email_mismatch";
        const row = await tx.withdrawalStatement.create({
          data: {
            name: input.name,
            orderRef: input.orderRef,
            email: input.email,
            items: input.items || null,
            orderId: order?.id ?? null,
            orderMatch,
            deadline: order ? await deadlineOf(tx, order.id, now) : "unknown",
            hasException: Boolean(order?.digitalConsentAt ?? order?.voucherConsentAt),
            clientKey: input.clientKey || randomUUID(),
            submittedAt: now,
          },
          select: { id: true, number: true },
        });
        if (order) {
          await tx.orderEvent.create({
            data: {
              orderId: order.id,
              type: "order.withdrawal_declared",
              message:
                orderMatch === "matched"
                  ? `Declarație de retragere nr. ${row.number}`
                  : `Declarație de retragere nr. ${row.number} (email diferit de cel al comenzii)`,
              data: { withdrawalId: row.id },
              createdAt: now,
            },
          });
        }
        const data = { withdrawalId: row.id };
        const eventKey = `withdrawal:${row.id}`;
        await enqueueDispatches(tx, [
          {
            template: WITHDRAWAL_ACK_TEMPLATE,
            eventKey,
            recipient: input.email,
            audience: "customer",
            data,
          },
          ...(await internalRecipients(tx)).map((recipient) => ({
            template: WITHDRAWAL_INTERNAL_TEMPLATE,
            eventKey,
            recipient,
            audience: "internal" as const,
            data,
          })),
        ]);
        return { outcome: "accepted", number: row.number, submittedAt: now } as const;
      });
    } catch (error) {
      // două cereri simultane cu aceeași cheie: a doua găsește declarația primei
      const repeated = await this.findRepeated(input);
      if (repeated) return repeated;
      throw error;
    }
  }
}

/** Termenul: de la livrare, cel puțin 14 zile. O comandă nelivrată e în termen. Doar marchează, nu refuză. */
async function deadlineOf(tx: Db, orderId: string, now: Date): Promise<WithdrawalDeadline> {
  const window = await resolveReturnWindow(tx, orderId, now);
  if (!window.deliveredAt) return "within";
  const days = Math.max(LEGAL_WITHDRAWAL_DAYS, window.windowDays);
  return now.getTime() > returnWindowEnd(window.deliveredAt, days).getTime() ? "expired" : "within";
}
