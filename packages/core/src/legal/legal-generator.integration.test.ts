import { getDb } from "@ecom/db";
import { DomainError, ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { LEGAL_TEMPLATES } from "./templates";
import { createPrismaFeatureFlagStore, FeatureFlagService } from "../features";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { roleSubject } from "../test-utils/cms-fixtures";
import { createFakeCache } from "../test-utils/fake-cache";
import { fullLegalFacts } from "../test-utils/legal-facts";
import { wipeLegalVersions } from "../test-utils/legal-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { readLegalFacts, type LegalFacts } from "./facts";
import { LegalService } from "./legal-service";
import { readPublishedLegal } from "./public-reader";

/** «Generează ciornă» (Faza 16d), pe Postgres real, în tranzacție anulată. Datele firmei sunt injectate. */
const db = getDb();
afterAll(() => db.$disconnect());

async function world(tx: TestTx) {
  await wipeLegalVersions(tx);
  const audit = new MemoryAudit();
  let facts: LegalFacts = fullLegalFacts();
  const service = new LegalService({
    db: tx,
    audit: new AuditService(audit),
    facts: async () => facts,
  });
  return {
    tx,
    audit,
    service,
    owner: roleSubject("owner"),
    admin: roleSubject("admin"),
    change: (next: LegalFacts) => {
      facts = next;
    },
  };
}
const inWorld = (fn: (w: Awaited<ReturnType<typeof world>>) => Promise<void>) =>
  inRolledBackTransaction(db, async (tx) => fn(await world(tx)));

const code = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
  return "(fără eroare)";
};

describe("generarea unei ciorne", () => {
  it("creează o ciornă nerevizuită, cu versiunea șablonului și notele generatorului", async () => {
    await inWorld(async (w) => {
      const made = await w.service.generate(w.admin, "terms");
      const read = await w.service.getVersion(w.admin, made.id);
      expect(read).toMatchObject({
        status: "draft",
        versionNumber: 1,
        reviewedAt: null,
        generatedFromTemplate: LEGAL_TEMPLATES.terms.version,
      });
      expect(read.contentHtml).toContain("Santinelă Comerț");
      expect(read.generatorNotes.join(" ")).toContain("nerevizuit juridic");
      expect(await readPublishedLegal(w.tx, "terms")).toBeNull();
      expect(w.audit.rows.map((row) => [row.action, row.after])).toEqual([
        ["legal.draft.create", { kind: "terms", versionNumber: 1 }],
      ]);
      expect(JSON.stringify(w.audit.rows)).not.toContain("Santinel");
    });
  });

  it("drepturi: fără legal.write nu se generează", async () => {
    await inWorld(async (w) => {
      await expect(w.service.generate(roleSubject("manager"), "terms")).rejects.toThrow(
        ForbiddenError,
      );
      await expect(w.service.generate(null, "terms")).rejects.toThrow(UnauthenticatedError);
      expect(await w.tx.legalDocumentVersion.count()).toBe(0);
    });
  });

  it("peste o ciornă existentă doar cu confirmare, pe revizia văzută; revizuirea cade", async () => {
    await inWorld(async (w) => {
      const first = await w.service.generate(w.owner, "terms");
      await w.service.markReviewed(w.owner, first.id, {
        note: "ok",
        expectedRevision: first.revision,
      });
      expect(await code(w.service.generate(w.owner, "terms"))).toBe("LEGAL_DRAFT_EXISTS");
      expect(
        await code(w.service.generate(w.owner, "terms", { replaceRevision: first.revision + 5 })),
      ).toBe("LEGAL_DRAFT_CHANGED");
      expect((await w.service.getVersion(w.owner, first.id)).reviewedAt).not.toBeNull();

      const again = await w.service.generate(w.owner, "terms", {
        replaceRevision: first.revision,
      });
      expect(again).toEqual({ id: first.id, versionNumber: 1, revision: first.revision + 1 });
      expect((await w.service.getVersion(w.owner, first.id)).reviewedAt).toBeNull();
      expect(w.audit.rows.at(-1)).toMatchObject({
        action: "legal.draft.update",
        after: { kind: "terms", versionNumber: 1 },
      });
    });
  });

  it("nu atinge o versiune publicată: face o ciornă nouă", async () => {
    await inWorld(async (w) => {
      const created = await w.service.createDraft(w.owner, "anpc");
      const saved = await w.service.saveDraft(w.owner, created.id, {
        title: "ANPC",
        content: "<p>Text publicat.</p>",
        expectedRevision: created.revision,
      });
      await w.service.markReviewed(w.owner, created.id, {
        note: "ok",
        expectedRevision: saved.revision,
      });
      await w.service.publish(w.owner, created.id, {
        changeSummary: "prima",
        expectedRevision: saved.revision,
      });
      const next = await w.service.generate(w.owner, "anpc");
      expect(next.versionNumber).toBe(2);
      expect(next.id).not.toBe(created.id);
      expect((await readPublishedLegal(w.tx, "anpc"))?.contentHtml).toBe("<p>Text publicat.</p>");
    });
  });

  it("o ciornă generată nu se publică, nici revizuită: are locuri de completat", async () => {
    await inWorld(async (w) => {
      const made = await w.service.generate(w.owner, "privacy");
      await w.service.markReviewed(w.owner, made.id, {
        note: "ok",
        expectedRevision: made.revision,
      });
      expect(
        await code(
          w.service.publish(w.owner, made.id, {
            changeSummary: "x",
            expectedRevision: made.revision,
          }),
        ),
      ).toBe("LEGAL_PLACEHOLDERS");
    });
  });

  it("spune ce date s-au schimbat de la generare, fără să regenereze", async () => {
    await inWorld(async (w) => {
      const made = await w.service.generate(w.owner, "terms");
      expect(await w.service.changedSinceGeneration(w.admin, made.id)).toEqual([]);
      const facts = fullLegalFacts();
      w.change({ ...facts, company: { ...facts.company, legalName: "Alt Nume" } });
      expect(await w.service.changedSinceGeneration(w.admin, made.id)).toEqual([
        "denumirea firmei",
      ]);
      expect((await w.service.getVersion(w.admin, made.id)).contentHtml).toContain(
        "Santinelă Comerț",
      );
      w.change({ ...facts, pickupEnabled: false });
      expect((await w.service.changedSinceGeneration(w.admin, made.id)).length).toBeGreaterThan(0);
      await expect(
        w.service.changedSinceGeneration(roleSubject("editor"), made.id),
      ).rejects.toThrow(ForbiddenError);
    });
  });

  it("o ciornă scrisă de mână nu are ce compara", async () => {
    await inWorld(async (w) => {
      const created = await w.service.createDraft(w.owner, "gdpr");
      expect(await w.service.changedSinceGeneration(w.owner, created.id)).toEqual([]);
    });
  });
});

describe("datele citite din setări și flag-uri", () => {
  it("vin din ce a completat magazinul; voucherele doar cu funcția și tratamentul fiscal", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await tx.setting.deleteMany({});
      await tx.featureFlag.deleteMany({});
      const cache = createFakeCache().cache;
      const settings = new SettingsService(createPrismaSettingsStore(tx as never), cache);
      const flags = new FeatureFlagService(createPrismaFeatureFlagStore(tx as never), cache);
      const read = (card: string | null = null) =>
        readLegalFacts({ settings, flags, cardProvider: async () => card });

      const empty = await read("demo");
      expect(empty.company.legalName).toBe("");
      expect(empty.company.address).toBe("");
      expect(empty.cardProvider).toBeNull();
      expect(empty.transfer).toBeNull();
      expect(empty.vouchers).toBeNull();
      expect(empty.countries).toEqual(["România"]);

      await settings.set("company.legalName", "Firma Probei");
      await settings.set("company.iban", "RO00PROBA");
      await settings.set("returns.windowDays", 45);
      await settings.set("vouchers.validityDays", 200);
      await flags.setEnabled("vouchers", true);
      expect((await read()).vouchers).toBeNull(); // fără tratament fiscal voucherele nu se vând
      await settings.set("vouchers.taxMode", "single_purpose");
      const filled = await read("netopia");
      expect(filled.company.legalName).toBe("Firma Probei");
      expect(filled.transfer).toEqual({ workdays: 3 });
      expect(filled.returnWindowDays).toBe(45);
      expect(filled.vouchers).toEqual({ validityDays: 200, withdrawalDays: 14 });
      expect(filled.cardProvider).toBe("netopia");
    });
  });
});
