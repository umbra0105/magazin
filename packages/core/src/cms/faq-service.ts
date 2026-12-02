import type { Prisma } from "@ecom/db";
import { getLogger, ValidationError } from "@ecom/shared";
import { z } from "zod";
import { inTx } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { sanitizeBlockHtml } from "./blocks/content";
import { hasForbiddenLink } from "./blocks/rich-links";
import { CMS_TAG, FAQ_CATEGORY_NAME_MAX, FAQ_QUESTION_MAX } from "./constants";
import { CmsError, cmsValidationError, type CmsIssue } from "./errors";
import { LINK_MESSAGE } from "./links";
import type { CmsDeps } from "./page-service";
import { parseInput } from "./page-support";

/**
 * Întrebările frecvente (Faza 16c). Citirea cere `content.read`, orice scriere `content.write`, verificate AICI. Răspunsul
 * trece prin aceeași curățare ca blocul «Text liber» (fără imagini, legături doar https sau interne). Jurnalul primește
 * identificatori și stări, niciodată texte.
 */

export type FaqStatus = "draft" | "published";

export interface FaqOverview {
  groups: {
    id: string | null;
    name: string | null;
    items: { id: string; question: string; status: FaqStatus }[];
  }[];
}

export interface FaqEditorData {
  id: string;
  question: string;
  answer: string;
  categoryId: string | null;
  status: FaqStatus;
}

type Direction = "up" | "down";

const required = (max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .min(1, { error: message })
    .max(max, { error: `Cel mult ${max} de caractere.` });

const faqSchema = z.strictObject({
  question: required(FAQ_QUESTION_MAX, "Întrebarea este obligatorie."),
  answer: z.string({ error: "Scrie răspunsul." }),
  categoryId: z.string({ error: "Valoare invalidă." }).min(1).max(40).nullable(),
  status: z.enum(["draft", "published"], { error: "Alege starea." }),
});
const categorySchema = z.strictObject({
  name: required(FAQ_CATEGORY_NAME_MAX, "Numele este obligatoriu."),
});

const notFound = () => new CmsError("CMS_FAQ_NOT_FOUND", "Întrebarea nu există.");
const categoryNotFound = () => new CmsError("CMS_FAQ_CATEGORY_NOT_FOUND", "Categoria nu există.");

/** Răspunsul curățat; o legătură nepermisă sau un text gol refuză salvarea, cu mesajul la câmp. */
function cleanAnswer(html: string): string {
  const problem = (message: string) => cmsValidationError([{ path: "answer", message }]);
  try {
    if (hasForbiddenLink(html)) throw problem(LINK_MESSAGE);
    const clean = sanitizeBlockHtml(html);
    if (clean === "") throw problem("Scrie răspunsul.");
    return clean;
  } catch (error) {
    if (error instanceof ValidationError && !(error.details as { issues?: unknown })?.issues) {
      throw problem(error.message);
    }
    throw error;
  }
}

/** Lista cu elementul mutat cu un loc, sau `null` când e deja la capăt. */
function moved(order: readonly string[], id: string, direction: Direction): string[] | null {
  const from = order.indexOf(id);
  const to = from + (direction === "up" ? -1 : 1);
  if (from < 0 || to < 0 || to >= order.length) return null;
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

const CATEGORY_ORDER = [
  { sortOrder: "asc" },
  { name: "asc" },
  { id: "asc" },
] satisfies Prisma.FaqCategoryOrderByWithRelationInput[];
const FAQ_ORDER = [
  { position: "asc" },
  { createdAt: "asc" },
  { id: "asc" },
] satisfies Prisma.FaqOrderByWithRelationInput[];

export class FaqService {
  constructor(private readonly deps: CmsDeps) {}

  /** Toate întrebările pe categorii (și cele goale), cu «fără categorie» la urmă, dacă are întrebări. */
  async overview(subject: PermissionSubject | null): Promise<FaqOverview> {
    assertCan(subject, "content.read");
    const [categories, rows] = await Promise.all([
      this.deps.db.faqCategory.findMany({ orderBy: CATEGORY_ORDER }),
      this.deps.db.faq.findMany({
        orderBy: FAQ_ORDER,
        select: { id: true, categoryId: true, question: true, status: true },
      }),
    ]);
    const itemsOf = (categoryId: string | null) =>
      rows
        .filter((row) => row.categoryId === categoryId)
        .map((row) => ({ id: row.id, question: row.question, status: row.status as FaqStatus }));
    const loose = itemsOf(null);
    return {
      groups: [
        ...categories.map((c) => ({ id: c.id, name: c.name, items: itemsOf(c.id) })),
        ...(loose.length > 0 ? [{ id: null, name: null, items: loose }] : []),
      ],
    };
  }

  async get(subject: PermissionSubject | null, id: string): Promise<FaqEditorData> {
    assertCan(subject, "content.read");
    const row = await this.deps.db.faq.findUnique({ where: { id } });
    if (!row) throw notFound();
    return {
      id: row.id,
      question: row.question,
      answer: row.answer,
      categoryId: row.categoryId,
      status: row.status as FaqStatus,
    };
  }

  async create(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const data = this.parse(input);
    const row = await inTx(this.deps.db, async (tx) => {
      await this.assertCategory(tx, data.categoryId);
      return tx.faq.create({
        data: { ...data, position: await this.nextPosition(tx, data.categoryId) },
        select: { id: true },
      });
    });
    await this.record(subject, "cms.faq.create", "faq", row.id, { after: { status: data.status } });
    await this.refresh();
    return row;
  }

  async update(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "content.write");
    const data = this.parse(input);
    const change = await inTx(this.deps.db, async (tx) => {
      await tx.$queryRaw`SELECT id FROM faq WHERE id = ${id} FOR UPDATE`;
      const row = await tx.faq.findUnique({ where: { id } });
      if (!row) throw notFound();
      const changed = (["question", "answer", "categoryId", "status"] as const).filter(
        (field) => row[field] !== data[field],
      );
      if (changed.length === 0) return null;
      await this.assertCategory(tx, data.categoryId);
      await tx.faq.update({
        where: { id },
        data: {
          ...data,
          // mutată în altă categorie: merge la capătul ei
          ...(row.categoryId !== data.categoryId && {
            position: await this.nextPosition(tx, data.categoryId),
          }),
        },
      });
      return { before: { status: row.status }, after: { status: data.status, changed } };
    });
    if (!change) return;
    await this.record(subject, "cms.faq.update", "faq", id, change);
    await this.refresh();
  }

  /** «Mută sus / jos» în categoria ei. */
  async move(subject: PermissionSubject | null, id: string, direction: Direction): Promise<void> {
    assertCan(subject, "content.write");
    const done = await inTx(this.deps.db, async (tx) => {
      const row = await tx.faq.findUnique({ where: { id }, select: { categoryId: true } });
      if (!row) throw notFound();
      await tx.$queryRaw`SELECT id FROM faq WHERE "categoryId" IS NOT DISTINCT FROM ${row.categoryId} ORDER BY id FOR UPDATE`;
      const rows = await tx.faq.findMany({
        where: { categoryId: row.categoryId },
        orderBy: FAQ_ORDER,
        select: { id: true },
      });
      const next = moved(
        rows.map((r) => r.id),
        id,
        direction,
      );
      if (!next) return false;
      for (const [position, faqId] of next.entries()) {
        await tx.faq.update({ where: { id: faqId }, data: { position } });
      }
      return true;
    });
    if (!done) return;
    await this.record(subject, "cms.faq.move", "faq", id, { after: { direction } });
    await this.refresh();
  }

  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const removed = await this.deps.db.faq.deleteMany({ where: { id } });
    if (removed.count === 0) throw notFound();
    await this.record(subject, "cms.faq.delete", "faq", id, {});
    await this.refresh();
  }

  async createCategory(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const { name } = parseInput(categorySchema, input);
    const last = await this.deps.db.faqCategory.aggregate({ _max: { sortOrder: true } });
    const row = await this.deps.db.faqCategory.create({
      data: { name, sortOrder: (last._max.sortOrder ?? -1) + 1 },
      select: { id: true },
    });
    await this.record(subject, "cms.faq.categories.create", "faq_category", row.id, {});
    await this.refresh();
    return row;
  }

  async renameCategory(
    subject: PermissionSubject | null,
    id: string,
    input: unknown,
  ): Promise<void> {
    assertCan(subject, "content.write");
    const { name } = parseInput(categorySchema, input);
    const changed = await this.deps.db.faqCategory.updateMany({ where: { id }, data: { name } });
    if (changed.count === 0) throw categoryNotFound();
    await this.record(subject, "cms.faq.categories.update", "faq_category", id, {});
    await this.refresh();
  }

  async moveCategory(
    subject: PermissionSubject | null,
    id: string,
    direction: Direction,
  ): Promise<void> {
    assertCan(subject, "content.write");
    const done = await inTx(this.deps.db, async (tx) => {
      await tx.$queryRaw`SELECT id FROM faq_category ORDER BY id FOR UPDATE`;
      const rows = await tx.faqCategory.findMany({
        orderBy: CATEGORY_ORDER,
        select: { id: true },
      });
      const order = rows.map((r) => r.id);
      if (!order.includes(id)) throw categoryNotFound();
      const next = moved(order, id, direction);
      if (!next) return false;
      for (const [sortOrder, categoryId] of next.entries()) {
        await tx.faqCategory.update({ where: { id: categoryId }, data: { sortOrder } });
      }
      return true;
    });
    if (!done) return;
    await this.record(subject, "cms.faq.categories.move", "faq_category", id, {
      after: { direction },
    });
    await this.refresh();
  }

  /** Întrebările categoriei rămân, la «fără categorie». */
  async deleteCategory(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const questions = await inTx(this.deps.db, async (tx) => {
      const count = await tx.faq.count({ where: { categoryId: id } });
      const removed = await tx.faqCategory.deleteMany({ where: { id } });
      if (removed.count === 0) throw categoryNotFound();
      return count;
    });
    await this.record(subject, "cms.faq.categories.delete", "faq_category", id, {
      before: { questions },
    });
    await this.refresh();
  }

  // ---------------------------------------------------------------- interne

  private parse(input: unknown) {
    const data = parseInput(faqSchema, input);
    return { ...data, answer: cleanAnswer(data.answer) };
  }

  private async assertCategory(
    tx: Prisma.TransactionClient,
    categoryId: string | null,
  ): Promise<void> {
    if (categoryId === null) return;
    if ((await tx.faqCategory.count({ where: { id: categoryId } })) === 0) {
      const issue: CmsIssue = { path: "categoryId", message: "Categoria aleasă nu mai există." };
      throw cmsValidationError([issue]);
    }
  }

  private async nextPosition(
    tx: Prisma.TransactionClient,
    categoryId: string | null,
  ): Promise<number> {
    const last = await tx.faq.aggregate({ where: { categoryId }, _max: { position: true } });
    return (last._max.position ?? -1) + 1;
  }

  private record(
    subject: PermissionSubject,
    action: string,
    entity: "faq" | "faq_category",
    id: string,
    data: { before?: unknown; after?: unknown },
  ): Promise<void> {
    return this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity,
      entityId: id,
      ...data,
    });
  }

  private async refresh(): Promise<void> {
    try {
      await this.deps.invalidate?.([CMS_TAG]);
    } catch (error) {
      // scrierea e deja făcută; paginile au și un timp de reîmprospătare propriu
      getLogger().warn({ err: error }, "invalidarea cache-ului întrebărilor a eșuat");
    }
  }
}
