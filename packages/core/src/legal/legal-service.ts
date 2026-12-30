import type { Prisma } from "@ecom/db";
import {
  getLogger,
  LEGAL_KINDS,
  LEGAL_NOTE_MAX,
  LEGAL_SUMMARY_MAX,
  LEGAL_TITLE_MAX,
  type LegalKind,
} from "@ecom/shared";
import { legalTitlesRo, WITHDRAWAL_FORM_HEADING_RO } from "@ecom/shared/legal-texts-ro";
import { z } from "zod";
import type { AuditService } from "../audit/audit-service";
import { CMS_TAG } from "../cms/constants";
import { cmsValidationError } from "../cms/errors";
import { parseInput } from "../cms/page-support";
import { inTx, type Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { STOREFRONT_CHROME_TAG } from "../storefront/revalidation";
import { splitWithdrawalForm } from "@ecom/shared/legal-withdrawal";
import { LEGAL_TAG } from "./constants";
import {
  isLegalContentEmpty,
  legalPlaceholdersIn,
  prepareLegalContent,
  sanitizeLegalHtml,
} from "./content";
import { LegalError } from "./errors";
import type { LegalFacts } from "./facts";
import { ensureLegalDocument } from "./seed";
import { changedLegalData, renderLegalDraft } from "./templates";

/**
 * Paginile legale cu versiuni (Faza 16d). Citirea cere `legal.read`, ciornele `legal.write`, iar «revizuit juridic» și
 * publicarea `legal.publish`, verificate AICI. Textul trece prin sanitizatorul comun. O revizuire ține de textul exact pe
 * care s-a pus: orice modificare o șterge, iar publicarea cere revizuirea pe textul publicat. Versiunile publicate sunt
 * imuabile (păzite și în baza de date). Jurnalul primește identificatori, tipul și numărul versiunii, niciodată texte.
 */

export interface LegalDeps {
  db: Db;
  audit: AuditService;
  /** Invalidare de cache (în aplicație: `revalidateTag`); un eșec nu anulează scrierea. */
  invalidate?: (tags: readonly string[]) => Promise<void> | void;
  now?: () => Date;
  /** Datele din care se compun ciornele (setări, flag-uri, furnizori activi). Cerute doar de generator. */
  facts?: () => Promise<LegalFacts>;
}

export type LegalVersionStatus = "draft" | "published" | "superseded";

export interface LegalOverviewItem {
  kind: LegalKind;
  published: { versionId: string; versionNumber: number; publishedAt: Date } | null;
  draft: { versionId: string; versionNumber: number; reviewed: boolean; updatedAt: Date } | null;
}

export interface LegalVersionSummary {
  id: string;
  versionNumber: number;
  status: LegalVersionStatus;
  title: string;
  publishedAt: Date | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
  changeSummary: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LegalVersionDetail extends LegalVersionSummary {
  kind: LegalKind;
  contentHtml: string;
  revision: number;
  effectiveFrom: Date | null;
  reviewedByUserId: string | null;
  generatedFromTemplate: number | null;
  /** Ce a presupus generatorul (doar în administrare); gol pentru textul scris de mână. */
  generatorNotes: string[];
}

const revision = z
  .number({ error: "Reîncarcă pagina și încearcă din nou." })
  .int({ error: "Reîncarcă pagina și încearcă din nou." })
  .min(1, { error: "Reîncarcă pagina și încearcă din nou." });

const required = (max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .min(1, { error: message })
    .max(max, { error: `Cel mult ${max} de caractere.` });

const draftSchema = z.strictObject({
  title: required(LEGAL_TITLE_MAX, "Titlul este obligatoriu."),
  content: z.string({ error: "Valoare invalidă." }),
  expectedRevision: revision,
});
const reviewSchema = z.strictObject({
  note: required(LEGAL_NOTE_MAX, "Scrie numele sau o notă a celui care a revizuit."),
  expectedRevision: revision,
});
const publishSchema = z.strictObject({
  changeSummary: required(LEGAL_SUMMARY_MAX, "Scrie pe scurt ce s-a schimbat."),
  expectedRevision: revision,
});

const generateSchema = z.strictObject({ replaceRevision: revision.optional() });

/** Ce păstrează generatorul pe ciornă: datele folosite și presupunerile. */
interface Generation {
  facts: LegalFacts;
  notes: string[];
}

function generationOf(data: unknown): Generation | null {
  if (typeof data !== "object" || data === null) return null;
  const { facts, notes } = data as Partial<Generation>;
  return typeof facts === "object" && facts !== null && Array.isArray(notes)
    ? { facts, notes }
    : null;
}

const kindSchema = z.enum(LEGAL_KINDS, { error: "Tip de pagină necunoscut." });

const parseKind = (value: unknown): LegalKind => {
  const result = kindSchema.safeParse(value);
  if (result.success) return result.data;
  throw cmsValidationError([{ path: "kind", message: "Tip de pagină necunoscut." }]);
};

const notFound = () => new LegalError("LEGAL_VERSION_NOT_FOUND", "Versiunea nu există.");
const changed = () =>
  new LegalError(
    "LEGAL_DRAFT_CHANGED",
    "Ciorna s-a schimbat între timp. Reîncarcă pagina, citește textul și încearcă din nou.",
  );

const WITH_KIND = { document: { select: { kind: true } } } as const;
type VersionRow = Prisma.LegalDocumentVersionGetPayload<{ include: typeof WITH_KIND }>;

const summaryOf = (row: Omit<VersionRow, "document">): LegalVersionSummary => ({
  id: row.id,
  versionNumber: row.versionNumber,
  status: row.status as LegalVersionStatus,
  title: row.title,
  publishedAt: row.publishedAt,
  reviewedAt: row.reviewedAt,
  reviewNote: row.reviewNote,
  changeSummary: row.changeSummary,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const detailOf = (row: VersionRow): LegalVersionDetail => ({
  ...summaryOf(row),
  kind: row.document.kind as LegalKind,
  contentHtml: row.contentHtml,
  revision: row.revision,
  effectiveFrom: row.effectiveFrom,
  reviewedByUserId: row.reviewedByUserId,
  generatedFromTemplate: row.generatedFromTemplate,
  generatorNotes: generationOf(row.generatorData)?.notes ?? [],
});

const NO_REVIEW = { reviewedAt: null, reviewedByUserId: null, reviewNote: null } as const;

export class LegalService {
  constructor(private readonly deps: LegalDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Cele șase tipuri, cu versiunea publicată și ciorna fiecăruia. */
  async overview(subject: PermissionSubject | null): Promise<LegalOverviewItem[]> {
    assertCan(subject, "legal.read");
    const rows = await this.deps.db.legalDocumentVersion.findMany({
      where: { status: { in: ["draft", "published"] } },
      select: {
        id: true,
        versionNumber: true,
        status: true,
        publishedAt: true,
        reviewedAt: true,
        updatedAt: true,
        document: { select: { kind: true } },
      },
    });
    return LEGAL_KINDS.map((kind) => {
      const of = (status: string) =>
        rows.find((row) => row.document.kind === kind && row.status === status);
      const live = of("published");
      const draft = of("draft");
      return {
        kind,
        published: live?.publishedAt
          ? { versionId: live.id, versionNumber: live.versionNumber, publishedAt: live.publishedAt }
          : null,
        draft: draft
          ? {
              versionId: draft.id,
              versionNumber: draft.versionNumber,
              reviewed: draft.reviewedAt !== null,
              updatedAt: draft.updatedAt,
            }
          : null,
      };
    });
  }

  /** Toate versiunile unui tip, cea mai nouă prima. */
  async history(subject: PermissionSubject | null, kind: unknown): Promise<LegalVersionSummary[]> {
    assertCan(subject, "legal.read");
    const rows = await this.deps.db.legalDocumentVersion.findMany({
      where: { document: { kind: parseKind(kind) } },
      orderBy: { versionNumber: "desc" },
    });
    return rows.map(summaryOf);
  }

  async getVersion(subject: PermissionSubject | null, id: string): Promise<LegalVersionDetail> {
    assertCan(subject, "legal.read");
    return detailOf(await this.load(this.deps.db, id));
  }

  /** Versiunea acceptată pe o comandă: doar una care a fost publicată (publicată acum sau înlocuită). */
  async versionByNumber(
    subject: PermissionSubject | null,
    kind: unknown,
    versionNumber: number,
  ): Promise<LegalVersionDetail | null> {
    assertCan(subject, "legal.read");
    if (!Number.isInteger(versionNumber) || versionNumber < 1) return null;
    const row = await this.deps.db.legalDocumentVersion.findFirst({
      where: {
        versionNumber,
        status: { in: ["published", "superseded"] },
        document: { kind: parseKind(kind) },
      },
      include: WITH_KIND,
    });
    return row ? detailOf(row) : null;
  }

  /** O ciornă nouă, pornind de la versiunea publicată (sau goală). Cel mult o ciornă pe tip. */
  async createDraft(
    subject: PermissionSubject | null,
    kind: unknown,
  ): Promise<{ id: string; versionNumber: number; revision: number }> {
    assertCan(subject, "legal.write");
    const wanted = parseKind(kind);
    const created = await inTx(this.deps.db, async (tx) => {
      const documentId = await ensureLegalDocument(tx, wanted);
      await this.lockDocument(tx, documentId);
      const rows = await tx.legalDocumentVersion.findMany({
        where: { documentId },
        orderBy: { versionNumber: "desc" },
      });
      if (rows.some((row) => row.status === "draft")) {
        throw new LegalError("LEGAL_DRAFT_EXISTS", "Există deja o ciornă pentru această pagină.");
      }
      const live = rows.find((row) => row.status === "published");
      return tx.legalDocumentVersion.create({
        data: {
          documentId,
          versionNumber: (rows[0]?.versionNumber ?? 0) + 1,
          title: live?.title ?? legalTitlesRo[wanted],
          contentHtml: live?.contentHtml ?? "",
          createdBy: subject.userId,
        },
        select: { id: true, versionNumber: true, revision: true },
      });
    });
    await this.record(subject, "legal.draft.create", created.id, wanted, created.versionNumber);
    return created;
  }

  /**
   * «Generează ciornă»: textul-model din datele de acum ale magazinului. Peste o ciornă existentă doar cu confirmare
   * (revizia pe care a văzut-o apelantul); o versiune publicată nu se atinge niciodată.
   */
  async generate(
    subject: PermissionSubject | null,
    kind: unknown,
    input: unknown = {},
  ): Promise<{ id: string; versionNumber: number; revision: number }> {
    assertCan(subject, "legal.write");
    const wanted = parseKind(kind);
    const { replaceRevision } = parseInput(generateSchema, input);
    const facts = await this.facts();
    const draft = renderLegalDraft(wanted, facts);
    const text = {
      title: draft.title,
      contentHtml: draft.html,
      generatedFromTemplate: draft.templateVersion,
      generatorData: { facts, notes: draft.notes } as unknown as Prisma.InputJsonValue,
    };
    const result = await inTx(this.deps.db, async (tx) => {
      const documentId = await ensureLegalDocument(tx, wanted);
      await this.lockDocument(tx, documentId);
      const rows = await tx.legalDocumentVersion.findMany({
        where: { documentId },
        orderBy: { versionNumber: "desc" },
      });
      const current = rows.find((row) => row.status === "draft");
      const select = { id: true, versionNumber: true, revision: true } as const;
      if (!current) {
        const row = await tx.legalDocumentVersion.create({
          data: {
            ...text,
            documentId,
            versionNumber: (rows[0]?.versionNumber ?? 0) + 1,
            createdBy: subject.userId,
          },
          select,
        });
        return { row, action: "legal.draft.create" };
      }
      if (replaceRevision === undefined) {
        throw new LegalError(
          "LEGAL_DRAFT_EXISTS",
          "Există deja o ciornă. Confirmă că vrei s-o înlocuiești cu textul generat.",
        );
      }
      if (current.revision !== replaceRevision) throw changed();
      const row = await tx.legalDocumentVersion.update({
        where: { id: current.id },
        data: { ...text, revision: current.revision + 1, ...NO_REVIEW },
        select,
      });
      return { row, action: "legal.draft.update" };
    });
    await this.record(subject, result.action, result.row.id, wanted, result.row.versionNumber);
    return result.row;
  }

  /** Ce date s-au schimbat de la generarea versiunii (gol pentru textul scris de mână). Nu regenerează nimic. */
  async changedSinceGeneration(subject: PermissionSubject | null, id: string): Promise<string[]> {
    assertCan(subject, "legal.read");
    const row = await this.load(this.deps.db, id);
    const generation = generationOf(row.generatorData);
    if (!generation) return [];
    return changedLegalData(row.document.kind as LegalKind, generation.facts, await this.facts());
  }

  /** Salvează textul ciornei. O schimbare șterge revizuirea; o salvare identică nu scrie nimic. */
  async saveDraft(
    subject: PermissionSubject | null,
    id: string,
    input: unknown,
  ): Promise<{ revision: number; changed: boolean }> {
    assertCan(subject, "legal.write");
    const data = parseInput(draftSchema, input);
    const content = prepareLegalContent(data.content);
    const result = await this.onDraft(id, data.expectedRevision, async (tx, row) => {
      if (row.title === data.title && row.contentHtml === content) {
        return { row, revision: row.revision, changed: false };
      }
      const next = await tx.legalDocumentVersion.update({
        where: { id: row.id },
        data: { title: data.title, contentHtml: content, revision: row.revision + 1, ...NO_REVIEW },
        select: { revision: true },
      });
      return { row, revision: next.revision, changed: true };
    });
    if (result.changed) {
      const kind = result.row.document.kind as LegalKind;
      await this.record(subject, "legal.draft.update", id, kind, result.row.versionNumber);
    }
    return { revision: result.revision, changed: result.changed };
  }

  /** «Revizuit juridic», pe textul pe care l-a văzut cel care marchează (revizia). */
  async markReviewed(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "legal.publish");
    const data = parseInput(reviewSchema, input);
    const row = await this.onDraft(id, data.expectedRevision, async (tx, current) => {
      await tx.legalDocumentVersion.update({
        where: { id: current.id },
        data: { reviewedAt: this.now(), reviewedByUserId: subject.userId, reviewNote: data.note },
      });
      return current;
    });
    await this.record(
      subject,
      "legal.review",
      id,
      row.document.kind as LegalKind,
      row.versionNumber,
    );
  }

  /**
   * Publică ciorna: în aceeași tranzacție versiunea publicată până acum devine «înlocuită». Intră în vigoare în momentul
   * publicării.
   */
  async publish(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "legal.publish");
    const data = parseInput(publishSchema, input);
    const row = await this.onDraft(id, data.expectedRevision, async (tx, current) => {
      this.assertPublishable(current);
      this.assertWithdrawalForm(current);
      const at = this.now();
      await tx.legalDocumentVersion.updateMany({
        where: { documentId: current.documentId, status: "published" },
        data: { status: "superseded" },
      });
      await tx.legalDocumentVersion.update({
        where: { id: current.id },
        data: {
          status: "published",
          publishedAt: at,
          effectiveFrom: at,
          changeSummary: data.changeSummary,
        },
      });
      return current;
    });
    await this.record(
      subject,
      "legal.publish",
      id,
      row.document.kind as LegalKind,
      row.versionNumber,
    );
    await this.refresh();
  }

  // ---------------------------------------------------------------- interne

  private facts(): Promise<LegalFacts> {
    if (!this.deps.facts) throw new Error("generatorul paginilor legale cere datele magazinului");
    return this.deps.facts();
  }

  private async load(db: Db, id: string): Promise<VersionRow> {
    const row = await db.legalDocumentVersion.findUnique({ where: { id }, include: WITH_KIND });
    if (!row) throw notFound();
    return row;
  }

  /** Scrierile pe același document se fac pe rând. */
  private async lockDocument(tx: Prisma.TransactionClient, documentId: string): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "legal_document" WHERE "id" = ${documentId} FOR UPDATE`;
  }

  /** O scriere pe o ciornă: sub blocarea documentului, pe revizia pe care a văzut-o apelantul. */
  private onDraft<T>(
    id: string,
    expectedRevision: number,
    fn: (tx: Prisma.TransactionClient, row: VersionRow) => Promise<T>,
  ): Promise<T> {
    return inTx(this.deps.db, async (tx) => {
      await this.lockDocument(tx, (await this.load(tx, id)).documentId);
      const row = await this.load(tx, id);
      if (row.status !== "draft") {
        throw new LegalError(
          "LEGAL_NOT_DRAFT",
          "Versiunea e deja publicată și nu se mai poate modifica. Creează o ciornă nouă.",
        );
      }
      if (row.revision !== expectedRevision) throw changed();
      return fn(tx, row);
    });
  }

  /**
   * Pagina de retur are formularul-model într-o secțiune proprie, pe care butonul «Imprimă» o tipărește: fără titlul ei,
   * aceeași regulă ca la desenarea paginii, secțiunea ar dispărea în tăcere.
   */
  private assertWithdrawalForm(row: VersionRow): void {
    if (row.document.kind !== "returns" || splitWithdrawalForm(row.contentHtml)) return;
    throw new LegalError(
      "LEGAL_NO_WITHDRAWAL_FORM",
      `Pagina de retur nu are titlul «${WITHDRAWAL_FORM_HEADING_RO}»: scrie-l pe un rând al lui, cu stilul «Titlu», înaintea formularului, apoi salvează și revizuiește din nou.`,
    );
  }

  /** Regulile de publicare: revizuită pe acest text, textul curat, cu cuvinte și fără locuri «de completat». */
  private assertPublishable(row: VersionRow): void {
    if (row.reviewedAt === null) {
      throw new LegalError(
        "LEGAL_NOT_REVIEWED",
        "Pagina nu se publică până nu e marcată «revizuit juridic» pe textul de acum.",
      );
    }
    // un text scris pe altă cale decât serviciul ar ajunge într-o versiune imuabilă: se cere o salvare nouă
    if (sanitizeLegalHtml(row.contentHtml) !== row.contentHtml) throw changed();
    if (isLegalContentEmpty(row.contentHtml)) {
      throw new LegalError("LEGAL_EMPTY", "Pagina nu are text.");
    }
    const placeholders = legalPlaceholdersIn(row.title, row.contentHtml);
    if (placeholders.length > 0) {
      throw new LegalError(
        "LEGAL_PLACEHOLDERS",
        `Mai sunt locuri de completat: ${placeholders.slice(0, 5).join(", ")}.`,
        { placeholders },
      );
    }
  }

  private record(
    subject: PermissionSubject,
    action: string,
    versionId: string,
    kind: LegalKind,
    versionNumber: number,
  ): Promise<void> {
    return this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "legal_document_version",
      entityId: versionId,
      after: { kind, versionNumber },
    });
  }

  private async refresh(): Promise<void> {
    try {
      await this.deps.invalidate?.([LEGAL_TAG, CMS_TAG, STOREFRONT_CHROME_TAG]);
    } catch (error) {
      getLogger().warn({ err: error }, "invalidarea cache-ului paginilor legale a eșuat");
    }
  }
}
