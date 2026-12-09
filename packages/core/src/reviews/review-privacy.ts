import type { Db } from "../db-tx";

/**
 * Recenziile și datele personale ale clientului (Faza 17b): exportul contului și preferința «Nu mai primi cereri de recenzie».
 * Exportul alege câmpurile EXPLICIT (lista albă): fără id-ul clientului, fără id-ul comenzii, fără id-ul celui care a moderat.
 */
export interface ReviewExport {
  reviews: {
    product: string;
    rating: number;
    title: string | null;
    body: string;
    displayName: string;
    status: string;
    rejectionReason: string | null;
    verifiedPurchase: boolean;
    reply: string | null;
    createdAt: string;
    editedAt: string | null;
  }[];
  reviewRequestsOptedOut: boolean;
}

/** Recenziile clientului și preferința lui; `null` dacă nu are nici recenzii, nici dezabonare (exportul nu arată o secțiune goală). */
export async function buildReviewExport(db: Db, customerId: string): Promise<ReviewExport | null> {
  const [rows, optOut] = await Promise.all([
    db.review.findMany({
      where: { customerId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        rating: true,
        title: true,
        body: true,
        displayName: true,
        status: true,
        rejectionReason: true,
        isVerified: true,
        reply: true,
        createdAt: true,
        editedAt: true,
        product: { select: { title: true } },
      },
    }),
    db.reviewRequestOptOut.findUnique({ where: { customerId }, select: { id: true } }),
  ]);
  if (rows.length === 0 && !optOut) return null;
  return {
    reviews: rows.map((row) => ({
      product: row.product.title,
      rating: row.rating,
      title: row.title,
      body: row.body,
      displayName: row.displayName,
      status: row.status,
      rejectionReason: row.rejectionReason,
      verifiedPurchase: row.isVerified,
      reply: row.reply,
      createdAt: row.createdAt.toISOString(),
      editedAt: row.editedAt?.toISOString() ?? null,
    })),
    reviewRequestsOptedOut: optOut !== null,
  };
}

export async function isReviewRequestOptedOut(db: Db, customerId: string): Promise<boolean> {
  return (
    (await db.reviewRequestOptOut.findUnique({ where: { customerId }, select: { id: true } })) !==
    null
  );
}

/** Pornește sau oprește cererile de recenzie pentru client (idempotent, sigur la apeluri simultane). */
export async function setReviewRequestOptOut(
  db: Db,
  customerId: string,
  optedOut: boolean,
): Promise<void> {
  if (optedOut) {
    await db.reviewRequestOptOut.upsert({
      where: { customerId },
      create: { customerId },
      update: {},
    });
  } else {
    await db.reviewRequestOptOut.deleteMany({ where: { customerId } });
  }
}
