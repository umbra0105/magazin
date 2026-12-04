import { getDb } from "@ecom/db";
import { LEGAL_KINDS, LEGAL_SLUGS } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { runBaseSeed } from "../seed/base-seed";
import { wipeLegalVersions } from "../test-utils/legal-fixtures";
import { inRolledBackTransaction } from "../test-utils/rollback";

/** Seed-ul creează cele șase documente, fără text, și nu atinge ce există. În tranzacție anulată, fără a presupune seed. */
const db = getDb();
afterAll(() => db.$disconnect());

describe("seed-ul paginilor legale", () => {
  it("câte un document pe tip, cu adresa fixă, fără nicio versiune; a doua rulare nu schimbă nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await wipeLegalVersions(tx);
      await tx.legalDocument.deleteMany({});
      await runBaseSeed(tx);
      const first = await tx.legalDocument.findMany({ orderBy: { kind: "asc" } });
      expect(first.map((row) => [row.kind, row.slug]).sort()).toEqual(
        LEGAL_KINDS.map((kind) => [kind, LEGAL_SLUGS[kind]]).sort(),
      );
      expect(await tx.legalDocumentVersion.count()).toBe(0);
      await runBaseSeed(tx);
      expect(await tx.legalDocument.findMany({ orderBy: { kind: "asc" } })).toEqual(first);
    });
  }, 60_000);
});
