import { Prisma } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { cmsPortfolioTextsRo } from "@ecom/shared/cms-texts-ro";
import { pluralRo } from "@ecom/shared/plural";
import { z } from "zod";
import { applyRedirectPlan, planSlugRedirects } from "../catalog/slug-redirect";
import { generateUniqueSlug, SLUG_MAX_LENGTH, SLUG_PATTERN } from "../catalog/slug";
import { CMS_TAG, HOME_PAGE_KEY } from "../cms/constants";
import { CmsError, cmsValidationError, type CmsIssue } from "../cms/errors";
import type { CmsDeps } from "../cms/page-service";
import { canonicalJson, parseInput } from "../cms/page-support";
import { inTx } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import {
  PORTFOLIO_ALT_MAX,
  PORTFOLIO_ANSWER_MAX,
  PORTFOLIO_CTA_MAX,
  PORTFOLIO_DURATION_MAX,
  PORTFOLIO_EQUIPMENT_ITEM_MAX,
  PORTFOLIO_EQUIPMENT_MAX,
  PORTFOLIO_FAQ_MAX,
  PORTFOLIO_GALLERY_MAX,
  PORTFOLIO_LOCALITY_MAX,
  PORTFOLIO_QUESTION_MAX,
  PORTFOLIO_RICH_FIELDS,
  PORTFOLIO_SEO_DESCRIPTION_MAX,
  PORTFOLIO_SEO_TITLE_MAX,
  PORTFOLIO_STEP_TEXT_MAX,
  PORTFOLIO_STEP_TITLE_MAX,
  PORTFOLIO_STEPS_MAX,
  PORTFOLIO_TITLE_MAX,
  PORTFOLIO_TYPE_NAME_MAX,
  type PortfolioRichField,
  type PortfolioStatus,
} from "./constants";
import {
  portfolioLinkProblem,
  readEquipment,
  readGallery,
  readQuestions,
  readSteps,
  sanitizePortfolioHtml,
  type PortfolioGalleryItem,
  type PortfolioQuestion,
  type PortfolioStep,
} from "./content";

/**
 * Lucrările din portofoliu și tipurile lor (mini-faza `lucrari`). Citirea cere `content.read`, orice scriere
 * `content.write`, verificate AICI. Textele bogate se curăță la scriere. Salvarea unei lucrări publicate se vede imediat;
 * o ciornă nu se vede public (cititorul din `public.ts` cere «published»). Jurnalul primește identificatori, stări și
 * numele câmpurilor schimbate, niciodată texte.
 */

export interface PortfolioListItem {
  id: string;
  title: string;
  slug: string;
  status: PortfolioStatus;
  typeId: string | null;
  typeName: string | null;
  locality: string | null;
  coverMediaId: string | null;
}

export interface PortfolioEditorData {
  id: string;
  title: string;
  slug: string;
  typeId: string | null;
  locality: string;
  coverMediaId: string | null;
  coverAlt: string;
  gallery: PortfolioGalleryItem[];
  clientRequest: string;
  steps: PortfolioStep[];
  equipment: string[];
  duration: string;
  suitedFor: string;
  costFactors: string;
  maintenance: string;
  faq: PortfolioQuestion[];
  beforeMediaId: string | null;
  beforeAlt: string;
  afterMediaId: string | null;
  afterAlt: string;
  servicePageId: string | null;
  ctaText: string;
  seoTitle: string;
  seoDescription: string;
  noindex: boolean;
  status: PortfolioStatus;
}

export interface PortfolioTypeItem {
  id: string;
  name: string;
  slug: string;
  workCount: number;
}

/** O pagină spre care poate trimite o lucrare. */
export interface PortfolioServicePage {
  id: string;
  title: string;
  published: boolean;
}

const SLUG_MESSAGE = "Adresa poate conține doar litere mici, cifre și cratime.";
const INVALID = "Valoare invalidă.";
const tooLong = (max: number) => `Cel mult ${max} de caractere.`;

const required = (max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .min(1, { error: message })
    .max(max, { error: tooLong(max) });
const plain = (max: number) =>
  z
    .string({ error: INVALID })
    .trim()
    .max(max, { error: tooLong(max) });
/** Gol sau doar spații = lipsă. */
const optional = (max: number) => plain(max).transform((value) => (value === "" ? null : value));
const slug = z
  .string({ error: SLUG_MESSAGE })
  .trim()
  .max(SLUG_MAX_LENGTH, { error: `Adresa are cel mult ${SLUG_MAX_LENGTH} de caractere.` })
  .regex(SLUG_PATTERN, { error: SLUG_MESSAGE });
const newSlug = z.union([z.literal(""), slug]).optional();
const reference = z.string({ error: INVALID }).min(1).max(40).nullable();
const title = required(PORTFOLIO_TITLE_MAX, "Titlul este obligatoriu.");
const rich = z.string({ error: INVALID });
const list = <T extends z.ZodType>(item: T, max: number, what: string) =>
  z.array(item, { error: INVALID }).max(max, { error: `Cel mult ${max} ${what}.` });

const createSchema = z.strictObject({ title, slug: newSlug });
const saveSchema = z.strictObject({
  title,
  slug,
  typeId: reference,
  locality: optional(PORTFOLIO_LOCALITY_MAX),
  coverMediaId: reference,
  coverAlt: plain(PORTFOLIO_ALT_MAX),
  gallery: list(
    z.strictObject({ mediaId: z.string().min(1).max(40), alt: plain(PORTFOLIO_ALT_MAX) }),
    PORTFOLIO_GALLERY_MAX,
    "de fotografii în galerie",
  ),
  clientRequest: rich,
  steps: list(
    z.strictObject({
      title: plain(PORTFOLIO_STEP_TITLE_MAX),
      text: plain(PORTFOLIO_STEP_TEXT_MAX),
    }),
    PORTFOLIO_STEPS_MAX,
    "de etape",
  ),
  equipment: list(plain(PORTFOLIO_EQUIPMENT_ITEM_MAX), PORTFOLIO_EQUIPMENT_MAX, "de echipamente"),
  duration: optional(PORTFOLIO_DURATION_MAX),
  suitedFor: rich,
  costFactors: rich,
  maintenance: rich,
  faq: list(
    z.strictObject({
      question: plain(PORTFOLIO_QUESTION_MAX),
      answer: plain(PORTFOLIO_ANSWER_MAX),
    }),
    PORTFOLIO_FAQ_MAX,
    "de întrebări",
  ),
  beforeMediaId: reference,
  beforeAlt: plain(PORTFOLIO_ALT_MAX),
  afterMediaId: reference,
  afterAlt: plain(PORTFOLIO_ALT_MAX),
  servicePageId: reference,
  ctaText: optional(PORTFOLIO_CTA_MAX),
  seoTitle: optional(PORTFOLIO_SEO_TITLE_MAX),
  seoDescription: optional(PORTFOLIO_SEO_DESCRIPTION_MAX),
  noindex: z.boolean({ error: INVALID }),
});
type SaveData = z.output<typeof saveSchema>;

const typeSchema = z.strictObject({
  name: required(PORTFOLIO_TYPE_NAME_MAX, "Numele este obligatoriu."),
});

/** Verificarea unei lucrări FĂRĂ scriere (pachetul de conținut o face înainte de a crea ceva). */
export function assertPortfolioWorkInput(input: unknown): void {
  const data = parseInput(saveSchema, input);
  const issues: CmsIssue[] = [];
  for (const field of PORTFOLIO_RICH_FIELDS) {
    const problem = portfolioLinkProblem(data[field]);
    if (problem) issues.push({ path: field, message: problem });
  }
  if (issues.length > 0) throw cmsValidationError(issues);
}

type WorkRow = Prisma.PortfolioWorkGetPayload<Record<string, never>>;
type Direction = "up" | "down";

/** Ordinea listelor de lucrări, aceeași în admin și în vitrină. */
export const PORTFOLIO_WORK_ORDER: Prisma.PortfolioWorkOrderByWithRelationInput[] = [
  { sortOrder: "asc" },
  { createdAt: "desc" },
  { id: "asc" },
];
export const PORTFOLIO_TYPE_ORDER: Prisma.PortfolioTypeOrderByWithRelationInput[] = [
  { sortOrder: "asc" },
  { name: "asc" },
  { id: "asc" },
];

const workNotFound = () => new CmsError("CMS_PORTFOLIO_WORK_NOT_FOUND", "Lucrarea nu există.");
const typeNotFound = () => new CmsError("CMS_PORTFOLIO_TYPE_NOT_FOUND", "Tipul nu există.");
const slugTaken = (value: string) =>
  new CmsError(
    "CMS_PORTFOLIO_SLUG_TAKEN",
    `Adresa «${value}» e deja folosită de altă lucrare. Alege altă adresă.`,
  );
const nameTaken = (value: string) =>
  new CmsError("CMS_PORTFOLIO_TYPE_NAME_TAKEN", `Există deja un tip cu numele «${value}».`);

const truncate = (value: string): string => value.slice(0, PORTFOLIO_ALT_MAX).trim();

export class PortfolioService {
  constructor(private readonly deps: CmsDeps) {}

  async list(
    subject: PermissionSubject | null,
    filter: { typeId?: string; q?: string } = {},
  ): Promise<PortfolioListItem[]> {
    assertCan(subject, "content.read");
    const q = filter.q?.trim().slice(0, 120);
    const rows = await this.deps.db.portfolioWork.findMany({
      where: {
        ...(filter.typeId && { typeId: filter.typeId }),
        ...(q && { title: { contains: q, mode: "insensitive" as const } }),
      },
      orderBy: PORTFOLIO_WORK_ORDER,
      take: 500,
      include: { type: { select: { name: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      slug: row.slug,
      status: row.status as PortfolioStatus,
      typeId: row.typeId,
      typeName: row.type?.name ?? null,
      locality: row.locality,
      coverMediaId: row.coverMediaId,
    }));
  }

  async get(subject: PermissionSubject | null, id: string): Promise<PortfolioEditorData> {
    assertCan(subject, "content.read");
    const row = await this.deps.db.portfolioWork.findUnique({ where: { id } });
    if (!row) throw workNotFound();
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      typeId: row.typeId,
      locality: row.locality ?? "",
      coverMediaId: row.coverMediaId,
      coverAlt: row.coverAlt ?? "",
      gallery: readGallery(row.gallery),
      clientRequest: row.clientRequest ?? "",
      steps: readSteps(row.steps),
      equipment: readEquipment(row.equipment),
      duration: row.duration ?? "",
      suitedFor: row.suitedFor ?? "",
      costFactors: row.costFactors ?? "",
      maintenance: row.maintenance ?? "",
      faq: readQuestions(row.faq),
      beforeMediaId: row.beforeMediaId,
      beforeAlt: row.beforeAlt ?? "",
      afterMediaId: row.afterMediaId,
      afterAlt: row.afterAlt ?? "",
      servicePageId: row.servicePageId,
      ctaText: row.ctaText ?? "",
      seoTitle: row.seoTitle ?? "",
      seoDescription: row.seoDescription ?? "",
      noindex: row.noindex,
      status: row.status as PortfolioStatus,
    };
  }

  async listServicePages(subject: PermissionSubject | null): Promise<PortfolioServicePage[]> {
    assertCan(subject, "content.read");
    const rows = await this.deps.db.page.findMany({
      where: { OR: [{ key: null }, { key: { not: HOME_PAGE_KEY } }] },
      orderBy: [{ title: "asc" }, { id: "asc" }],
      take: 500,
      select: { id: true, title: true, status: true },
    });
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      published: row.status === "published",
    }));
  }

  /** O lucrare nouă, ciornă, pusă prima în listă. */
  async create(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const data = parseInput(createSchema, input);
    const taken = async (value: string) =>
      (await this.deps.db.portfolioWork.findUnique({
        where: { slug: value },
        select: { id: true },
      })) !== null;
    if (data.slug && (await taken(data.slug))) throw slugTaken(data.slug);
    const address = data.slug || (await generateUniqueSlug(data.title, taken));
    const row = await this.uniqueSlug(address, () =>
      inTx(this.deps.db, async (tx) => {
        const first = await tx.portfolioWork.aggregate({ _min: { sortOrder: true } });
        const created = await tx.portfolioWork.create({
          data: {
            title: data.title,
            slug: address,
            authorId: subject.userId,
            sortOrder: (first._min.sortOrder ?? 1) - 1,
          },
          select: { id: true },
        });
        // adresa devine pagina lucrării noi: nu mai redirecționează nicăieri
        await applyRedirectPlan(tx, "portfolio", { add: [], reclaim: [address] });
        return created;
      }),
    );
    await this.record(subject, "cms.portfolio.work.create", "portfolio_work", row.id, {
      after: { status: "draft" },
    });
    await this.refresh();
    return row;
  }

  async save(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "content.write");
    const data = parseInput(saveSchema, input);
    const change = await this.uniqueSlug(data.slug, () =>
      inTx(this.deps.db, async (tx) => {
        const row = await this.lock(tx, id);
        const next = await this.prepare(tx, row, data);
        const changed = (Object.keys(next.values) as (keyof typeof next.values)[]).filter(
          (field) => canonicalJson(row[field]) !== canonicalJson(next.values[field]),
        );
        if (changed.length === 0) return null;
        if (next.values.slug !== row.slug) {
          const other = await tx.portfolioWork.findUnique({
            where: { slug: next.values.slug },
            select: { id: true },
          });
          if (other) throw slugTaken(next.values.slug);
          await applyRedirectPlan(
            tx,
            "portfolio",
            planSlugRedirects("portfolio", id, row.slug, next.values.slug),
          );
        }
        await tx.portfolioWork.update({ where: { id }, data: next.values });
        await this.syncMedia(tx, id, next.mediaIds);
        return { status: row.status, changed, mediaCount: next.mediaIds.length };
      }),
    );
    if (!change) return;
    await this.record(subject, "cms.portfolio.work.update", "portfolio_work", id, {
      after: change,
    });
    await this.refresh();
  }

  async publish(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const published = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      if (row.status === "published") return false;
      if (row.coverMediaId === null) {
        throw cmsValidationError([
          {
            path: "coverMediaId",
            message: "Alege întâi fotografia principală; fără ea lucrarea nu se poate publica.",
          },
        ]);
      }
      // textele se curăță din nou la publicare: nu avem încredere în ce e în bază
      const clean = Object.fromEntries(
        PORTFOLIO_RICH_FIELDS.map((field) => [field, sanitizePortfolioHtml(row[field])]),
      ) as Record<PortfolioRichField, string | null>;
      await tx.portfolioWork.update({
        where: { id },
        data: { ...clean, status: "published", publishedAt: this.now() },
      });
      return true;
    });
    if (!published) return;
    await this.record(subject, "cms.portfolio.work.publish", "portfolio_work", id, {
      before: { status: "draft" },
      after: { status: "published" },
    });
    await this.refresh();
  }

  /** «Retrage»: lucrarea redevine ciornă și dispare din vitrină. */
  async unpublish(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const changed = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      if (row.status === "draft") return false;
      await tx.portfolioWork.update({
        where: { id },
        data: { status: "draft", publishedAt: null },
      });
      return true;
    });
    if (!changed) return;
    await this.record(subject, "cms.portfolio.work.unpublish", "portfolio_work", id, {
      before: { status: "published" },
      after: { status: "draft" },
    });
    await this.refresh();
  }

  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const status = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      await tx.slugRedirect.deleteMany({ where: { kind: "portfolio", targetId: id } });
      await tx.portfolioWork.delete({ where: { id } });
      return row.status;
    });
    await this.record(subject, "cms.portfolio.work.delete", "portfolio_work", id, {
      before: { status },
    });
    await this.refresh();
  }

  async move(subject: PermissionSubject | null, id: string, direction: Direction): Promise<void> {
    assertCan(subject, "content.write");
    const position = await inTx(this.deps.db, async (tx) => {
      // toate blocate: două mutări simultane se fac pe rând
      await tx.$queryRaw`SELECT id FROM portfolio_work ORDER BY id FOR UPDATE`;
      const rows = await tx.portfolioWork.findMany({
        orderBy: PORTFOLIO_WORK_ORDER,
        select: { id: true, sortOrder: true },
      });
      const order = moved(
        rows.map((row) => row.id),
        id,
        direction,
        workNotFound,
      );
      if (!order) return null;
      const current = new Map(rows.map((row) => [row.id, row.sortOrder]));
      for (const [sortOrder, workId] of order.entries()) {
        if (current.get(workId) === sortOrder) continue;
        // ordinea nu e o modificare a lucrării: `updatedAt` (folosit în sitemap) rămâne
        await tx.$executeRaw`UPDATE portfolio_work SET "sortOrder" = ${sortOrder} WHERE id = ${workId}`;
      }
      return order.indexOf(id);
    });
    if (position === null) return;
    await this.record(subject, "cms.portfolio.work.move", "portfolio_work", id, {
      after: { position },
    });
    await this.refresh();
  }

  // ---------------------------------------------------------------- tipuri

  async listTypes(subject: PermissionSubject | null): Promise<PortfolioTypeItem[]> {
    assertCan(subject, "content.read");
    const rows = await this.deps.db.portfolioType.findMany({
      orderBy: PORTFOLIO_TYPE_ORDER,
      include: { _count: { select: { works: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      workCount: row._count.works,
    }));
  }

  async createType(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const { name } = parseInput(typeSchema, input);
    const taken = async (value: string) =>
      (await this.deps.db.portfolioType.findUnique({
        where: { slug: value },
        select: { id: true },
      })) !== null;
    await this.assertNameFree(name, null);
    const address = await generateUniqueSlug(name, taken);
    const last = await this.deps.db.portfolioType.aggregate({ _max: { sortOrder: true } });
    const row = await this.uniqueName(name, () =>
      this.deps.db.portfolioType.create({
        data: { name, slug: address, sortOrder: (last._max.sortOrder ?? -1) + 1 },
        select: { id: true },
      }),
    );
    await this.record(subject, "cms.portfolio.type.create", "portfolio_type", row.id, {});
    await this.refresh();
    return row;
  }

  /** Numele se schimbă; adresa din filtrul public rămâne aceeași. */
  async renameType(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "content.write");
    const { name } = parseInput(typeSchema, input);
    const row = await this.deps.db.portfolioType.findUnique({ where: { id } });
    if (!row) throw typeNotFound();
    if (row.name === name) return;
    await this.assertNameFree(name, id);
    await this.uniqueName(name, () =>
      this.deps.db.portfolioType.update({ where: { id }, data: { name } }),
    );
    await this.record(subject, "cms.portfolio.type.update", "portfolio_type", id, {
      after: { changed: ["name"] },
    });
    await this.refresh();
  }

  async moveType(
    subject: PermissionSubject | null,
    id: string,
    direction: Direction,
  ): Promise<void> {
    assertCan(subject, "content.write");
    const position = await inTx(this.deps.db, async (tx) => {
      await tx.$queryRaw`SELECT id FROM portfolio_type ORDER BY id FOR UPDATE`;
      const rows = await tx.portfolioType.findMany({
        orderBy: PORTFOLIO_TYPE_ORDER,
        select: { id: true },
      });
      const order = moved(
        rows.map((row) => row.id),
        id,
        direction,
        typeNotFound,
      );
      if (!order) return null;
      for (const [sortOrder, typeId] of order.entries()) {
        await tx.portfolioType.update({ where: { id: typeId }, data: { sortOrder } });
      }
      return order.indexOf(id);
    });
    if (position === null) return;
    await this.record(subject, "cms.portfolio.type.move", "portfolio_type", id, {
      after: { position },
    });
    await this.refresh();
  }

  async deleteType(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    try {
      await inTx(this.deps.db, async (tx) => {
        const row = await tx.portfolioType.findUnique({
          where: { id },
          include: { _count: { select: { works: true } } },
        });
        if (!row) throw typeNotFound();
        if (row._count.works > 0) {
          throw new CmsError(
            "CMS_PORTFOLIO_TYPE_IN_USE",
            `Tipul «${row.name}» nu se poate șterge: are ${pluralRo(row._count.works, "lucrare", "lucrări", "de lucrări")}. Schimbă întâi tipul lucrărilor.`,
          );
        }
        await tx.portfolioType.delete({ where: { id } });
      });
    } catch (error) {
      // o lucrare legată între numărare și ștergere: baza refuză (FK Restrict)
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new CmsError(
          "CMS_PORTFOLIO_TYPE_IN_USE",
          "Tipul e folosit de o lucrare și nu se poate șterge.",
        );
      }
      throw error;
    }
    await this.record(subject, "cms.portfolio.type.delete", "portfolio_type", id, {});
    await this.refresh();
  }

  // ---------------------------------------------------------------- interne

  /** Verificările care cer baza și forma finală a rândului: fotografii, tip, pagină, pereche, texte curățate. */
  private async prepare(tx: Prisma.TransactionClient, row: WorkRow, data: SaveData) {
    const issues: CmsIssue[] = [];
    const media: { mediaId: string; path: string }[] = [];
    if (data.coverMediaId) media.push({ mediaId: data.coverMediaId, path: "coverMediaId" });
    data.gallery.forEach((item, index) =>
      media.push({ mediaId: item.mediaId, path: `gallery.${index}.mediaId` }),
    );
    if (data.beforeMediaId) media.push({ mediaId: data.beforeMediaId, path: "beforeMediaId" });
    if (data.afterMediaId) media.push({ mediaId: data.afterMediaId, path: "afterMediaId" });
    const usable = new Set(
      media.length === 0
        ? []
        : (
            await tx.media.findMany({
              where: {
                id: { in: media.map((entry) => entry.mediaId) },
                mime: { startsWith: "image/" },
                status: { not: "failed" },
              },
              select: { id: true },
            })
          ).map((found) => found.id),
    );
    for (const entry of media) {
      if (!usable.has(entry.mediaId)) {
        issues.push({
          path: entry.path,
          message: "Imaginea aleasă nu mai există sau nu poate fi folosită.",
        });
      }
    }
    if (row.status === "published" && data.coverMediaId === null) {
      issues.push({
        path: "coverMediaId",
        message:
          "Lucrarea e publicată și are nevoie de fotografia principală. Alege alta sau retrage întâi lucrarea.",
      });
    }
    if ((data.beforeMediaId === null) !== (data.afterMediaId === null)) {
      issues.push(
        data.beforeMediaId === null
          ? {
              path: "beforeMediaId",
              message: "Alege și fotografia «înainte», sau scoate-o pe cea «după».",
            }
          : {
              path: "afterMediaId",
              message: "Alege și fotografia «după», sau scoate-o pe cea «înainte».",
            },
      );
    }
    if (data.typeId && (await tx.portfolioType.count({ where: { id: data.typeId } })) === 0) {
      issues.push({ path: "typeId", message: "Tipul ales nu mai există." });
    }
    if (data.servicePageId) {
      const page = await tx.page.findUnique({
        where: { id: data.servicePageId },
        select: { key: true },
      });
      if (!page || page.key === HOME_PAGE_KEY) {
        issues.push({ path: "servicePageId", message: "Pagina aleasă nu mai există." });
      }
    }
    data.steps.forEach((step, index) => {
      if (step.title === "" && step.text !== "") {
        issues.push({ path: `steps.${index}.title`, message: "Scrie titlul etapei." });
      }
    });
    data.faq.forEach((item, index) => {
      if (item.question === "" && item.answer !== "") {
        issues.push({ path: `faq.${index}.question`, message: "Scrie întrebarea." });
      }
      if (item.answer === "" && item.question !== "") {
        issues.push({ path: `faq.${index}.answer`, message: "Scrie răspunsul." });
      }
    });
    const texts = {} as Record<PortfolioRichField, string | null>;
    for (const field of PORTFOLIO_RICH_FIELDS) {
      const problem = portfolioLinkProblem(data[field]);
      if (problem) issues.push({ path: field, message: problem });
      else texts[field] = sanitizePortfolioHtml(data[field]);
    }
    if (issues.length > 0) throw cmsValidationError(issues);

    const pair = data.beforeMediaId !== null;
    const values = {
      title: data.title,
      slug: data.slug,
      typeId: data.typeId,
      locality: data.locality,
      coverMediaId: data.coverMediaId,
      coverAlt: data.coverMediaId === null ? null : data.coverAlt || truncate(data.title),
      gallery: data.gallery.map((item) => ({ mediaId: item.mediaId, alt: item.alt })),
      ...texts,
      // rândurile lăsate goale în editor nu se păstrează
      steps: data.steps.filter((step) => step.title !== ""),
      equipment: data.equipment.filter((item) => item !== ""),
      duration: data.duration,
      faq: data.faq.filter((item) => item.question !== ""),
      beforeMediaId: data.beforeMediaId,
      beforeAlt: pair
        ? data.beforeAlt || truncate(`${cmsPortfolioTextsRo.beforeAlt}: ${data.title}`)
        : null,
      afterMediaId: data.afterMediaId,
      afterAlt: pair
        ? data.afterAlt || truncate(`${cmsPortfolioTextsRo.afterAlt}: ${data.title}`)
        : null,
      servicePageId: data.servicePageId,
      ctaText: data.ctaText,
      seoTitle: data.seoTitle,
      seoDescription: data.seoDescription,
      noindex: data.noindex,
    };
    return { values, mediaIds: [...new Set(media.map((entry) => entry.mediaId))] };
  }

  /** Legăturile lucrării cu biblioteca media devin exact fotografiile ei (pe ele stă refuzul ștergerii). */
  private async syncMedia(
    tx: Prisma.TransactionClient,
    workId: string,
    mediaIds: readonly string[],
  ): Promise<void> {
    await tx.portfolioWorkMedia.deleteMany({
      where: { workId, ...(mediaIds.length > 0 && { mediaId: { notIn: [...mediaIds] } }) },
    });
    if (mediaIds.length > 0) {
      await tx.portfolioWorkMedia.createMany({
        data: mediaIds.map((mediaId) => ({ workId, mediaId })),
        skipDuplicates: true,
      });
    }
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private async lock(tx: Prisma.TransactionClient, id: string): Promise<WorkRow> {
    await tx.$queryRaw`SELECT id FROM portfolio_work WHERE id = ${id} FOR UPDATE`;
    const row = await tx.portfolioWork.findUnique({ where: { id } });
    if (!row) throw workNotFound();
    return row;
  }

  private async assertNameFree(name: string, exceptId: string | null): Promise<void> {
    const other = await this.deps.db.portfolioType.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        ...(exceptId && { id: { not: exceptId } }),
      },
      select: { id: true },
    });
    if (other) throw nameTaken(name);
  }

  /** Unicitatea impusă de bază (două cereri simultane) iese cu același mesaj ca verificarea de dinainte. */
  private uniqueSlug<T>(address: string, write: () => Promise<T>): Promise<T> {
    return onDuplicate(write, () => slugTaken(address));
  }

  private uniqueName<T>(name: string, write: () => Promise<T>): Promise<T> {
    return onDuplicate(write, () => nameTaken(name));
  }

  private record(
    subject: PermissionSubject,
    action: string,
    entity: "portfolio_work" | "portfolio_type",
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
      getLogger().warn({ err: error }, "invalidarea cache-ului lucrărilor a eșuat");
    }
  }
}

async function onDuplicate<T>(write: () => Promise<T>, taken: () => CmsError): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw taken();
    }
    throw error;
  }
}

/** Ordinea după mutarea lui `id` cu un loc, sau `null` când e deja la capăt. */
function moved(
  order: string[],
  id: string,
  direction: Direction,
  missing: () => CmsError,
): string[] | null {
  const from = order.indexOf(id);
  if (from < 0) throw missing();
  const to = from + (direction === "up" ? -1 : 1);
  if (to < 0 || to >= order.length) return null;
  order.splice(from, 1);
  order.splice(to, 0, id);
  return order;
}
