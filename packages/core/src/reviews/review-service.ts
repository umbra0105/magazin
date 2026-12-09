import { Prisma } from "@ecom/db";
import { ValidationError } from "@ecom/shared";
import { z } from "zod";
import { inTx, type Db } from "../db-tx";
import type { SettingGroupValue } from "../settings/registry";
import {
  REVIEW_DISPLAY_CHOICES,
  REVIEW_RATING_MAX,
  REVIEW_RATING_MIN,
  REVIEW_TITLE_MAX,
  type ReviewDisplayChoice,
  type ReviewRejectionReason,
  type ReviewStatus,
} from "./constants";
import { ReviewError } from "./review-errors";
import { findVerifiedOrderId, listPurchasedProductIds } from "./review-eligibility";
import { lockSummary, recomputeSummaryInTx } from "./review-summary";
import { initialDisplayName, normalizeReviewText, reviewTextLength } from "./review-text";
import { transitionReviewInTx } from "./review-transition";

/**
 * Recenziile văzute de client (Faza 17b): scrie, editează, șterge și își citește DOAR recenziile proprii (IDOR: o recenzie a altui
 * client e «inexistentă»). Clientul nu poate trimite `isVerified`, `orderId`, `status` sau `reply`: nici nu intră în schema de
 * intrare, iar serverul le calculează. Limitele, dimensiunile și numele implicit vin din setări, nu din cod.
 */
export type ReviewSettings = SettingGroupValue<"reviews">;

export interface ReviewServiceDeps {
  db: Db;
  getSettings: () => Promise<ReviewSettings>;
  /** Textul «Anonim» (din mesajele aplicației). */
  anonymousLabel: string;
  now?: () => Date;
  /** După o scriere care schimbă ce e public (aprobată editată sau ștearsă): invalidarea cache-ului produsului. */
  onPublicChange?: (productId: string) => Promise<void> | void;
}

const inputSchema = z.object({
  productId: z.string().min(1).max(64),
  rating: z.number().int().min(REVIEW_RATING_MIN).max(REVIEW_RATING_MAX),
  title: z.string().max(2_000).optional(),
  body: z.string().max(20_000),
  displayChoice: z.enum(REVIEW_DISPLAY_CHOICES).optional(),
});

const editSchema = inputSchema.omit({ productId: true });

export type ReviewFieldError =
  "rating_invalid" | "body_too_short" | "body_too_long" | "title_too_long" | "product_missing";

/** Eroare de validare cu un cod pe câmp (formularul le traduce în mesaje în română). */
export class ReviewValidationError extends ValidationError {
  constructor(
    readonly fields: Partial<Record<"rating" | "title" | "body" | "productId", ReviewFieldError>>,
  ) {
    super("Recenzia are câmpuri invalide.", { fields });
  }
}

export interface OwnReview {
  id: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  rating: number;
  title: string | null;
  body: string;
  displayName: string;
  status: ReviewStatus;
  /** Doar la respinse; clientul îl vede în contul lui. */
  rejectionReason: ReviewRejectionReason | null;
  isVerified: boolean;
  /** Răspunsul magazinului, doar cât recenzia e aprobată. */
  reply: string | null;
  createdAt: Date;
  editedAt: Date | null;
}

export interface ReviewableProduct {
  productId: string;
  title: string;
  slug: string;
}

const DAY_MS = 86_400_000;

export class ReviewService {
  constructor(private readonly deps: ReviewServiceDeps) {}

  private get now(): Date {
    return (this.deps.now ?? (() => new Date()))();
  }

  /** Clientul poate scrie? Cont cu email verificat, neanonimizat. Altfel «nu poți», fără alte detalii. */
  private async assertCustomer(customerId: string): Promise<{ name: string }> {
    const user = await this.deps.db.user.findUnique({
      where: { id: customerId },
      select: { name: true, emailVerified: true, anonymizedAt: true },
    });
    if (!user || !user.emailVerified || user.anonymizedAt !== null) {
      throw new ReviewError("REVIEW_NOT_ELIGIBLE", "Contul nu poate scrie recenzii.");
    }
    return { name: user.name };
  }

  private parseText(
    settings: ReviewSettings,
    input: { rating: number; title?: string | undefined; body: string },
  ) {
    const title = normalizeReviewText(input.title ?? "", {
      multiline: false,
      maxLength: REVIEW_TITLE_MAX,
    });
    const body = normalizeReviewText(input.body, {
      multiline: true,
      // puțin peste limită: depășirea se raportează, nu se taie în tăcere
      maxLength: settings.bodyMaxLength + 1,
    });
    const length = reviewTextLength(body);
    const fields: ConstructorParameters<typeof ReviewValidationError>[0] = {};
    if (length < settings.bodyMinLength) fields.body = "body_too_short";
    else if (length > settings.bodyMaxLength) fields.body = "body_too_long";
    if (
      reviewTextLength(
        normalizeReviewText(input.title ?? "", { multiline: false, maxLength: 10_000 }),
      ) > REVIEW_TITLE_MAX
    ) {
      fields.title = "title_too_long";
    }
    if (Object.keys(fields).length > 0) throw new ReviewValidationError(fields);
    return { title: title === "" ? null : title, body, rating: input.rating };
  }

  private parseInput<T extends z.ZodType>(schema: T, raw: unknown): z.output<T> {
    const parsed = schema.safeParse(raw);
    if (parsed.success) return parsed.data;
    const fields: ConstructorParameters<typeof ReviewValidationError>[0] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "rating") fields.rating = "rating_invalid";
      else if (key === "body") fields.body = "body_too_long";
      else if (key === "title") fields.title = "title_too_long";
      else if (key === "productId") fields.productId = "product_missing";
    }
    throw new ReviewValidationError(
      Object.keys(fields).length > 0 ? fields : { productId: "product_missing" },
    );
  }

  private displayName(choice: ReviewDisplayChoice, fullName: string): string {
    if (choice === "anonymous") return this.deps.anonymousLabel;
    return initialDisplayName(fullName) ?? this.deps.anonymousLabel;
  }

  /** Câte trimiteri (recenzii noi și editări) a făcut clientul în ultimele 24 de ore. */
  private async submissionsToday(customerId: string): Promise<number> {
    const since = new Date(this.now.getTime() - DAY_MS);
    return this.deps.db.review.count({
      where: { customerId, OR: [{ createdAt: { gte: since } }, { editedAt: { gte: since } }] },
    });
  }

  /** Scrie o recenzie nouă; apare «În așteptare» și nu se vede public până la aprobare. */
  async submit(customerId: string, raw: unknown): Promise<{ id: string; isVerified: boolean }> {
    const settings = await this.deps.getSettings();
    const input = this.parseInput(inputSchema, raw);
    const text = this.parseText(settings, input);
    const customer = await this.assertCustomer(customerId);
    const product = await this.deps.db.product.findFirst({
      where: { id: input.productId, status: "active" },
      select: { id: true },
    });
    if (!product) throw new ReviewError("REVIEW_PRODUCT_NOT_FOUND", "Produsul nu există.");
    const existing = await this.deps.db.review.findUnique({
      where: { customerId_productId: { customerId, productId: product.id } },
      select: { id: true },
    });
    if (existing)
      throw new ReviewError(
        "REVIEW_ALREADY_EXISTS",
        "Ai scris deja o recenzie pentru acest produs.",
      );
    if ((await this.submissionsToday(customerId)) >= settings.maxPerCustomerPerDay) {
      throw new ReviewError("REVIEW_RATE_LIMITED", "Prea multe recenzii trimise azi.");
    }
    // insigna și comanda se calculează AICI, din comenzile contului; nimic din cerere nu le influențează
    const orderId = await findVerifiedOrderId(this.deps.db, customerId, product.id);
    const choice = input.displayChoice ?? settings.defaultDisplayName;
    try {
      const created = await this.deps.db.review.create({
        select: { id: true, isVerified: true },
        data: {
          productId: product.id,
          customerId,
          orderId,
          isVerified: orderId !== null,
          rating: text.rating,
          title: text.title,
          body: text.body,
          displayName: this.displayName(choice, customer.name),
        },
      });
      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ReviewError(
          "REVIEW_ALREADY_EXISTS",
          "Ai scris deja o recenzie pentru acest produs.",
        );
      }
      throw error;
    }
  }

  /**
   * Editează recenzia proprie. Orice modificare a uneia aprobate sau respinse o readuce «În așteptare» și o scoate imediat din
   * sumar și din vitrină. Răspunsul magazinului rămâne. Fără nicio schimbare reală, nu se întâmplă nimic.
   */
  async edit(
    customerId: string,
    reviewId: string,
    raw: unknown,
  ): Promise<{ id: string; status: ReviewStatus }> {
    const settings = await this.deps.getSettings();
    const input = this.parseInput(editSchema, raw);
    const text = this.parseText(settings, input);
    const customer = await this.assertCustomer(customerId);
    const found = await this.deps.db.review.findFirst({
      where: { id: reviewId, customerId },
      select: { productId: true },
    });
    if (!found) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
    if ((await this.submissionsToday(customerId)) >= settings.maxPerCustomerPerDay) {
      throw new ReviewError("REVIEW_RATE_LIMITED", "Prea multe recenzii trimise azi.");
    }
    const result = await inTx(this.deps.db, async (tx) => {
      await lockSummary(tx, found.productId);
      const review = await tx.review.findFirst({
        where: { id: reviewId, customerId },
        select: {
          id: true,
          status: true,
          rating: true,
          title: true,
          body: true,
          displayName: true,
        },
      });
      if (!review) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
      const choice =
        raw && typeof raw === "object" && "displayChoice" in raw ? input.displayChoice : undefined;
      const displayName = choice ? this.displayName(choice, customer.name) : review.displayName;
      const unchanged =
        review.rating === text.rating &&
        review.title === text.title &&
        review.body === text.body &&
        review.displayName === displayName;
      if (unchanged)
        return { id: review.id, status: review.status as ReviewStatus, touchedPublic: false };
      await tx.review.update({
        where: { id: review.id },
        data: {
          rating: text.rating,
          title: text.title,
          body: text.body,
          displayName,
          editedAt: this.now,
        },
      });
      if (review.status !== "pending") {
        await transitionReviewInTx(tx, {
          reviewId: review.id,
          to: "pending",
          actor: { kind: "customer" },
          now: this.now,
        });
      }
      return {
        id: review.id,
        status: "pending" as ReviewStatus,
        touchedPublic: review.status === "approved",
      };
    });
    if (result.touchedPublic) await this.deps.onPublicChange?.(found.productId);
    return { id: result.id, status: result.status };
  }

  /** Șterge recenzia proprie definitiv și reface sumarul. */
  async deleteOwn(customerId: string, reviewId: string): Promise<void> {
    const found = await this.deps.db.review.findFirst({
      where: { id: reviewId, customerId },
      select: { productId: true },
    });
    if (!found) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
    const wasApproved = await inTx(this.deps.db, async (tx) => {
      await lockSummary(tx, found.productId);
      const review = await tx.review.findFirst({
        where: { id: reviewId, customerId },
        select: { id: true, status: true },
      });
      if (!review) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
      await tx.review.delete({ where: { id: review.id } });
      await recomputeSummaryInTx(tx, found.productId);
      return review.status === "approved";
    });
    if (wasApproved) await this.deps.onPublicChange?.(found.productId);
  }

  /** Recenziile proprii, cele mai noi primele, cu starea și (la respinse) motivul. */
  async listOwn(customerId: string): Promise<OwnReview[]> {
    const rows = await this.deps.db.review.findMany({
      where: { customerId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
      select: {
        id: true,
        productId: true,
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
        product: { select: { title: true, slug: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      productId: row.productId,
      productTitle: row.product.title,
      productSlug: row.product.slug,
      rating: row.rating,
      title: row.title,
      body: row.body,
      displayName: row.displayName,
      status: row.status as ReviewStatus,
      rejectionReason: row.rejectionReason as ReviewRejectionReason | null,
      isVerified: row.isVerified,
      reply: row.status === "approved" ? row.reply : null,
      createdAt: row.createdAt,
      editedAt: row.editedAt,
    }));
  }

  /** O recenzie proprie, pentru formularul de editare (sau `null`). */
  async getOwn(customerId: string, reviewId: string): Promise<OwnReview | null> {
    return (await this.listOwn(customerId)).find((review) => review.id === reviewId) ?? null;
  }

  /** «De evaluat»: produse cumpărate și livrate, încă neevaluate, active, cele mai recente primele. */
  async listToReview(customerId: string, limit = 12): Promise<ReviewableProduct[]> {
    const purchased = await listPurchasedProductIds(this.deps.db, customerId);
    if (purchased.length === 0) return [];
    const reviewed = new Set(
      (
        await this.deps.db.review.findMany({
          where: { customerId, productId: { in: purchased } },
          select: { productId: true },
        })
      ).map((row) => row.productId),
    );
    const open = purchased.filter((id) => !reviewed.has(id));
    if (open.length === 0) return [];
    const products = await this.deps.db.product.findMany({
      where: { id: { in: open }, status: "active" },
      select: { id: true, title: true, slug: true },
    });
    const byId = new Map(products.map((product) => [product.id, product]));
    return open
      .flatMap((id) => {
        const product = byId.get(id);
        return product ? [{ productId: product.id, title: product.title, slug: product.slug }] : [];
      })
      .slice(0, limit);
  }

  /** Clientul poate scrie o recenzie pentru produs (cont verificat, produs activ, nescrisă încă)? Pentru butonul din pagină. */
  async canWrite(customerId: string, productId: string): Promise<"yes" | "already" | "no"> {
    try {
      await this.assertCustomer(customerId);
    } catch {
      return "no";
    }
    const product = await this.deps.db.product.findFirst({
      where: { id: productId, status: "active" },
      select: { id: true },
    });
    if (!product) return "no";
    const existing = await this.deps.db.review.findUnique({
      where: { customerId_productId: { customerId, productId } },
      select: { id: true },
    });
    return existing ? "already" : "yes";
  }
}
