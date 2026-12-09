import type { Prisma } from "@ecom/db";
import { inTx, type Db } from "../db-tx";
import type { AuditService } from "../audit/audit-service";
import { assertCan, can, type PermissionSubject } from "../rbac/can";
import {
  REVIEW_REPLY_MAX,
  REVIEW_STATUSES,
  isRejectionReason,
  type ReviewRejectionReason,
  type ReviewStatus,
} from "./constants";
import { ReviewError } from "./review-errors";
import { lockSummary, recomputeSummaryInTx } from "./review-summary";
import { LINK_SQL_PATTERN, containsLink, normalizeReviewText } from "./review-text";
import { transitionReview } from "./review-transition";

/**
 * Moderarea recenziilor din admin (Faza 17b). Citirea cere `reviews.read`, orice scriere `reviews.moderate`, verificate AICI.
 * Nu există aprobare sau respingere automată și nicio acțiune în masă după stele. ⚠️ Jurnalul primește id-ul recenziei, produsul,
 * acțiunea și motivul (codul din lista fixă); NICIODATĂ textul recenziei sau al răspunsului.
 */
export interface ReviewAdminDeps {
  db: Db;
  audit: AuditService;
  now?: () => Date;
  /** După o schimbare care poate afecta ce e public (aprobare, retragere, răspuns, ștergere): invalidarea cache-ului produsului. */
  onPublicChange?: (productId: string) => Promise<void> | void;
}

export const REVIEW_ADMIN_PAGE_SIZE = 25;
const LINK_FILTER_CAP = 5_000;

export interface ReviewListFilters {
  /** Implicit «în așteptare». */
  status?: ReviewStatus | undefined;
  stars?: number | undefined;
  hasLink?: boolean | undefined;
  /** Căutare după numele sau adresa produsului. */
  productQuery?: string | undefined;
  page?: number | undefined;
}

export interface ReviewListItem {
  id: string;
  status: ReviewStatus;
  rating: number;
  title: string | null;
  /** Începutul textului (ca să se recunoască recenzia în listă; textul întreg e în detaliu). */
  excerpt: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  displayName: string;
  isVerified: boolean;
  hasLink: boolean;
  hasReply: boolean;
  createdAt: Date;
}

export interface ReviewListResult {
  items: ReviewListItem[];
  total: number;
  page: number;
  pageCount: number;
  filters: { status: ReviewStatus; stars: number | null; hasLink: boolean; productQuery: string };
  /** Numărul recenziilor pe stare (pentru vederile din capul listei). */
  statusCounts: Record<ReviewStatus, number>;
  /** Recenzii APROBATE pe stele (ca să se vadă dacă s-au publicat și cele negative). */
  approvedByStars: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface ReviewHistoryEntry {
  action: string;
  actorLabel: string | null;
  at: Date;
  reason: ReviewRejectionReason | null;
}

export interface ReviewDetail {
  id: string;
  status: ReviewStatus;
  rating: number;
  title: string | null;
  body: string;
  displayName: string;
  isVerified: boolean;
  hasLink: boolean;
  rejectionReason: ReviewRejectionReason | null;
  reply: string | null;
  repliedAt: Date | null;
  createdAt: Date;
  editedAt: Date | null;
  moderatedAt: Date | null;
  product: { id: string; title: string; slug: string };
  /** Numele clientului (nu emailul); legătura către client doar cu `customers.read`. */
  customerName: string;
  customerId: string | null;
  /** Comanda care face recenzia verificată; legătura doar cu `orders.read`. */
  order: { id: string; number: string } | null;
  history: ReviewHistoryEntry[];
}

const emptyStars = (): Record<1 | 2 | 3 | 4 | 5, number> => ({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

export class ReviewAdminService {
  constructor(private readonly deps: ReviewAdminDeps) {}

  private get now(): Date {
    return (this.deps.now ?? (() => new Date()))();
  }

  private async linkIds(): Promise<string[]> {
    const rows = await this.deps.db.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "review"
      WHERE "body" ~* ${LINK_SQL_PATTERN} OR coalesce("title", '') ~* ${LINK_SQL_PATTERN}
      LIMIT ${LINK_FILTER_CAP}`;
    return rows.map((row) => row.id);
  }

  async list(
    subject: PermissionSubject | null,
    filters: ReviewListFilters,
  ): Promise<ReviewListResult> {
    assertCan(subject, "reviews.read");
    const status: ReviewStatus =
      filters.status && REVIEW_STATUSES.includes(filters.status) ? filters.status : "pending";
    const stars =
      filters.stars && filters.stars >= 1 && filters.stars <= 5 ? Math.floor(filters.stars) : null;
    const productQuery = (filters.productQuery ?? "").trim().slice(0, 100);
    // `%`, `_` și `\` sunt caractere speciale în LIKE (Prisma nu le scapă): căutarea e text, nu un model
    const likeQuery = productQuery.replace(/[\\%_]/g, (char) => "\\" + char);
    const hasLink = filters.hasLink === true;
    const productWhere: Prisma.ReviewWhereInput =
      productQuery === ""
        ? {}
        : {
            product: {
              OR: [
                { title: { contains: likeQuery, mode: "insensitive" } },
                { slug: { contains: likeQuery, mode: "insensitive" } },
              ],
            },
          };
    const where: Prisma.ReviewWhereInput = {
      status,
      ...(stars !== null && { rating: stars }),
      ...productWhere,
      ...(hasLink && { id: { in: await this.linkIds() } }),
    };
    const db = this.deps.db;
    const [total, counts, stars5] = await Promise.all([
      db.review.count({ where }),
      db.review.groupBy({ by: ["status"], where: productWhere, _count: { _all: true } }),
      db.review.groupBy({
        by: ["rating"],
        where: { status: "approved", ...productWhere },
        _count: { _all: true },
      }),
    ]);
    const pageCount = Math.max(1, Math.ceil(total / REVIEW_ADMIN_PAGE_SIZE));
    const page = Math.min(Math.max(1, Math.floor(filters.page ?? 1)), pageCount);
    const rows = await db.review.findMany({
      where,
      orderBy: [{ createdAt: status === "pending" ? "asc" : "desc" }, { id: "desc" }],
      skip: (page - 1) * REVIEW_ADMIN_PAGE_SIZE,
      take: REVIEW_ADMIN_PAGE_SIZE,
      select: {
        id: true,
        status: true,
        rating: true,
        title: true,
        body: true,
        displayName: true,
        isVerified: true,
        reply: true,
        createdAt: true,
        product: { select: { id: true, title: true, slug: true } },
      },
    });
    const statusCounts: Record<ReviewStatus, number> = { pending: 0, approved: 0, rejected: 0 };
    for (const group of counts) statusCounts[group.status as ReviewStatus] = group._count._all;
    const approvedByStars = emptyStars();
    for (const group of stars5) {
      if (group.rating >= 1 && group.rating <= 5)
        approvedByStars[group.rating as 1 | 2 | 3 | 4 | 5] = group._count._all;
    }
    return {
      items: rows.map((row) => ({
        id: row.id,
        status: row.status as ReviewStatus,
        rating: row.rating,
        title: row.title,
        excerpt: Array.from(row.body).slice(0, 160).join(""),
        productId: row.product.id,
        productTitle: row.product.title,
        productSlug: row.product.slug,
        displayName: row.displayName,
        isVerified: row.isVerified,
        hasLink: containsLink(`${row.title ?? ""} ${row.body}`),
        hasReply: row.reply !== null,
        createdAt: row.createdAt,
      })),
      total,
      page,
      pageCount,
      filters: { status, stars, hasLink, productQuery },
      statusCounts,
      approvedByStars,
    };
  }

  /** Câte recenzii așteaptă o decizie (pentru contorul din listă). */
  async pendingCount(subject: PermissionSubject | null): Promise<number> {
    assertCan(subject, "reviews.read");
    return this.deps.db.review.count({ where: { status: "pending" } });
  }

  async get(subject: PermissionSubject | null, id: string): Promise<ReviewDetail> {
    assertCan(subject, "reviews.read");
    const row = await this.deps.db.review.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        rating: true,
        title: true,
        body: true,
        displayName: true,
        isVerified: true,
        rejectionReason: true,
        reply: true,
        repliedAt: true,
        createdAt: true,
        editedAt: true,
        moderatedAt: true,
        customerId: true,
        product: { select: { id: true, title: true, slug: true } },
        customer: { select: { name: true } },
        order: { select: { id: true, number: true } },
      },
    });
    if (!row) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
    const audit = await this.deps.audit.list({ entity: "review", entityId: id, limit: 50 });
    const history = audit
      .filter((entry) => entry.action.startsWith("review."))
      .map((entry) => {
        const after = (entry.after ?? {}) as { reason?: unknown };
        return {
          action: entry.action,
          actorLabel: entry.actorLabel,
          at: entry.createdAt,
          reason: isRejectionReason(after.reason) ? after.reason : null,
        };
      });
    return {
      id: row.id,
      status: row.status as ReviewStatus,
      rating: row.rating,
      title: row.title,
      body: row.body,
      displayName: row.displayName,
      isVerified: row.isVerified,
      hasLink: containsLink(`${row.title ?? ""} ${row.body}`),
      rejectionReason: row.rejectionReason as ReviewRejectionReason | null,
      reply: row.reply,
      repliedAt: row.repliedAt,
      createdAt: row.createdAt,
      editedAt: row.editedAt,
      moderatedAt: row.moderatedAt,
      product: row.product,
      customerName: row.customer.name,
      customerId: can(subject, "customers.read") ? row.customerId : null,
      order: row.order && can(subject, "orders.read") ? row.order : null,
      history,
    };
  }

  private async record(
    subject: PermissionSubject,
    action: string,
    reviewId: string,
    productId: string,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "review",
      entityId: reviewId,
      // fără textul recenziei sau al răspunsului: doar ce s-a făcut, pe ce produs și motivul (cod din lista fixă)
      after: { productId, ...extra },
    });
    await this.deps.onPublicChange?.(productId);
  }

  async approve(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "reviews.moderate");
    const result = await transitionReview(this.deps.db, {
      reviewId: id,
      to: "approved",
      actor: { kind: "staff", userId: subject.userId },
      now: this.now,
    });
    await this.record(subject, "review.approve", id, result.productId, { from: result.from });
  }

  /** Respinge sau retrage o recenzie; motivul din lista fixă e obligatoriu. */
  async reject(subject: PermissionSubject | null, id: string, reason: unknown): Promise<void> {
    assertCan(subject, "reviews.moderate");
    if (!isRejectionReason(reason)) {
      throw new ReviewError("REVIEW_REASON_REQUIRED", "Alege un motiv din listă.");
    }
    const result = await transitionReview(this.deps.db, {
      reviewId: id,
      to: "rejected",
      actor: { kind: "staff", userId: subject.userId },
      reason,
      now: this.now,
    });
    await this.record(subject, "review.reject", id, result.productId, {
      from: result.from,
      reason,
    });
  }

  private replyText(raw: unknown): string {
    const text = normalizeReviewText(raw, { multiline: true, maxLength: REVIEW_REPLY_MAX + 1 });
    if (text === "" || Array.from(text).length > REVIEW_REPLY_MAX) {
      throw new ReviewError(
        "REVIEW_NO_REPLY",
        `Răspunsul are între 1 și ${REVIEW_REPLY_MAX} de caractere.`,
      );
    }
    return text;
  }

  /** Răspunsul public al magazinului (doar la o recenzie aprobată). */
  async reply(subject: PermissionSubject | null, id: string, raw: unknown): Promise<void> {
    assertCan(subject, "reviews.moderate");
    const text = this.replyText(raw);
    const found = await this.deps.db.review.findUnique({
      where: { id },
      select: { productId: true, reply: true },
    });
    if (!found) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
    const updated = await this.deps.db.review.updateMany({
      where: { id, status: "approved" },
      data: { reply: text, repliedAt: this.now, repliedById: subject.userId },
    });
    if (updated.count === 0) {
      throw new ReviewError("REVIEW_NOT_APPROVED", "Poți răspunde doar la o recenzie aprobată.");
    }
    await this.record(
      subject,
      found.reply === null ? "review.reply" : "review.reply_edit",
      id,
      found.productId,
    );
  }

  async deleteReply(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "reviews.moderate");
    const found = await this.deps.db.review.findUnique({
      where: { id },
      select: { productId: true, reply: true },
    });
    if (!found) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
    if (found.reply === null) throw new ReviewError("REVIEW_NO_REPLY", "Recenzia nu are răspuns.");
    await this.deps.db.review.updateMany({
      where: { id },
      data: { reply: null, repliedAt: null, repliedById: null },
    });
    await this.record(subject, "review.reply_delete", id, found.productId);
  }

  /** Șterge recenzia definitiv și reface sumarul produsului. */
  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "reviews.moderate");
    const found = await this.deps.db.review.findUnique({
      where: { id },
      select: { productId: true },
    });
    if (!found) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
    const status = await inTx(this.deps.db, async (tx) => {
      await lockSummary(tx, found.productId);
      const review = await tx.review.findUnique({ where: { id }, select: { status: true } });
      if (!review) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
      await tx.review.delete({ where: { id } });
      await recomputeSummaryInTx(tx, found.productId);
      return review.status;
    });
    await this.record(subject, "review.delete", id, found.productId, { from: status });
  }
}
