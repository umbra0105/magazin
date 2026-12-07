import { getDb } from "@ecom/db";
import { DomainError } from "@ecom/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { roleSubject } from "../test-utils/cms-fixtures";
import { wipeLegalVersions } from "../test-utils/legal-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { LegalService } from "./legal-service";
import { readPublishedLegal } from "./public-reader";

/**
 * Scrieri simultane pe paginile legale, cu date COMISE și conexiuni separate (Faza 16d): cel mult o ciornă, o singură
 * publicare câștigă, iar versiunea publicată e mereu una singură. Singurul fișier care comite versiuni; golește tabela
 * înainte și după (jurnalul e în memorie, deci nu rămâne nimic în `audit_log`).
 */
const db = getDb();
const service = new LegalService({ db, audit: new AuditService(new MemoryAudit()) });
const owner = roleSubject("owner");

beforeEach(() => wipeLegalVersions(db));
afterAll(async () => {
  await wipeLegalVersions(db);
  await db.$disconnect();
});

const outcomes = async (attempts: Promise<unknown>[]) =>
  (await Promise.allSettled(attempts)).map((result) =>
    result.status === "fulfilled"
      ? "ok"
      : result.reason instanceof DomainError
        ? result.reason.code
        : String(result.reason),
  );

async function reviewedDraft(text: string) {
  const created = await service.createDraft(owner, "terms");
  const saved = await service.saveDraft(owner, created.id, {
    title: "Termeni",
    content: `<p>${text}</p>`,
    expectedRevision: created.revision,
  });
  await service.markReviewed(owner, created.id, { note: "ok", expectedRevision: saved.revision });
  return { id: created.id, revision: saved.revision };
}

const statuses = async () =>
  (
    await db.legalDocumentVersion.findMany({
      where: { document: { kind: "terms" } },
      orderBy: { versionNumber: "asc" },
      select: { status: true },
    })
  ).map((row) => row.status);

describe("scrieri simultane", () => {
  it("cinci cereri de ciornă nouă: una singură reușește", async () => {
    const results = await outcomes(
      Array.from({ length: 5 }, () => service.createDraft(owner, "terms")),
    );
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results.filter((r) => r === "LEGAL_DRAFT_EXISTS")).toHaveLength(4);
    expect(await statuses()).toEqual(["draft"]);
  });

  it("aceeași ciornă publicată de cinci ori deodată: o singură publicare", async () => {
    const first = await reviewedDraft("Prima formă.");
    await service.publish(owner, first.id, {
      changeSummary: "a",
      expectedRevision: first.revision,
    });
    const next = await reviewedDraft("A doua formă.");
    const results = await outcomes(
      Array.from({ length: 5 }, () =>
        service.publish(owner, next.id, { changeSummary: "b", expectedRevision: next.revision }),
      ),
    );
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results.filter((r) => r === "LEGAL_NOT_DRAFT")).toHaveLength(4);
    expect(await statuses()).toEqual(["superseded", "published"]);
    expect((await readPublishedLegal(db, "terms"))?.contentHtml).toBe("<p>A doua formă.</p>");
  });

  it("publicare și salvare deodată: ori se publică textul revizuit, ori salvarea șterge revizuirea", async () => {
    for (let round = 0; round < 6; round += 1) {
      await wipeLegalVersions(db);
      const made = await reviewedDraft("Textul revizuit.");
      const results = await outcomes([
        service.publish(owner, made.id, { changeSummary: "a", expectedRevision: made.revision }),
        service.saveDraft(owner, made.id, {
          title: "Termeni",
          content: "<p>Text strecurat.</p>",
          expectedRevision: made.revision,
        }),
      ]);
      const live = await readPublishedLegal(db, "terms");
      if (results[0] === "ok") {
        expect(live?.contentHtml).toBe("<p>Textul revizuit.</p>");
        expect(results[1]).toBe("LEGAL_NOT_DRAFT");
      } else {
        expect(results).toEqual(["LEGAL_DRAFT_CHANGED", "ok"]);
        expect(live).toBeNull();
      }
    }
  });
});
