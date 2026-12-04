import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { wipeLegalVersions } from "../test-utils/legal-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Constrângerile și triggerele tabelelor NOI ale paginilor legale (Faza 16d), pe Postgres real. O versiune publicată sau
 * înlocuită nu se poate modifica și nu se poate șterge, nici prin SQL direct. Fiecare caz are tranzacția lui anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const uid = () => `l${Math.random().toString(36).slice(2, 12)}`;

/** Documentul unui tip, indiferent dacă baza e seed-uită sau doar migrată; versiunile se golesc în tranzacție. */
async function documentOf(tx: TestTx, kind = "terms") {
  await wipeLegalVersions(tx);
  return (
    (await tx.legalDocument.findUnique({ where: { kind } })) ??
    (await tx.legalDocument.create({ data: { kind, slug: `adresa-${uid()}` } }))
  );
}

type Data = Record<string, unknown>;

const draftData = (documentId: string, over: Data = {}) => ({
  documentId,
  versionNumber: 1,
  title: "Termeni de probă",
  contentHtml: "<p>Text de probă.</p>",
  ...over,
});

const newDraft = (tx: TestTx, documentId: string, over: Data = {}) =>
  tx.legalDocumentVersion.create({ data: draftData(documentId, over) });

const review = () => ({
  reviewedAt: new Date(),
  reviewedByUserId: "utilizator-proba",
  reviewNote: "Verificat de probă",
});

const publication = (at = new Date()) => ({
  status: "published",
  publishedAt: at,
  effectiveFrom: at,
  changeSummary: "Prima versiune",
});

const update = (tx: TestTx, id: string, data: Data) =>
  tx.legalDocumentVersion.update({ where: { id }, data });

/** O versiune publicată pe calea normală: ciornă, apoi revizuire, apoi publicare. */
async function published(tx: TestTx, documentId: string, versionNumber = 1) {
  const draft = await newDraft(tx, documentId, { versionNumber });
  await update(tx, draft.id, review());
  return update(tx, draft.id, publication());
}

const sql = (tx: TestTx, statement: string, id: string) => tx.$executeRawUnsafe(statement, id);

const run = (fn: (tx: TestTx) => Promise<unknown>) => inRolledBackTransaction(db, fn);

const rejects = (fn: (tx: TestTx) => Promise<unknown>, pattern: RegExp) =>
  expect(run(fn)).rejects.toThrow(pattern);

describe("documentul legal", () => {
  it("tipul e unul din cele șase", async () => {
    await rejects(
      (tx) => tx.legalDocument.create({ data: { kind: "altceva", slug: `adresa-${uid()}` } }),
      /legal_document_kind_check/,
    );
  });

  it("adresa nu e goală", async () => {
    await rejects(async (tx) => {
      await wipeLegalVersions(tx);
      await tx.legalDocument.deleteMany({ where: { kind: "gdpr" } });
      await tx.legalDocument.create({ data: { kind: "gdpr", slug: "  " } });
    }, /legal_document_slug_check/);
  });

  it("tipul și adresa nu se schimbă, nici prin SQL direct", async () => {
    await rejects(async (tx) => {
      const doc = await documentOf(tx);
      await sql(tx, `UPDATE "legal_document" SET "kind" = 'privacy' WHERE "id" = $1`, doc.id);
    }, /legal_document: tipul și adresa nu se schimbă/);
    await rejects(async (tx) => {
      const doc = await documentOf(tx);
      await sql(tx, `UPDATE "legal_document" SET "slug" = 'alta-adresa' WHERE "id" = $1`, doc.id);
    }, /legal_document: tipul și adresa nu se schimbă/);
  });

  it("un document cu versiuni nu se poate șterge", async () => {
    await rejects(async (tx) => {
      const doc = await documentOf(tx);
      await published(tx, doc.id);
      await tx.legalDocument.delete({ where: { id: doc.id } });
    }, /legal_document_version_documentId_fkey|Foreign key/i);
  });
});

describe("constrângerile versiunii", () => {
  it.each([
    ["starea", { status: "retrasa" }],
    ["numărul versiunii", { versionNumber: 0 }],
    ["revizia", { revision: 0 }],
    ["titlul gol", { title: "   " }],
    ["titlul prea lung", { title: "a".repeat(201) }],
  ])("refuză %s", async (_what, over) => {
    // o stare necunoscută e oprită de trigger (doar ciorne la creare) sau de constrângere: oricare refuză
    await rejects(
      async (tx) => newDraft(tx, (await documentOf(tx)).id, over),
      /legal_document_version/,
    );
  });

  it.each([
    ["publishedAt", { publishedAt: new Date() }],
    ["effectiveFrom", { effectiveFrom: new Date() }],
  ])("o ciornă nu are %s", async (_field, over) => {
    await rejects(
      async (tx) => newDraft(tx, (await documentOf(tx)).id, over),
      /legal_document_version_publication_check/,
    );
  });

  it.each([
    ["doar momentul", { reviewedAt: new Date() }],
    ["doar utilizatorul", { reviewedByUserId: "u" }],
    ["doar nota", { reviewNote: "ok" }],
    ["fără notă", { reviewedAt: new Date(), reviewedByUserId: "u" }],
    ["fără utilizator", { reviewedAt: new Date(), reviewNote: "ok" }],
    ["fără moment", { reviewedByUserId: "u", reviewNote: "ok" }],
    ["cu nota goală", { reviewedAt: new Date(), reviewedByUserId: "u", reviewNote: "  " }],
  ])("revizuirea e întreagă sau deloc: %s", async (_what, over) => {
    await rejects(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id);
      await update(tx, draft.id, over);
    }, /legal_document_version_review_check/);
  });

  it.each([
    ["momentul publicării", { publishedAt: null }],
    ["intrarea în vigoare", { effectiveFrom: null }],
    ["intrarea în vigoare diferită de publicare", { effectiveFrom: new Date(Date.now() + 60_000) }],
    ["rezumatul schimbării", { changeSummary: null }],
    ["rezumatul gol", { changeSummary: "  " }],
  ])("o versiune publicată cere %s", async (_what, over) => {
    await rejects(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id);
      await update(tx, draft.id, review());
      await update(tx, draft.id, { ...publication(), ...over });
    }, /legal_document_version_(publication|summary)_check/);
  });

  it("o versiune fără revizuire nu se poate publica", async () => {
    await rejects(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id);
      await update(tx, draft.id, publication());
    }, /legal_document_version_publication_check/);
  });

  it("o versiune fără text nu se poate publica", async () => {
    await rejects(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id, { contentHtml: "" });
      await update(tx, draft.id, review());
      await update(tx, draft.id, publication());
    }, /legal_document_version_publication_check/);
  });

  it("calea normală: ciornă, revizuire, publicare", async () => {
    await run(async (tx) => {
      const row = await published(tx, (await documentOf(tx)).id);
      expect(row.status).toBe("published");
    });
  });

  it("numărul versiunii e unic pe document", async () => {
    await rejects(async (tx) => {
      const doc = await documentOf(tx);
      await published(tx, doc.id, 1);
      await newDraft(tx, doc.id, { versionNumber: 1 });
    }, /versionNumber|Unique constraint/i);
  });

  it("o singură ciornă pe document", async () => {
    await rejects(async (tx) => {
      const doc = await documentOf(tx);
      await newDraft(tx, doc.id, { versionNumber: 1 });
      await newDraft(tx, doc.id, { versionNumber: 2 });
    }, /legal_document_version_one_draft|Unique constraint/i);
  });

  it("o singură versiune publicată pe document", async () => {
    await rejects(async (tx) => {
      const doc = await documentOf(tx);
      await published(tx, doc.id, 1);
      await published(tx, doc.id, 2);
    }, /legal_document_version_one_published|Unique constraint/i);
  });
});

describe("imuabilitatea (trigger)", () => {
  it("o versiune se creează doar ca ciornă", async () => {
    await rejects(async (tx) => {
      const doc = await documentOf(tx);
      await newDraft(tx, doc.id, { ...review(), ...publication() });
    }, /legal_document_version: o versiune se creează doar ca ciornă/);
  });

  it.each([
    `"contentHtml" = '<p>altceva</p>'`,
    `"title" = 'Alt titlu'`,
    `"versionNumber" = 9`,
    `"reviewedAt" = now()`,
    `"reviewedByUserId" = 'altcineva'`,
    `"reviewNote" = 'altă notă'`,
    `"publishedAt" = now()`,
    `"effectiveFrom" = now()`,
    `"changeSummary" = 'alt rezumat'`,
    `"createdBy" = 'altcineva'`,
    `"revision" = 7`,
    `"generatorData" = '{"a":1}'::jsonb`,
    `"status" = 'draft'`,
    `"status" = 'superseded', "contentHtml" = '<p>altceva</p>'`,
  ])("o versiune publicată refuză SQL direct: %s", async (assignment) => {
    await rejects(async (tx) => {
      const row = await published(tx, (await documentOf(tx)).id);
      await sql(tx, `UPDATE "legal_document_version" SET ${assignment} WHERE "id" = $1`, row.id);
    }, /legal_document_version: o versiune publicată/);
  });

  it("o versiune publicată poate deveni doar înlocuită, cu textul neschimbat", async () => {
    await run(async (tx) => {
      const row = await published(tx, (await documentOf(tx)).id);
      const next = await update(tx, row.id, { status: "superseded" });
      expect(next.status).toBe("superseded");
      expect(next.contentHtml).toBe(row.contentHtml);
    });
  });

  it.each([
    `"status" = 'published'`,
    `"status" = 'draft'`,
    `"contentHtml" = '<p>altceva</p>'`,
    `"title" = 'Alt titlu'`,
    `"updatedAt" = now()`,
  ])("o versiune înlocuită nu se mai modifică deloc: %s", async (assignment) => {
    await rejects(async (tx) => {
      const row = await published(tx, (await documentOf(tx)).id);
      await update(tx, row.id, { status: "superseded" });
      await sql(tx, `UPDATE "legal_document_version" SET ${assignment} WHERE "id" = $1`, row.id);
    }, /legal_document_version: o versiune înlocuită/);
  });

  it("o versiune publicată sau înlocuită nu se poate șterge", async () => {
    for (const supersede of [false, true]) {
      await rejects(async (tx) => {
        const row = await published(tx, (await documentOf(tx)).id);
        if (supersede) await update(tx, row.id, { status: "superseded" });
        await sql(tx, `DELETE FROM "legal_document_version" WHERE "id" = $1`, row.id);
      }, /legal_document_version: o versiune publicată sau înlocuită nu se șterge/);
    }
  });

  it("o ciornă se poate șterge", async () => {
    await run(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id);
      expect(await sql(tx, `DELETE FROM "legal_document_version" WHERE "id" = $1`, draft.id)).toBe(
        1,
      );
    });
  });

  it("o ciornă nu devine direct înlocuită", async () => {
    await rejects(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id);
      await update(tx, draft.id, { status: "superseded" });
    }, /legal_document_version: o ciornă/);
  });

  it.each([{ contentHtml: "<p>alt text</p>" }, { title: "Alt titlu" }])(
    "revizuirea cade la orice modificare a textului: schimbarea cu revizuirea păstrată e refuzată (%o)",
    async (change) => {
      await rejects(async (tx) => {
        const draft = await newDraft(tx, (await documentOf(tx)).id);
        await update(tx, draft.id, review());
        await update(tx, draft.id, change);
      }, /legal_document_version: revizuirea cade/);
    },
  );

  it("textul se schimbă odată cu ștergerea revizuirii", async () => {
    await run(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id);
      await update(tx, draft.id, review());
      const changed = await update(tx, draft.id, {
        contentHtml: "<p>alt text</p>",
        reviewedAt: null,
        reviewedByUserId: null,
        reviewNote: null,
      });
      expect(changed.reviewedAt).toBeNull();
    });
  });

  it("textul nu se schimbă în aceeași scriere cu o revizuire nouă", async () => {
    await rejects(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id);
      await update(tx, draft.id, { contentHtml: "<p>alt text</p>", ...review() });
    }, /legal_document_version: revizuirea cade/);
  });

  it.each([
    ["textul", { contentHtml: "<p>strecurat</p>" }],
    ["titlul", { title: "Strecurat" }],
    ["revizuirea", { reviewNote: "alta" }],
    ["revizia", { revision: 5 }],
  ])("publicarea nu schimbă %s în aceeași scriere", async (_what, change) => {
    await rejects(async (tx) => {
      const draft = await newDraft(tx, (await documentOf(tx)).id);
      await update(tx, draft.id, review());
      await update(tx, draft.id, { ...publication(), ...change });
    }, /legal_document_version: (publicarea|revizuirea cade)/);
  });

  it("o ciornă nu se mută pe alt document", async () => {
    await rejects(async (tx) => {
      const doc = await documentOf(tx);
      await tx.legalDocument.deleteMany({ where: { kind: "privacy" } });
      const other = await tx.legalDocument.create({
        data: { kind: "privacy", slug: `adresa-${uid()}` },
      });
      const draft = await newDraft(tx, doc.id);
      await update(tx, draft.id, { documentId: other.id });
    }, /legal_document_version: o ciornă/);
  });
});
