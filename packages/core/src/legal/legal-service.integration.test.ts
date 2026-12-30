import { getDb } from "@ecom/db";
import { DomainError, ForbiddenError, UnauthenticatedError, ValidationError } from "@ecom/shared";
import { legalTitlesRo } from "@ecom/shared/legal-texts-ro";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { CMS_TAG } from "../cms/constants";
import { STOREFRONT_CHROME_TAG } from "../storefront/revalidation";
import { roleSubject } from "../test-utils/cms-fixtures";
import { wipeLegalVersions } from "../test-utils/legal-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { LEGAL_TAG } from "./constants";
import { LegalService } from "./legal-service";
import { readPublishedLegal, readPublishedLegalVersions } from "./public-reader";

/**
 * Paginile legale (Faza 16d), pe Postgres real, în tranzacție anulată: drepturi în serviciu, text curățat, revizuirea care
 * cade la orice modificare, regulile de publicare, un singur publicat pe tip, audit fără text. Ceasul e injectat, relativ la
 * acum. Versiunile existente pe baza de test se golesc în tranzacție (nu se presupune o bază goală și nici seed).
 */
const db = getDb();
afterAll(() => db.$disconnect());

const SECRET = "Textul de probă care nu are voie în jurnal";
const TEXT = `<p>${SECRET}.</p>`;

async function world(tx: TestTx) {
  await wipeLegalVersions(tx);
  const audit = new MemoryAudit();
  const invalidated: string[][] = [];
  let clock = new Date();
  const service = new LegalService({
    db: tx,
    audit: new AuditService(audit),
    invalidate: (tags) => {
      invalidated.push([...tags]);
    },
    now: () => clock,
  });
  const owner = roleSubject("owner");
  const admin = roleSubject("admin");
  return {
    tx,
    audit,
    invalidated,
    service,
    owner,
    admin,
    tick: (ms: number) => {
      clock = new Date(clock.getTime() + ms);
      return clock;
    },
    now: () => clock,
  };
}
type World = Awaited<ReturnType<typeof world>>;

const inWorld = (fn: (w: World) => Promise<void>) =>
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

/** O ciornă cu text salvat; întoarce id-ul și revizia curentă. */
async function draft(w: World, content = TEXT, title = "Termeni de probă") {
  const created = await w.service.createDraft(w.owner, "terms");
  const saved = await w.service.saveDraft(w.owner, created.id, {
    title,
    content,
    expectedRevision: created.revision,
  });
  return { id: created.id, revision: saved.revision, versionNumber: created.versionNumber };
}

async function reviewed(w: World, content = TEXT, title = "Termeni de probă") {
  const made = await draft(w, content, title);
  await w.service.markReviewed(w.owner, made.id, {
    note: "Av. Probă, verificat",
    expectedRevision: made.revision,
  });
  return made;
}

async function publish(w: World, content = TEXT) {
  const made = await reviewed(w, content);
  await w.service.publish(w.owner, made.id, {
    changeSummary: "Schimbare de probă",
    expectedRevision: made.revision,
  });
  return made;
}

const publishInput = (revision: number) => ({
  changeSummary: "Schimbare de probă",
  expectedRevision: revision,
});

/**
 * Clientul tranzacției (și al oricărei tranzacții deschise din el) în care scrierea care publică aruncă. Restul merge pe
 * baza reală, deci anularea înlocuirii o face chiar Postgres.
 */
function failingOnPublish(client: TestTx, refused: () => void): TestTx {
  const bind = (target: object, key: string | symbol): unknown => {
    const value = Reflect.get(target, key) as unknown;
    return typeof value === "function" ? value.bind(target) : value;
  };
  return new Proxy(client, {
    get(target, key) {
      if (key === "$transaction" && "$transaction" in target) {
        const open = bind(target, key) as (fn: (tx: TestTx) => unknown, o?: unknown) => unknown;
        return (fn: (tx: TestTx) => unknown, options?: unknown) =>
          open((tx) => fn(failingOnPublish(tx, refused)), options);
      }
      if (key !== "legalDocumentVersion") return bind(target, key);
      const delegate = target.legalDocumentVersion;
      return new Proxy(delegate, {
        get(model, method) {
          if (method !== "update") return bind(model, method);
          return (args: Parameters<typeof delegate.update>[0]) => {
            if (args.data.status === "published") {
              refused();
              throw new Error("scriere picată de probă");
            }
            return delegate.update(args);
          };
        },
      });
    },
  });
}

describe("drepturi, verificate în serviciu", () => {
  it.each(["manager", "editor", "support", "warehouse", "accountant"])(
    "%s nu vede și nu scrie paginile legale",
    async (role) => {
      await inWorld(async (w) => {
        const made = await reviewed(w);
        const who = roleSubject(role);
        for (const attempt of [
          w.service.overview(who),
          w.service.history(who, "terms"),
          w.service.getVersion(who, made.id),
          w.service.versionByNumber(who, "terms", 1),
          w.service.createDraft(who, "privacy"),
          w.service.saveDraft(who, made.id, { title: "x", content: TEXT, expectedRevision: 2 }),
          w.service.markReviewed(who, made.id, { note: "x", expectedRevision: made.revision }),
          w.service.publish(who, made.id, publishInput(made.revision)),
        ]) {
          await expect(attempt).rejects.toThrow(ForbiddenError);
        }
        expect((await w.service.getVersion(w.owner, made.id)).status).toBe("draft");
      });
    },
  );

  it("fără utilizator: refuz", async () => {
    await inWorld(async (w) => {
      await expect(w.service.overview(null)).rejects.toThrow(UnauthenticatedError);
      await expect(w.service.createDraft(null, "terms")).rejects.toThrow(UnauthenticatedError);
    });
  });

  it("Admin scrie ciorne, dar nu marchează «revizuit juridic» și nu publică", async () => {
    await inWorld(async (w) => {
      const created = await w.service.createDraft(w.admin, "terms");
      const saved = await w.service.saveDraft(w.admin, created.id, {
        title: "Termeni",
        content: TEXT,
        expectedRevision: created.revision,
      });
      await expect(
        w.service.markReviewed(w.admin, created.id, {
          note: "x",
          expectedRevision: saved.revision,
        }),
      ).rejects.toThrow(ForbiddenError);
      await w.service.markReviewed(w.owner, created.id, {
        note: "Av. Probă",
        expectedRevision: saved.revision,
      });
      await expect(
        w.service.publish(w.admin, created.id, publishInput(saved.revision)),
      ).rejects.toThrow(ForbiddenError);
      expect(await readPublishedLegal(w.tx, "terms")).toBeNull();
    });
  });
});

describe("ciorne", () => {
  it("prima ciornă: versiunea 1, titlul implicit, fără text; a doua e refuzată cât prima există", async () => {
    await inWorld(async (w) => {
      const created = await w.service.createDraft(w.owner, "returns");
      const read = await w.service.getVersion(w.owner, created.id);
      expect(read).toMatchObject({
        kind: "returns",
        versionNumber: 1,
        status: "draft",
        title: legalTitlesRo.returns,
        contentHtml: "",
        reviewedAt: null,
      });
      expect(await code(w.service.createDraft(w.owner, "returns"))).toBe("LEGAL_DRAFT_EXISTS");
    });
  });

  it("un tip necunoscut e refuzat", async () => {
    await inWorld(async (w) => {
      await expect(w.service.createDraft(w.owner, "altceva")).rejects.toThrow(ValidationError);
    });
  });

  it("textul se curăță: fără script, fără imagini, fără evenimente", async () => {
    await inWorld(async (w) => {
      const made = await draft(
        w,
        `<p onclick="x()">Bun</p><script>rau()</script><img data-media-id="abcdefgh12345678" alt="x"><h2>Titlu</h2>`,
      );
      const read = await w.service.getVersion(w.owner, made.id);
      expect(read.contentHtml).toBe("<p>Bun</p><h2>Titlu</h2>");
    });
  });

  it("o legătură nepermisă refuză salvarea, la câmpul textului", async () => {
    await inWorld(async (w) => {
      const made = await draft(w);
      for (const href of ["javascript:alert(1)", "http://nesigur.example"]) {
        await expect(
          w.service.saveDraft(w.owner, made.id, {
            title: "Termeni de probă",
            content: `<p><a href="${href}">x</a></p>`,
            expectedRevision: made.revision,
          }),
        ).rejects.toThrow(ValidationError);
      }
      expect((await w.service.getVersion(w.owner, made.id)).contentHtml).toBe(TEXT);
    });
  });

  it("revizia crește doar la o schimbare; o salvare identică nu scrie nimic", async () => {
    await inWorld(async (w) => {
      const made = await draft(w);
      const entries = w.audit.rows.length;
      const again = await w.service.saveDraft(w.owner, made.id, {
        title: "Termeni de probă",
        content: TEXT,
        expectedRevision: made.revision,
      });
      expect(again.revision).toBe(made.revision);
      expect(w.audit.rows).toHaveLength(entries);
    });
  });

  it("o revizie veche e refuzată: altcineva a salvat între timp", async () => {
    await inWorld(async (w) => {
      const made = await draft(w);
      expect(
        await code(
          w.service.saveDraft(w.owner, made.id, {
            title: "Alt titlu",
            content: TEXT,
            expectedRevision: made.revision - 1,
          }),
        ),
      ).toBe("LEGAL_DRAFT_CHANGED");
      expect(
        await code(
          w.service.markReviewed(w.owner, made.id, {
            note: "x",
            expectedRevision: made.revision - 1,
          }),
        ),
      ).toBe("LEGAL_DRAFT_CHANGED");
    });
  });

  it("revizuirea se pune pe ciornă, cu nota și momentul, și cade la orice modificare a textului", async () => {
    await inWorld(async (w) => {
      const made = await reviewed(w);
      expect(await w.service.getVersion(w.owner, made.id)).toMatchObject({
        status: "draft",
        reviewNote: "Av. Probă, verificat",
        reviewedAt: w.now(),
        reviewedByUserId: w.owner.userId,
        publishedAt: null,
      });
      await w.service.saveDraft(w.owner, made.id, {
        title: "Termeni de probă",
        content: "<p>Alt text.</p>",
        expectedRevision: made.revision,
      });
      expect(await w.service.getVersion(w.owner, made.id)).toMatchObject({
        reviewedAt: null,
        reviewNote: null,
        reviewedByUserId: null,
      });
    });
  });

  it("și schimbarea doar a titlului șterge revizuirea", async () => {
    await inWorld(async (w) => {
      const made = await reviewed(w);
      await w.service.saveDraft(w.owner, made.id, {
        title: "Titlu schimbat",
        content: TEXT,
        expectedRevision: made.revision,
      });
      expect((await w.service.getVersion(w.owner, made.id)).reviewedAt).toBeNull();
    });
  });

  it("revizuirea cere o notă", async () => {
    await inWorld(async (w) => {
      const made = await draft(w);
      await expect(
        w.service.markReviewed(w.owner, made.id, { note: "  ", expectedRevision: made.revision }),
      ).rejects.toThrow(ValidationError);
    });
  });
});

describe("regulile de publicare", () => {
  it("fără «revizuit juridic»: refuz, iar pagina nu devine publică", async () => {
    await inWorld(async (w) => {
      const made = await draft(w);
      expect(await code(w.service.publish(w.owner, made.id, publishInput(made.revision)))).toBe(
        "LEGAL_NOT_REVIEWED",
      );
      expect(await readPublishedLegal(w.tx, "terms")).toBeNull();
    });
  });

  it("revizuire pe un text, publicare după altă salvare: refuz", async () => {
    await inWorld(async (w) => {
      const made = await reviewed(w);
      const saved = await w.service.saveDraft(w.owner, made.id, {
        title: "Termeni de probă",
        content: "<p>Text strecurat după revizuire.</p>",
        expectedRevision: made.revision,
      });
      expect(await code(w.service.publish(w.owner, made.id, publishInput(made.revision)))).toBe(
        "LEGAL_DRAFT_CHANGED",
      );
      expect(await code(w.service.publish(w.owner, made.id, publishInput(saved.revision)))).toBe(
        "LEGAL_NOT_REVIEWED",
      );
    });
  });

  it.each([
    ["fără text", ""],
    ["doar o linie", "<hr>"],
    ["doar spații", "<p> &nbsp; </p>"],
  ])("o pagină goală (%s) nu se publică", async (_what, content) => {
    await inWorld(async (w) => {
      const made = await reviewed(w, content);
      expect(await code(w.service.publish(w.owner, made.id, publishInput(made.revision)))).toBe(
        "LEGAL_EMPTY",
      );
    });
  });

  it.each([
    ["în text", "<p>CUI: [de completat: CUI]</p>", "Termeni"],
    ["rupt de etichete", "<p>[de <strong>completat</strong>: sediul]</p>", "Termeni"],
    ["cu spații nedespărțite", "<p>[de&nbsp;completat: telefonul]</p>", "Termeni"],
    ["cu litere mari", "<p>[DE COMPLETAT: emailul]</p>", "Termeni"],
    ["fără paranteza de închidere", "<p>[de completat: emailul</p>", "Termeni"],
    ["în titlu", "<p>Text.</p>", "Termeni [de completat: numele]"],
    [
      "într-un atribut al legăturii",
      '<p><a href="/contact" title="[de completat: x]">x</a></p>',
      "Termeni",
    ],
  ])("un loc «de completat» %s oprește publicarea", async (_what, content, title) => {
    await inWorld(async (w) => {
      const made = await reviewed(w, content, title);
      expect(await code(w.service.publish(w.owner, made.id, publishInput(made.revision)))).toBe(
        "LEGAL_PLACEHOLDERS",
      );
      expect(await readPublishedLegal(w.tx, "terms")).toBeNull();
    });
  });

  it("publicarea cere rezumatul schimbării", async () => {
    await inWorld(async (w) => {
      const made = await reviewed(w);
      await expect(
        w.service.publish(w.owner, made.id, {
          changeSummary: " ",
          expectedRevision: made.revision,
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  it("un text strecurat direct în bază, necurățat, nu se publică", async () => {
    await inWorld(async (w) => {
      const made = await draft(w);
      await w.tx.legalDocumentVersion.update({
        where: { id: made.id },
        data: { contentHtml: "<p>x</p><script>rau()</script>" },
      });
      await w.tx.legalDocumentVersion.update({
        where: { id: made.id },
        data: { reviewedAt: w.now(), reviewedByUserId: "u", reviewNote: "n" },
      });
      expect(await code(w.service.publish(w.owner, made.id, publishInput(made.revision)))).toBe(
        "LEGAL_DRAFT_CHANGED",
      );
    });
  });

  it("publicată: intră în vigoare în momentul publicării și devine vizibilă; etichetele se invalidează", async () => {
    await inWorld(async (w) => {
      const made = await reviewed(w);
      const at = w.tick(90_000);
      w.invalidated.length = 0;
      await w.service.publish(w.owner, made.id, publishInput(made.revision));
      const read = await w.service.getVersion(w.owner, made.id);
      expect(read).toMatchObject({ status: "published", publishedAt: at, effectiveFrom: at });
      expect(await readPublishedLegal(w.tx, "terms")).toEqual({
        kind: "terms",
        versionNumber: 1,
        title: "Termeni de probă",
        contentHtml: TEXT,
        effectiveFrom: at,
      });
      expect(w.invalidated).toEqual([[LEGAL_TAG, CMS_TAG, STOREFRONT_CHROME_TAG]]);
    });
  });

  it("o versiune publicată nu se mai editează, nu se mai revizuiește și nu se republică", async () => {
    await inWorld(async (w) => {
      const made = await publish(w);
      // pe rând: scrieri simultane pe aceeași tranzacție de test și-ar încurca punctele de salvare
      for (const attempt of [
        () =>
          w.service.saveDraft(w.owner, made.id, {
            title: "x",
            content: TEXT,
            expectedRevision: made.revision,
          }),
        () =>
          w.service.markReviewed(w.owner, made.id, { note: "x", expectedRevision: made.revision }),
        () => w.service.publish(w.owner, made.id, publishInput(made.revision)),
      ]) {
        expect(await code(attempt())).toBe("LEGAL_NOT_DRAFT");
      }
    });
  });

  it("versiunea 2 o înlocuiește pe 1 în aceeași tranzacție; textul vechi rămâne de citit", async () => {
    await inWorld(async (w) => {
      const first = await publish(w, "<p>Prima formă.</p>");
      const created = await w.service.createDraft(w.owner, "terms");
      expect(created.versionNumber).toBe(2);
      // ciorna nouă pornește de la versiunea publicată, fără revizuirea ei
      expect(await w.service.getVersion(w.owner, created.id)).toMatchObject({
        contentHtml: "<p>Prima formă.</p>",
        title: "Termeni de probă",
        reviewedAt: null,
      });
      const saved = await w.service.saveDraft(w.owner, created.id, {
        title: "Termeni de probă",
        content: "<p>A doua formă.</p>",
        expectedRevision: created.revision,
      });
      // ciorna nu se vede public
      expect((await readPublishedLegal(w.tx, "terms"))?.contentHtml).toBe("<p>Prima formă.</p>");
      await w.service.markReviewed(w.owner, created.id, {
        note: "Av. Probă",
        expectedRevision: saved.revision,
      });
      await w.service.publish(w.owner, created.id, publishInput(saved.revision));

      expect((await readPublishedLegal(w.tx, "terms"))?.contentHtml).toBe("<p>A doua formă.</p>");
      const history = await w.service.history(w.owner, "terms");
      expect(history.map((v) => [v.versionNumber, v.status])).toEqual([
        [2, "published"],
        [1, "superseded"],
      ]);
      expect((await w.service.versionByNumber(w.owner, "terms", 1))?.contentHtml).toBe(
        "<p>Prima formă.</p>",
      );
      expect((await w.service.getVersion(w.owner, first.id)).status).toBe("superseded");
    });
  });

  it("dacă publicarea versiunii noi eșuează la scriere, cea veche rămâne publicată", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const w = await world(tx);
      await publish(w, "<p>Prima formă.</p>");
      const next = await reviewed(w, "<p>A doua formă.</p>");
      // aceeași bază, dar scrierea care publică pică: înlocuirea celei vechi trebuie anulată odată cu ea
      let refused = 0;
      const service = new LegalService({
        db: failingOnPublish(tx, () => (refused += 1)),
        audit: new AuditService(new MemoryAudit()),
      });
      await expect(service.publish(w.owner, next.id, publishInput(next.revision))).rejects.toThrow(
        "scriere picată de probă",
      );
      expect(refused).toBe(1);
      expect((await readPublishedLegal(tx, "terms"))?.contentHtml).toBe("<p>Prima formă.</p>");
      expect((await w.service.getVersion(w.owner, next.id)).status).toBe("draft");
    });
  });
});

describe("citirea publică și starea din listă", () => {
  it("ciorna, chiar revizuită, nu e publică", async () => {
    await inWorld(async (w) => {
      await reviewed(w);
      expect(await readPublishedLegal(w.tx, "terms")).toBeNull();
      expect(await readPublishedLegalVersions(w.tx)).toEqual([]);
    });
  });

  it("lista publică ține doar versiunea publicată: nici cea înlocuită, nici ciorna care o urmează", async () => {
    await inWorld(async (w) => {
      await publish(w);
      await publish(w, "<p>A doua.</p>");
      await w.service.createDraft(w.owner, "terms");
      expect(
        (await readPublishedLegalVersions(w.tx)).map((row) => [row.kind, row.versionNumber]),
      ).toEqual([["terms", 2]]);
      expect((await readPublishedLegal(w.tx, "terms"))?.versionNumber).toBe(2);
    });
  });

  it("o versiune cerută după număr e exact aceea; o ciornă sau un număr inexistent nu dau nimic", async () => {
    await inWorld(async (w) => {
      await publish(w, "<p>Prima.</p>");
      await publish(w, "<p>A doua.</p>");
      await w.service.createDraft(w.owner, "terms");
      for (const [number, text] of [
        [1, "<p>Prima.</p>"],
        [2, "<p>A doua.</p>"],
      ] as const) {
        const found = await w.service.versionByNumber(w.owner, "terms", number);
        expect([found?.versionNumber, found?.contentHtml]).toEqual([number, text]);
      }
      for (const missing of [3, 4, 0, 1.5]) {
        expect(await w.service.versionByNumber(w.owner, "terms", missing)).toBeNull();
      }
      expect(await w.service.versionByNumber(w.owner, "privacy", 1)).toBeNull();
    });
  });

  it("lista celor șase tipuri, cu publicata și ciorna fiecăruia", async () => {
    await inWorld(async (w) => {
      await publish(w);
      const at = w.now();
      await w.service.createDraft(w.owner, "terms");
      const privacy = await w.service.createDraft(w.owner, "privacy");
      const saved = await w.service.saveDraft(w.owner, privacy.id, {
        title: "Confidențialitate",
        content: TEXT,
        expectedRevision: privacy.revision,
      });
      await w.service.markReviewed(w.owner, privacy.id, {
        note: "ok",
        expectedRevision: saved.revision,
      });
      const overview = await w.service.overview(w.admin);
      expect(overview.map((item) => item.kind)).toEqual([
        "terms",
        "privacy",
        "cookies",
        "returns",
        "gdpr",
        "anpc",
      ]);
      expect(overview[0]).toMatchObject({
        published: { versionNumber: 1, publishedAt: at },
        draft: { versionNumber: 2, reviewed: false },
      });
      expect(overview[1]).toMatchObject({ published: null, draft: { reviewed: true } });
      expect(overview[2]).toMatchObject({ published: null, draft: null });
      expect(await readPublishedLegalVersions(w.tx)).toEqual([
        { kind: "terms", versionNumber: 1, title: "Termeni de probă", publishedAt: at },
      ]);
    });
  });
});

describe("jurnalul de audit", () => {
  it("primește doar identificatori, tipul și numărul versiunii, niciodată texte sau note", async () => {
    await inWorld(async (w) => {
      await publish(w);
      expect(w.audit.rows.map((row) => row.action)).toEqual([
        "legal.draft.create",
        "legal.draft.update",
        "legal.review",
        "legal.publish",
      ]);
      const dump = JSON.stringify(w.audit.rows);
      for (const secret of [SECRET, "Termeni de probă", "Av. Probă", "Schimbare de probă"]) {
        expect(dump).not.toContain(secret);
      }
      for (const row of w.audit.rows) {
        expect(row.after).toEqual({ kind: "terms", versionNumber: 1 });
      }
    });
  });
});

describe("politica de retur cere formularul de retragere", () => {
  /** O ciornă de retur, revizuită, cu textul dat. */
  async function reviewedReturns(w: World, content: string) {
    const created = await w.service.createDraft(w.owner, "returns");
    const saved = await w.service.saveDraft(w.owner, created.id, {
      title: "Politica de retur",
      content,
      expectedRevision: created.revision,
    });
    await w.service.markReviewed(w.owner, created.id, {
      note: "Av. Probă",
      expectedRevision: saved.revision,
    });
    return { id: created.id, revision: saved.revision };
  }

  it.each([
    ["fără niciun titlu", "<p>Reguli de retur.</p>"],
    ["cu textul într-un paragraf", "<p>Formular de retragere</p>"],
    ["cu alt titlu", "<h2>Formularul de retur</h2><p>Către</p>"],
    ["cu titlul de nivel 3", "<h3>Formular de retragere</h3><p>Către</p>"],
    ["cu titlul într-un citat", "<blockquote><h2>Formular de retragere</h2></blockquote>"],
  ])("%s: publicarea e refuzată și nimic nu devine public", async (_what, content) => {
    await inWorld(async (w) => {
      const made = await reviewedReturns(w, content);
      await expect(
        w.service.publish(w.owner, made.id, publishInput(made.revision)),
      ).rejects.toThrow(/Formular de retragere/);
      expect(await readPublishedLegal(w.tx, "returns")).toBeNull();
    });
  });

  it("cu titlul, publicarea merge", async () => {
    await inWorld(async (w) => {
      const made = await reviewedReturns(
        w,
        "<p>Reguli.</p><h2>Formular de retragere</h2><p>Către magazin</p>",
      );
      await w.service.publish(w.owner, made.id, publishInput(made.revision));
      expect(await readPublishedLegal(w.tx, "returns")).not.toBeNull();
    });
  });
});
