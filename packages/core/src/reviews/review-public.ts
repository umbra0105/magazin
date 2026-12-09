import type { Db } from "../db-tx";
import type { ReviewSort } from "./constants";
import { readSummary, type ReviewSummary } from "./review-summary";

/**
 * Ce vede vizitatorul: DOAR recenziile aprobate, doar câmpurile de mai jos. Nu există aici `customerId`, `orderId`, emailul,
 * numele întreg, starea sau motivul respingerii. Răspunsul magazinului apare doar la recenziile aprobate (altele nu sunt citite).
 */
export interface PublicReview {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  displayName: string;
  isVerified: boolean;
  createdAt: Date;
  reply: { text: string; at: Date } | null;
}

export interface PublicReviewPage {
  items: PublicReview[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  summary: ReviewSummary;
}

const ORDER = {
  newest: [{ createdAt: "desc" }],
  best: [{ rating: "desc" }, { createdAt: "desc" }],
  worst: [{ rating: "asc" }, { createdAt: "desc" }],
} as const satisfies Record<ReviewSort, readonly object[]>;

export async function listPublicReviews(
  db: Db,
  productId: string,
  options: { sort: ReviewSort; page: number; pageSize: number },
): Promise<PublicReviewPage> {
  const pageSize = Math.max(1, Math.floor(options.pageSize));
  const where = { productId, status: "approved" } as const;
  const [summary, total] = await Promise.all([
    readSummary(db, productId),
    db.review.count({ where }),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(options.page)), pageCount);
  const rows = await db.review.findMany({
    where,
    orderBy: [...ORDER[options.sort], { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      rating: true,
      title: true,
      body: true,
      displayName: true,
      isVerified: true,
      createdAt: true,
      reply: true,
      repliedAt: true,
    },
  });
  return {
    items: rows.map((row) => ({
      id: row.id,
      rating: row.rating,
      title: row.title,
      body: row.body,
      displayName: row.displayName,
      isVerified: row.isVerified,
      createdAt: row.createdAt,
      reply:
        row.reply !== null && row.repliedAt !== null
          ? { text: row.reply, at: row.repliedAt }
          : null,
    })),
    total,
    page,
    pageSize,
    pageCount,
    summary,
  };
}
