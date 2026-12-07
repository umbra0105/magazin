import { createHash } from "node:crypto";
import type { Prisma } from "@ecom/db";
import { DomainError, getLogger } from "@ecom/shared";
import { z } from "zod";
import type { AuditService } from "../audit/audit-service";
import type { CounterStore } from "../auth/counter-store";
import { inTx, type Db } from "../db-tx";
import { enqueueDispatches } from "../email/dispatch";
import { internalRecipients } from "../email/order-email-triggers";
import { readPublishedLegalVersions } from "../legal/public-reader";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { countLinks, parseContactInput, type ContactInput } from "./contact-rules";
import { checkContactToken } from "./contact-token";

/**
 * Mesajele de contact (Faza 16c). Date personale:
 *  - citirea cere `contact.read`, orice scriere `contact.write`, verificate AICI;
 *  - jurnalul și logurile primesc doar identificatori, stări și numere: niciodată numele, adresa, telefonul sau textul;
 *  - emailul intern pleacă prin coadă: în tranzacția mesajului se scrie doar rândul de trimis, cu identificatorul mesajului;
 *    conținutul se citește la trimitere, deci nu supraviețuiește ștergerii mesajului;
 *  - mesajele se șterg definitiv după `contact.retentionDays` zile.
 */
export const CONTACT_EMAIL_TEMPLATE = "internal.contact_message";
export const CONTACT_PAGE_SIZE = 25;
const HOUR = 3600;
const DAY = 86_400;

export const CONTACT_STATUSES = ["new", "read", "resolved", "spam"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];
/** «all» = căsuța normală: tot în afară de spam. */
export const CONTACT_VIEWS = ["all", ...CONTACT_STATUSES] as const;
export type ContactView = (typeof CONTACT_VIEWS)[number];

export const CONTACT_ERROR_CODES = ["CONTACT_MESSAGE_NOT_FOUND"] as const;

export class ContactError extends DomainError {}

export interface ContactLimits {
  perIpPerHour: number;
  unknownIpPerHour: number;
  perEmailPerHour: number;
  minFillSeconds: number;
  tokenMaxAgeMinutes: number;
  maxLinks: number;
  retentionDays: number;
}

export interface ContactDeps {
  db: Db;
  audit: AuditService;
  counter: CounterStore;
  appKey: string;
  now: () => Date;
  readLimits: () => Promise<ContactLimits>;
  /** Versiunea textului de informare de lângă bifă, salvată pe mesaj cât politica de confidențialitate nu e publicată. */
  consentVersion: string;
}

export interface SubmitResult {
  /** Doar pentru server: răspunsul public e același pentru «accepted», «spam» și «trap». */
  outcome: "accepted" | "spam" | "trap" | "limited";
  retryAfterSeconds?: number;
}

export interface ContactListItem {
  id: string;
  name: string;
  email: string;
  subject: string | null;
  status: ContactStatus;
  createdAt: Date;
}

export interface ContactList {
  rows: ContactListItem[];
  total: number;
  page: number;
  pageCount: number;
  newCount: number;
}

export interface ContactDetail extends ContactListItem {
  phone: string | null;
  message: string;
  consentAt: Date;
  consentTextVersion: string;
  resolvedBy: string | null;
  resolvedAt: Date | null;
}

const listSchema = z.object({
  view: z.enum(CONTACT_VIEWS).catch("all").default("all"),
  q: z.string().trim().max(120).catch("").default(""),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});

const notFound = () => new ContactError("CONTACT_MESSAGE_NOT_FOUND", "Mesajul nu există.");

/** Cheia limitei pe email nu poartă adresa în clar. */
const emailKey = (email: string): string =>
  `contact:email:${createHash("sha256").update(email).digest("base64url")}`;

export class ContactService {
  constructor(private readonly deps: ContactDeps) {}

  /** Trimiterea din vitrină. Aruncă `ValidationError` (cu mesaje pe câmp) doar pentru date greșite. */
  async submit(raw: unknown, from: { ip: string | null }): Promise<SubmitResult> {
    const { counter, appKey } = this.deps;
    const limits = await this.deps.readLimits();
    const byIp = await counter.increment(`contact:ip:${from.ip ?? "unknown"}`, HOUR);
    if (byIp.count > (from.ip ? limits.perIpPerHour : limits.unknownIpPerHour)) {
      return { outcome: "limited", retryAfterSeconds: byIp.ttlSeconds };
    }
    const input = parseContactInput(raw);
    if (input.website) {
      const trapped = await counter.increment("contact:trap", DAY);
      getLogger().info({ count: trapped.count }, "formular de contact: capcană completată");
      return { outcome: "trap" };
    }
    const now = this.deps.now();
    const token = checkContactToken(appKey, input.token, now, {
      minSeconds: limits.minFillSeconds,
      maxAgeMinutes: limits.tokenMaxAgeMinutes,
    });
    const byEmail = await counter.increment(emailKey(input.email), HOUR);
    const spam =
      token !== "ok" ||
      countLinks(input.name, input.subject, input.message) > limits.maxLinks ||
      byEmail.count > limits.perEmailPerHour;
    await this.save(input, spam ? "spam" : "new", now);
    return { outcome: spam ? "spam" : "accepted" };
  }

  async list(subject: PermissionSubject | null, query: unknown): Promise<ContactList> {
    assertCan(subject, "contact.read");
    const { view, q, page } = listSchema.parse(query ?? {});
    const where: Prisma.ContactMessageWhereInput = {
      status: view === "all" ? { not: "spam" } : view,
      ...(q !== "" && {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
        ],
      }),
    };
    const [rows, total, newCount] = await Promise.all([
      this.deps.db.contactMessage.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * CONTACT_PAGE_SIZE,
        take: CONTACT_PAGE_SIZE,
        select: { id: true, name: true, email: true, subject: true, status: true, createdAt: true },
      }),
      this.deps.db.contactMessage.count({ where }),
      this.deps.db.contactMessage.count({ where: { status: "new" } }),
    ]);
    return {
      rows: rows.map((row) => ({ ...row, status: row.status as ContactStatus })),
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / CONTACT_PAGE_SIZE)),
      newCount,
    };
  }

  /** Deschiderea unui mesaj lasă urmă în jurnal (doar identificatorul) și nu îi schimbă starea. */
  async open(subject: PermissionSubject | null, id: string): Promise<ContactDetail> {
    assertCan(subject, "contact.read");
    const row = await this.deps.db.contactMessage.findUnique({ where: { id } });
    if (!row) throw notFound();
    await this.record(subject, "contact.view", id);
    return { ...row, status: row.status as ContactStatus };
  }

  async setStatus(
    subject: PermissionSubject | null,
    id: string,
    status: "read" | "resolved" | "spam",
  ): Promise<void> {
    assertCan(subject, "contact.write");
    const next = z.enum(["read", "resolved", "spam"]).parse(status);
    const resolved = next === "resolved";
    const changed = await this.deps.db.contactMessage.updateMany({
      where: { id },
      data: {
        status: next,
        resolvedBy: resolved ? subject.email : null,
        resolvedAt: resolved ? this.deps.now() : null,
      },
    });
    if (changed.count === 0) throw notFound();
    await this.record(subject, "contact.status", id, { after: { status: next } });
  }

  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "contact.write");
    const removed = await this.deps.db.contactMessage.deleteMany({ where: { id } });
    if (removed.count === 0) throw notFound();
    await this.record(subject, "contact.delete", id);
  }

  /** Dreptul de ștergere: toate mesajele de pe adresa mesajului dat. Întoarce câte s-au șters. */
  async deleteAllFromEmail(subject: PermissionSubject | null, id: string): Promise<number> {
    assertCan(subject, "contact.write");
    const row = await this.deps.db.contactMessage.findUnique({
      where: { id },
      select: { email: true },
    });
    if (!row) throw notFound();
    // adresele se salvează cu litere mici: egalitatea exactă ajunge, iar `_` din adresă nu devine caracter-joker
    const removed = await this.deps.db.contactMessage.deleteMany({ where: { email: row.email } });
    await this.record(subject, "contact.delete_by_email", id, { after: { count: removed.count } });
    return removed.count;
  }

  /** Ștergerea definitivă a mesajelor mai vechi decât durata de păstrare (jobul periodic). */
  async purgeExpired(): Promise<number> {
    const { retentionDays } = await this.deps.readLimits();
    const before = new Date(this.deps.now().getTime() - retentionDays * DAY * 1000);
    const removed = await this.deps.db.contactMessage.deleteMany({
      where: { createdAt: { lt: before } },
    });
    if (removed.count > 0) {
      await this.deps.audit.record({
        actorId: null,
        actorLabel: "sistem",
        action: "contact.retention.purge",
        entity: "contact_message",
        after: { count: removed.count },
      });
    }
    return removed.count;
  }

  // ---------------------------------------------------------------- interne

  private async save(input: ContactInput, status: "new" | "spam", now: Date): Promise<void> {
    await inTx(this.deps.db, async (tx) => {
      // cu politica de confidențialitate publicată, informarea trimite la ea: se păstrează versiunea ei (Faza 16d)
      const privacy = (await readPublishedLegalVersions(tx)).find(
        (page) => page.kind === "privacy",
      );
      const row = await tx.contactMessage.create({
        data: {
          name: input.name,
          email: input.email,
          phone: input.phone,
          subject: input.subject,
          message: input.message,
          consentAt: now,
          consentTextVersion: privacy
            ? `privacy=${privacy.versionNumber}`
            : this.deps.consentVersion,
          status,
          createdAt: now,
        },
        select: { id: true },
      });
      if (status === "spam") return;
      // doar rândul de trimis, în aceeași tranzacție; trimiterea o face workerul, din coadă
      await enqueueDispatches(
        tx,
        (await internalRecipients(tx)).map((recipient) => ({
          template: CONTACT_EMAIL_TEMPLATE,
          eventKey: `contact:${row.id}`,
          recipient,
          audience: "internal" as const,
          data: { contactMessageId: row.id },
        })),
      );
    });
  }

  private record(
    subject: PermissionSubject,
    action: string,
    id: string,
    data: { after?: unknown } = {},
  ): Promise<void> {
    return this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "contact_message",
      entityId: id,
      ...data,
    });
  }
}
