import { Prisma } from "@ecom/db";
import { cmsHomeTextsRo } from "@ecom/shared/cms-texts-ro";
import { getLogger } from "@ecom/shared";
import type { AuditService } from "../audit/audit-service";
import { inTx, type Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import {
  blockMediaIds,
  normalizeBlocks,
  parseStoredBlocks,
  type SkippedBlock,
} from "./blocks/content";
import type { Block } from "./blocks/definitions";
import {
  CMS_TAG,
  HOME_PAGE_KEY,
  placementOf,
  type PagePlacement,
  type PageStatus,
} from "./constants";
import {
  readContentProducts,
  searchContentProducts,
  type ContentProductOption,
} from "./content-products";
import { defaultHomeBlocks } from "./defaults";
import { CmsError, cmsValidationError } from "./errors";
import { assertPageSlug } from "./page-slug";
import {
  assertMediaUsable,
  canonicalJson,
  applyTemplateSchema,
  createPageSchema,
  draftSchema,
  pageStamp,
  parseInput,
  restoreSchema,
  saveBlocksSchema,
  stampSchema,
  syncPageMedia,
} from "./page-support";
import {
  deleteRevisions,
  hasRevisions,
  listRevisions,
  readRevision,
  recordRevision,
  unusableMedia,
  withoutMedia,
  type PageSnapshot,
} from "./revisions";
import { readEditorOptions, type PageEditorOptions } from "./editor-options";
import { instantiateTemplate, type StoreIdentity } from "./templates/registry";

/**
 * Paginile de conținut (Faza 16a). Citirea cere `content.read`, orice scriere cere `content.write`, verificate AICI. Ciorna
 * (titlu, adresă, SEO, blocuri) și varianta publicată sunt copii separate: doar «Publică» le copiază, doar «Retrage» le
 * golește. Fiecare scriere intră în jurnalul de audit cu identificatori, tipuri de blocuri și numere, niciodată cu conținutul.
 *
 * Editări simultane: `get` întoarce amprenta ciornei (`stamp`); cine scrie o dă înapoi (`baseStamp`), iar dacă între timp
 * pagina s-a schimbat în alt loc, scrierea se refuză (`CMS_DRAFT_CONFLICT`) în loc să suprascrie pe tăcute.
 * Fiecare publicare lasă o variantă (ultimele 20), din care ciorna se poate reface.
 */

export interface CmsDeps {
  db: Db;
  audit: AuditService;
  /** Invalidare de cache (în aplicație: `revalidateTag`); un eșec nu anulează scrierea. */
  invalidate?: (tags: readonly string[]) => Promise<void> | void;
  now?: () => Date;
}

export interface PageDeps extends CmsDeps {
  /** Numele magazinului și sloganul din setări, copiate în blocurile unui șablon la aplicare. */
  identity: () => Promise<StoreIdentity>;
}

export interface PageListItem {
  id: string;
  key: string | null;
  title: string;
  slug: string | null;
  status: PageStatus;
  publishedSlug: string | null;
  hasUnpublishedChanges: boolean;
  updatedAt: Date;
  /** Locul din magazin al paginii (ciornă), dacă nu stă la adresa ei. */
  placement: PagePlacement | null;
}

export interface PageEditorData extends PageListItem {
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  blocks: Block[];
  /** Blocuri din ciornă care nu se mai pot citi (nu ajung în pagină și se pierd la următoarea salvare). */
  skipped: SkippedBlock[];
  publishedAt: Date | null;
  /** Locul variantei publicate. */
  publishedPlacement: PagePlacement | null;
  /** Amprenta ciornei, de dat înapoi la scriere (`baseStamp`). */
  stamp: string;
}

export interface DraftStamp {
  stamp: string;
}

export interface PageRevision {
  number: number;
  publishedAt: Date;
  author: string | null;
  title: string;
  blockCount: number;
  /** varianta pe care o văd vizitatorii acum */
  current: boolean;
  /** fotografii din această variantă care nu mai există */
  missing: string[];
}

export interface RestoredRevision extends DraftStamp {
  missing: { blockType: string; filename: string }[];
  /** secțiuni din varianta veche care nu se mai pot citi */
  skipped: number;
}

type PageRow = Prisma.PageGetPayload<Record<string, never>>;

const notFound = () => new CmsError("CMS_PAGE_NOT_FOUND", "Pagina nu există.");
const conflict = () =>
  new CmsError(
    "CMS_DRAFT_CONFLICT",
    "Pagina a fost schimbată între timp în alt loc (altă fereastră sau altă persoană). Ce ai schimbat acum nu a fost salvat. Reîncarcă pagina ca să vezi varianta nouă.",
  );

/** Refuză o scriere pornită de la o ciornă mai veche decât cea din bază. */
function assertFresh(row: PageRow, baseStamp: string | undefined): void {
  if (baseStamp !== undefined && baseStamp !== pageStamp(row)) throw conflict();
}

/** Ce se păstrează dintr-o variantă publicată. */
const publishedSnapshot = (row: PageRow): Omit<PageSnapshot, "media"> => ({
  title: row.publishedTitle ?? row.title,
  slug: row.publishedSlug,
  seoTitle: row.publishedSeoTitle,
  seoDescription: row.publishedSeoDescription,
  noindex: row.publishedNoindex ?? false,
  placement: row.publishedPlacement,
  blocks: Array.isArray(row.publishedContent) ? row.publishedContent : [],
});
const homeProtected = (what: string) =>
  new CmsError("CMS_HOME_PROTECTED", `Pagina de start nu se poate ${what}.`);

function hasUnpublishedChanges(row: PageRow): boolean {
  if (row.status !== "published") return false;
  return (
    row.title !== row.publishedTitle ||
    row.slug !== row.publishedSlug ||
    row.seoTitle !== row.publishedSeoTitle ||
    row.seoDescription !== row.publishedSeoDescription ||
    row.noindex !== row.publishedNoindex ||
    row.placement !== row.publishedPlacement ||
    canonicalJson(row.draftContent) !== canonicalJson(row.publishedContent)
  );
}

function listItem(row: PageRow): PageListItem {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    slug: row.slug,
    status: row.status as PageStatus,
    publishedSlug: row.publishedSlug,
    hasUnpublishedChanges: hasUnpublishedChanges(row),
    updatedAt: row.updatedAt,
    placement: placementOf(row.placement),
  };
}

/** Ce spune jurnalul despre conținut: tipurile blocurilor și numerele, nu textele. */
function contentAudit(blocks: readonly Block[]) {
  return {
    blockTypes: blocks.map((block) => block.type),
    blockCount: blocks.length,
    mediaCount: blockMediaIds(blocks).length,
  };
}

export class PageService {
  constructor(private readonly deps: PageDeps) {}

  async list(subject: PermissionSubject | null): Promise<PageListItem[]> {
    assertCan(subject, "content.read");
    const rows = await this.deps.db.page.findMany({
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    });
    // pagina de start prima, restul după ultima modificare
    return [
      ...rows.filter((r) => r.key === HOME_PAGE_KEY),
      ...rows.filter((r) => r.key !== HOME_PAGE_KEY),
    ].map(listItem);
  }

  async get(subject: PermissionSubject | null, id: string): Promise<PageEditorData> {
    assertCan(subject, "content.read");
    const row = await this.deps.db.page.findUnique({ where: { id } });
    if (!row) throw notFound();
    const { blocks, skipped } = parseStoredBlocks(row.draftContent);
    return {
      ...listItem(row),
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      noindex: row.noindex,
      blocks,
      skipped,
      publishedAt: row.publishedAt,
      publishedPlacement: placementOf(row.publishedPlacement),
      stamp: pageStamp(row),
    };
  }

  /** Listele din care se aleg categoriile, mărcile și colecțiile blocurilor (doar nume și adrese). */
  async editorOptions(subject: PermissionSubject | null): Promise<PageEditorOptions> {
    assertCan(subject, "content.read");
    return readEditorOptions(this.deps.db);
  }

  /** Căutarea produselor de pus într-un bloc: unealtă de editare, deci cere `content.write`. */
  async searchProducts(
    subject: PermissionSubject | null,
    query: string,
  ): Promise<ContentProductOption[]> {
    assertCan(subject, "content.write");
    return searchContentProducts(this.deps.db, query);
  }

  /** Numele și SKU-ul produselor deja alese într-un bloc. */
  async chosenProducts(
    subject: PermissionSubject | null,
    ids: readonly string[],
  ): Promise<ContentProductOption[]> {
    assertCan(subject, "content.read");
    return readContentProducts(this.deps.db, ids);
  }

  async create(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const data = parseInput(createPageSchema, input);
    const slug = assertPageSlug(data.slug);
    const templateId = data.templateId || null;
    const blocks = templateId ? await this.templateBlocks(templateId) : [];
    const row = await this.unique(() =>
      inTx(this.deps.db, async (tx) => {
        await this.assertSlugFree(tx, slug, null);
        return tx.page.create({
          data: {
            title: data.title,
            slug,
            authorId: subject.userId,
            draftContent: blocks as unknown as Prisma.InputJsonValue,
          },
        });
      }),
    );
    await this.record(subject, "cms.page.create", row.id, {
      after: { status: row.status, ...contentAudit(blocks) },
    });
    if (templateId) await this.recordTemplate(subject, row.id, templateId, 0);
    return { id: row.id };
  }

  /**
   * Înlocuiește blocurile CIORNEI cu o copie a șablonului (identificatori noi). Varianta publicată, titlul, adresa și SEO nu
   * se ating; vizitatorii nu văd nimic până la «Publică».
   */
  async applyTemplate(
    subject: PermissionSubject | null,
    id: string,
    input: unknown,
  ): Promise<{ blocks: Block[] } & DraftStamp> {
    assertCan(subject, "content.write");
    const { templateId, baseStamp } = parseInput(applyTemplateSchema, input);
    const blocks = await this.templateBlocks(templateId);
    const done = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      assertFresh(row, baseStamp);
      const next = await tx.page.update({
        where: { id },
        data: { draftContent: blocks as unknown as Prisma.InputJsonValue },
      });
      await syncPageMedia(tx, id);
      return {
        replaced: Array.isArray(row.draftContent) ? row.draftContent.length : 0,
        stamp: pageStamp(next),
      };
    });
    await this.recordTemplate(subject, id, templateId, done.replaced);
    return { blocks, stamp: done.stamp };
  }

  /** Pagina de start pe o instalare fără seed: se creează publicată cu compoziția pe care vizitatorul o vede deja. */
  async createHome(subject: PermissionSubject | null): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const existing = await this.deps.db.page.findUnique({
      where: { key: HOME_PAGE_KEY },
      select: { id: true },
    });
    if (existing) return existing;
    const blocks = defaultHomeBlocks();
    const content = blocks as unknown as Prisma.InputJsonValue;
    const row = await this.unique(() =>
      inTx(this.deps.db, async (tx) => {
        const created = await tx.page.create({
          data: {
            key: HOME_PAGE_KEY,
            title: cmsHomeTextsRo.pageTitle,
            draftContent: content,
            status: "published",
            publishedContent: content,
            publishedTitle: cmsHomeTextsRo.pageTitle,
            publishedNoindex: false,
            publishedAt: this.now(),
            authorId: subject.userId,
          },
        });
        await recordRevision(tx, created.id, publishedSnapshot(created), {
          authorId: subject.userId,
          publishedAt: this.now(),
        });
        return created;
      }),
    );
    await this.record(subject, "cms.page.create", row.id, {
      after: { key: HOME_PAGE_KEY, status: row.status, ...contentAudit(blocks) },
    });
    await this.refresh();
    return { id: row.id };
  }

  /** Salvează ciorna. Ce văd vizitatorii nu se schimbă. */
  async saveDraft(
    subject: PermissionSubject | null,
    id: string,
    input: unknown,
  ): Promise<DraftStamp> {
    assertCan(subject, "content.write");
    const data = parseInput(draftSchema, input);
    const blocks = normalizeBlocks(data.blocks);
    const change = await this.unique(() =>
      inTx(this.deps.db, async (tx) => {
        const row = await this.lock(tx, id);
        let slug: string | null = null;
        if (row.key === null) {
          slug = assertPageSlug(data.slug ?? "");
          if (slug !== row.slug) await this.assertSlugFree(tx, slug, id);
        }
        await assertMediaUsable(tx, blocks);
        const placement =
          data.placement === undefined ? placementOf(row.placement) : data.placement;
        if (placement !== null) {
          if (row.key !== null) throw homeProtected("muta pe altă pagină a magazinului");
          if (placement !== row.placement) await this.assertPlacementFree(tx, placement, id);
        }
        const before = parseStoredBlocks(row.draftContent).blocks;
        const changed = [
          ...(data.title !== row.title ? ["title"] : []),
          ...(slug !== row.slug ? ["slug"] : []),
          ...(data.seoTitle !== row.seoTitle || data.seoDescription !== row.seoDescription
            ? ["seo"]
            : []),
          ...(data.noindex !== row.noindex ? ["noindex"] : []),
          ...(placement !== row.placement ? ["placement"] : []),
          ...(canonicalJson(blocks) !== canonicalJson(row.draftContent) ? ["blocks"] : []),
        ];
        // aceeași salvare trimisă din nou nu suprascrie nimic, deci nu e conflict
        if (changed.length === 0) return { stamp: pageStamp(row), audit: null };
        assertFresh(row, data.baseStamp);
        const next = await tx.page.update({
          where: { id },
          data: {
            title: data.title,
            slug,
            seoTitle: data.seoTitle,
            seoDescription: data.seoDescription,
            noindex: data.noindex,
            placement,
            draftContent: blocks as unknown as Prisma.InputJsonValue,
          },
        });
        await syncPageMedia(tx, id);
        return {
          stamp: pageStamp(next),
          audit: { before: contentAudit(before), after: { ...contentAudit(blocks), changed } },
        };
      }),
    );
    if (change.audit) await this.record(subject, "cms.page.update", id, change.audit);
    return { stamp: change.stamp };
  }

  /** Salvarea din editorul de pe pagină: doar secțiunile ciornei; restul paginii nu se atinge. */
  async saveBlocks(
    subject: PermissionSubject | null,
    id: string,
    input: unknown,
  ): Promise<DraftStamp> {
    assertCan(subject, "content.write");
    const data = parseInput(saveBlocksSchema, input);
    const blocks = normalizeBlocks(data.blocks);
    const change = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      const changed = [
        ...(canonicalJson(blocks) === canonicalJson(row.draftContent) ? [] : ["blocks"]),
        ...(data.title === undefined || data.title === row.title ? [] : ["title"]),
      ];
      if (changed.length === 0) return { stamp: pageStamp(row), before: null, changed };
      assertFresh(row, data.baseStamp);
      await assertMediaUsable(tx, blocks);
      const next = await tx.page.update({
        where: { id },
        data: {
          draftContent: blocks as unknown as Prisma.InputJsonValue,
          ...(data.title !== undefined && { title: data.title }),
        },
      });
      await syncPageMedia(tx, id);
      return {
        stamp: pageStamp(next),
        before: contentAudit(parseStoredBlocks(row.draftContent).blocks),
        changed,
      };
    });
    if (change.before) {
      await this.record(subject, "cms.page.update", id, {
        before: change.before,
        after: { ...contentAudit(blocks), changed: change.changed },
      });
    }
    return { stamp: change.stamp };
  }

  /** Ciorna revine la varianta publicată. */
  async discardDraft(
    subject: PermissionSubject | null,
    id: string,
    input: unknown = {},
  ): Promise<DraftStamp> {
    assertCan(subject, "content.write");
    const { baseStamp } = parseInput(stampSchema, input);
    const done = await this.unique(() =>
      inTx(this.deps.db, async (tx) => {
        const row = await this.lock(tx, id);
        assertFresh(row, baseStamp);
        if (row.status !== "published") {
          throw new CmsError(
            "CMS_NOTHING_PUBLISHED",
            "Pagina nu a fost publicată încă, deci nu există o variantă la care să revii.",
          );
        }
        if (!hasUnpublishedChanges(row)) return { stamp: pageStamp(row), before: null };
        const published = publishedSnapshot(row);
        const next = await tx.page.update({
          where: { id },
          data: {
            title: published.title,
            slug: published.slug,
            seoTitle: published.seoTitle,
            seoDescription: published.seoDescription,
            noindex: published.noindex,
            placement: published.placement,
            draftContent: published.blocks as Prisma.InputJsonValue,
          },
        });
        await syncPageMedia(tx, id);
        return {
          stamp: pageStamp(next),
          before: contentAudit(parseStoredBlocks(row.draftContent).blocks),
        };
      }),
    );
    if (done.before) await this.record(subject, "cms.page.discard", id, { before: done.before });
    return { stamp: done.stamp };
  }

  /** Variantele publicate păstrate, cele mai noi întâi. */
  async history(subject: PermissionSubject | null, id: string): Promise<PageRevision[]> {
    assertCan(subject, "content.read");
    const row = await this.deps.db.page.findUnique({ where: { id }, select: { status: true } });
    if (!row) throw notFound();
    const revisions = await listRevisions(this.deps.db, id);
    const lost = await unusableMedia(
      this.deps.db,
      revisions.map((revision) => revision.snapshot.blocks),
    );
    return revisions.map(({ number, publishedAt, authorName, snapshot }, index) => ({
      number,
      publishedAt,
      author: authorName,
      title: snapshot.title,
      blockCount: snapshot.blocks.length,
      current: index === 0 && row.status === "published",
      missing: withoutMedia(snapshot.blocks, lost).removed.map(
        (entry) => snapshot.media[entry.mediaId] ?? entry.mediaId,
      ),
    }));
  }

  /**
   * Încarcă o variantă veche în CIORNĂ (vizitatorii nu văd nimic până la «Publică»). Adresa și locul paginii rămân cele de
   * acum. O fotografie ștearsă între timp lasă câmpul gol și e numită în răspuns.
   */
  async restoreRevision(
    subject: PermissionSubject | null,
    id: string,
    input: unknown,
  ): Promise<RestoredRevision> {
    assertCan(subject, "content.write");
    const { number, baseStamp } = parseInput(restoreSchema, input);
    const done = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      assertFresh(row, baseStamp);
      const revision = await readRevision(tx, id, number);
      if (!revision) {
        throw new CmsError("CMS_REVISION_NOT_FOUND", "Varianta aleasă nu mai există.");
      }
      const { snapshot } = revision;
      const lost = await unusableMedia(tx, snapshot.blocks);
      const cleaned = withoutMedia(snapshot.blocks, lost);
      const parsed = parseStoredBlocks(cleaned.blocks);
      const blocks = normalizeBlocks(parsed.blocks);
      const next = await tx.page.update({
        where: { id },
        data: {
          title: snapshot.title,
          seoTitle: snapshot.seoTitle,
          seoDescription: snapshot.seoDescription,
          noindex: snapshot.noindex,
          draftContent: blocks as unknown as Prisma.InputJsonValue,
        },
      });
      await syncPageMedia(tx, id);
      return {
        stamp: pageStamp(next),
        blocks,
        skipped: parsed.skipped.length,
        missing: cleaned.removed.map((entry) => ({
          blockType: entry.blockType,
          filename: snapshot.media[entry.mediaId] ?? entry.mediaId,
        })),
      };
    });
    await this.record(subject, "cms.page.restore", id, {
      after: { revision: number, missingMedia: done.missing.length, ...contentAudit(done.blocks) },
    });
    return { stamp: done.stamp, missing: done.missing, skipped: done.skipped };
  }

  /** Copiază ciorna (re-validată și re-sanitizată) în varianta publicată. */
  async publish(
    subject: PermissionSubject | null,
    id: string,
    input: unknown = {},
  ): Promise<DraftStamp> {
    assertCan(subject, "content.write");
    const { baseStamp } = parseInput(stampSchema, input);
    const done = await this.unique(() =>
      inTx(this.deps.db, async (tx) => {
        const row = await this.lock(tx, id);
        assertFresh(row, baseStamp);
        // o pagină publicată înainte de istoric: varianta de acum se păstrează înainte să fie înlocuită
        if (row.status === "published" && !(await hasRevisions(tx, id))) {
          await recordRevision(tx, id, publishedSnapshot(row), {
            authorId: null,
            publishedAt: row.publishedAt ?? this.now(),
          });
        }
        const content = normalizeBlocks(row.draftContent);
        await assertMediaUsable(tx, content);
        if (row.key === null) {
          const slug = assertPageSlug(row.slug ?? "");
          await this.assertSlugFree(tx, slug, id);
        }
        const placement = placementOf(row.placement);
        if (placement !== null) await this.assertPlacementFree(tx, placement, id);
        const json = content as unknown as Prisma.InputJsonValue;
        const next = await tx.page.update({
          where: { id },
          data: {
            status: "published",
            draftContent: json,
            publishedContent: json,
            publishedTitle: row.title,
            publishedSlug: row.slug,
            publishedSeoTitle: row.seoTitle,
            publishedSeoDescription: row.seoDescription,
            publishedNoindex: row.noindex,
            publishedPlacement: row.placement,
            publishedAt: this.now(),
          },
        });
        await syncPageMedia(tx, id);
        await recordRevision(tx, id, publishedSnapshot(next), {
          authorId: subject.userId,
          publishedAt: this.now(),
        });
        return { content, stamp: pageStamp(next) };
      }),
    );
    await this.record(subject, "cms.page.publish", id, {
      after: { status: "published", ...contentAudit(done.content) },
    });
    await this.refresh();
    return { stamp: done.stamp };
  }

  /** Scoate pagina din vitrină: varianta publicată se golește; ciorna rămâne. */
  async unpublish(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const changed = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      if (row.key === HOME_PAGE_KEY) throw homeProtected("retrage din publicare");
      if (row.status !== "published") return false;
      await tx.page.update({
        where: { id },
        data: {
          status: "draft",
          publishedContent: Prisma.DbNull,
          publishedTitle: null,
          publishedSlug: null,
          publishedSeoTitle: null,
          publishedSeoDescription: null,
          publishedNoindex: null,
          publishedPlacement: null,
          publishedAt: null,
        },
      });
      await syncPageMedia(tx, id);
      return true;
    });
    if (!changed) return;
    await this.record(subject, "cms.page.unpublish", id, {
      before: { status: "published" },
      after: { status: "draft" },
    });
    await this.refresh();
  }

  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const before = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      if (row.key === HOME_PAGE_KEY) throw homeProtected("șterge");
      await tx.page.delete({ where: { id } });
      await deleteRevisions(tx, id);
      return { status: row.status, ...contentAudit(parseStoredBlocks(row.draftContent).blocks) };
    });
    await this.record(subject, "cms.page.delete", id, { before });
    await this.refresh();
  }

  // ---------------------------------------------------------------- interne

  /** Copia unui șablon, cu valorile din setări, trecută prin aceeași validare ca orice ciornă. */
  private async templateBlocks(templateId: string): Promise<Block[]> {
    const blocks = instantiateTemplate(templateId, await this.deps.identity());
    if (!blocks) throw cmsValidationError([{ path: "templateId", message: "Șablon necunoscut." }]);
    return normalizeBlocks(blocks);
  }

  /** Doar identificatori și un număr: conținutul blocurilor nu intră în jurnal. */
  private recordTemplate(
    subject: PermissionSubject,
    pageId: string,
    templateId: string,
    replacedBlocks: number,
  ): Promise<void> {
    return this.record(subject, "cms.page.apply_template", pageId, {
      after: { templateId, replacedBlocks },
    });
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Rândul paginii, blocat până la sfârșitul tranzacției: două scrieri simultane nu-și calculează legăturile pe date vechi. */
  private async lock(tx: Prisma.TransactionClient, id: string): Promise<PageRow> {
    await tx.$queryRaw`SELECT id FROM page WHERE id = ${id} FOR UPDATE`;
    const row = await tx.page.findUnique({ where: { id } });
    if (!row) throw notFound();
    return row;
  }

  /** Adresa nu e folosită de altă pagină, nici în ciornă, nici în varianta publicată. */
  private async assertSlugFree(db: Db, slug: string, ownId: string | null): Promise<void> {
    const other = await db.page.findFirst({
      where: {
        OR: [{ slug }, { publishedSlug: slug }],
        ...(ownId !== null && { id: { not: ownId } }),
      },
      select: { title: true },
    });
    if (other) throw slugTaken(slug);
  }

  /** Fiecare loc din magazin îl ocupă cel mult o pagină, în ciornă și în varianta publicată. */
  private async assertPlacementFree(
    db: Db,
    placement: PagePlacement,
    ownId: string,
  ): Promise<void> {
    const other = await db.page.findFirst({
      where: {
        OR: [{ placement }, { publishedPlacement: placement }],
        id: { not: ownId },
      },
      select: { title: true },
    });
    if (other) throw placementTaken(other.title);
  }

  /** Unicitatea impusă de bază (două cereri simultane) iese cu același mesaj ca verificarea de dinainte. */
  private async unique<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw cmsValidationError([
          { path: "slug", message: "Adresa este deja folosită de altă pagină." },
        ]);
      }
      throw error;
    }
  }

  private async record(
    subject: PermissionSubject,
    action: string,
    pageId: string,
    data: { before?: unknown; after?: unknown },
  ): Promise<void> {
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "page",
      entityId: pageId,
      ...data,
    });
  }

  private async refresh(): Promise<void> {
    try {
      await this.deps.invalidate?.([CMS_TAG]);
    } catch (error) {
      // scrierea e deja făcută; paginile au și un timp de reîmprospătare propriu
      getLogger().warn({ err: error }, "invalidarea cache-ului de conținut a eșuat");
    }
  }
}

function placementTaken(title: string) {
  return cmsValidationError([
    { path: "placement", message: `Locul acesta îl are deja pagina «${title}».` },
  ]);
}

function slugTaken(slug: string): CmsError {
  return new CmsError("CMS_SLUG_TAKEN", `Adresa «/${slug}» este deja folosită de altă pagină.`);
}
