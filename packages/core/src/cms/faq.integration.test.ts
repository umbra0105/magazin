import { getDb } from "@ecom/db";
import { DomainError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { roleSubject } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { CMS_TAG } from "./constants";
import { cmsIssuesOf } from "./errors";
import { readPublicFaq } from "./faq-public";
import { FaqService } from "./faq-service";
import { readMenus } from "./menu-read";

/**
 * Întrebările frecvente (Faza 16c), pe Postgres real, în tranzacție anulată: constrângeri, drepturi în serviciu, răspuns
 * curățat fără imagini, doar publicatele în vitrină, ordine pe categorii, audit fără texte. Legăturile de meniu spre o
 * funcție oprită nu se desenează.
 */
const db = getDb();
afterAll(() => db.$disconnect());

function world(tx: TestTx) {
  const audit = new MemoryAudit();
  const invalidated: string[][] = [];
  return {
    tx,
    audit,
    invalidated,
    editor: roleSubject("editor"),
    reader: roleSubject("editor", ["admin.access", "content.read"]),
    manager: roleSubject("manager"),
    faq: new FaqService({
      db: tx,
      audit: new AuditService(audit),
      invalidate: (tags) => {
        invalidated.push([...tags]);
      },
    }),
  };
}

type World = ReturnType<typeof world>;

const run = <T>(fn: (context: World) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => {
    await tx.faq.deleteMany({});
    await tx.faqCategory.deleteMany({});
    return fn(world(tx));
  });

const input = (over: Record<string, unknown> = {}) => ({
  question: "Cât durează livrarea?",
  answer: "<p>Două zile.</p>",
  categoryId: null,
  status: "published",
  ...over,
});

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
};

const issues = async (promise: Promise<unknown>): Promise<string[]> => {
  try {
    await promise;
    return [];
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    return cmsIssuesOf(error).map((issue) => issue.path);
  }
};

const shown = async (c: World) =>
  (await readPublicFaq(c.tx)).map((group) => [group.name, group.items.map((i) => i.question)]);

describe("constrângerile tabelelor", () => {
  const insert = (row: { question: string | null; answer: string | null; status: string | null }) =>
    inRolledBackTransaction(
      db,
      (tx) => tx.$executeRaw`INSERT INTO faq (id, question, answer, status, "updatedAt")
        VALUES (${`f${Math.random().toString(36).slice(2)}`}, ${row.question}, ${row.answer}, ${row.status}, now())`,
    );
  const valid = { question: "De ce?", answer: "<p>Pentru că.</p>", status: "draft" };

  it("acceptă un rând valid și refuză fiecare coloană obligatorie nulă", async () => {
    await expect(insert(valid)).resolves.toBe(1);
    for (const column of ["question", "answer", "status"] as const) {
      await expect(insert({ ...valid, [column]: null }), column).rejects.toThrow(/null|faq/i);
    }
  });

  it("întrebarea și răspunsul nu sunt goale, starea e din listă", async () => {
    await expect(insert({ ...valid, question: "  " })).rejects.toThrow("faq_lengths_check");
    await expect(insert({ ...valid, question: "a".repeat(301) })).rejects.toThrow(
      "faq_lengths_check",
    );
    await expect(insert({ ...valid, answer: "" })).rejects.toThrow("faq_lengths_check");
    await expect(insert({ ...valid, status: "ascunsă" })).rejects.toThrow("faq_status_check");
  });
});

describe("întrebările", () => {
  it("răspunsul se curăță la scriere (fără imagini), o legătură nepermisă refuză, câmpurile goale refuză", async () => {
    await run(async (c) => {
      const { id } = await c.faq.create(
        c.editor,
        input({ answer: '<p onclick="x()">Da<img data-media-id="cmedia0000000000000001"></p>' }),
      );
      expect((await c.tx.faq.findUniqueOrThrow({ where: { id } })).answer).toBe("<p>Da</p>");
      const create = (over: Record<string, unknown>) => issues(c.faq.create(c.editor, input(over)));
      expect(await create({ answer: '<a href="http://x.test">x</a>' })).toContain("answer");
      expect(await create({ answer: "<p></p>" })).toContain("answer");
      expect(await create({ question: " " })).toContain("question");
      expect(await create({ categoryId: "nu-exista" })).toContain("categoryId");
      expect(await create({ status: "altceva" })).toContain("status");
    });
  });

  it("vitrina vede doar publicatele, pe categorii în ordine, cele fără categorie la urmă", async () => {
    await run(async (c) => {
      const delivery = await c.faq.createCategory(c.editor, { name: "Livrare" });
      const returns = await c.faq.createCategory(c.editor, { name: "Retur" });
      await c.faq.createCategory(c.editor, { name: "Goală" });
      await c.faq.create(c.editor, input({ question: "Fără categorie?" }));
      const first = await c.faq.create(
        c.editor,
        input({ question: "Prima?", categoryId: delivery.id }),
      );
      const second = await c.faq.create(
        c.editor,
        input({ question: "A doua?", categoryId: delivery.id }),
      );
      await c.faq.create(
        c.editor,
        input({ question: "Ciornă?", categoryId: returns.id, status: "draft" }),
      );
      expect(await shown(c)).toEqual([
        ["Livrare", ["Prima?", "A doua?"]],
        [null, ["Fără categorie?"]],
      ]);
      await c.faq.move(c.editor, second.id, "up");
      await c.faq.moveCategory(c.editor, returns.id, "up");
      expect((await shown(c))[0]).toEqual(["Livrare", ["A doua?", "Prima?"]]);
      expect((await c.faq.overview(c.editor)).groups.map((g) => g.name)).toEqual([
        "Retur",
        "Livrare",
        "Goală",
        null,
      ]);
      await c.faq.update(c.editor, first.id, input({ question: "Prima?", status: "draft" }));
      expect(JSON.stringify(await shown(c))).not.toContain("Prima?");
    });
  });

  it("ștergerea unei categorii păstrează întrebările, la «Fără categorie»", async () => {
    await run(async (c) => {
      const category = await c.faq.createCategory(c.editor, { name: "Temporară" });
      const { id } = await c.faq.create(c.editor, input({ categoryId: category.id }));
      await c.faq.deleteCategory(c.editor, category.id);
      expect((await c.tx.faq.findUniqueOrThrow({ where: { id } })).categoryId).toBeNull();
      await c.faq.delete(c.editor, id);
      expect(await codeOf(c.faq.get(c.editor, id))).toBe("CMS_FAQ_NOT_FOUND");
    });
  });

  it("drepturi: cu `content.read` doar se citește; fără el nimic", async () => {
    await run(async (c) => {
      const category = await c.faq.createCategory(c.editor, { name: "X" });
      const { id } = await c.faq.create(c.editor, input());
      await c.faq.overview(c.reader);
      await c.faq.get(c.reader, id);
      for (const write of [
        () => c.faq.create(c.reader, input()),
        () => c.faq.update(c.reader, id, input()),
        () => c.faq.move(c.reader, id, "up"),
        () => c.faq.delete(c.reader, id),
        () => c.faq.createCategory(c.reader, { name: "Y" }),
        () => c.faq.renameCategory(c.reader, category.id, { name: "Y" }),
        () => c.faq.moveCategory(c.reader, category.id, "up"),
        () => c.faq.deleteCategory(c.reader, category.id),
      ]) {
        expect(await codeOf(write())).toBe("AUTH_FORBIDDEN");
      }
      expect(await codeOf(c.faq.overview(c.manager))).toBe("AUTH_FORBIDDEN");
    });
  });

  it("jurnalul primește doar identificatori și stări, iar fiecare scriere invalidează conținutul", async () => {
    await run(async (c) => {
      const { id } = await c.faq.create(
        c.editor,
        input({ question: "Întrebare-santinelă?", answer: "<p>Răspuns-santinelă</p>" }),
      );
      await c.faq.update(c.editor, id, input({ question: "Alta-santinelă?" }));
      await c.faq.delete(c.editor, id);
      expect(c.audit.rows.map((row) => row.action)).toEqual([
        "cms.faq.create",
        "cms.faq.update",
        "cms.faq.delete",
      ]);
      expect(JSON.stringify(c.audit.rows)).not.toContain("santinelă");
      expect(c.invalidated).toEqual([[CMS_TAG], [CMS_TAG], [CMS_TAG]]);
    });
  });
});

describe("legăturile de meniu spre funcțiile oprite", () => {
  it("o adresă proprie spre blog sau întrebări nu se desenează cât flag-ul ei e oprit", async () => {
    await run(async (c) => {
      await c.tx.menu.deleteMany({});
      const menu = await c.tx.menu.create({ data: { key: "footer-info" } });
      const urls = ["/blog", "/blog/articol", "/intrebari-frecvente", "/blogul-meu", "/magazin"];
      for (const [position, url] of urls.entries()) {
        await c.tx.menuItem.create({
          data: { menuId: menu.id, position, label: url, linkType: "url", url },
        });
      }
      const flag = (key: string, enabled: boolean) =>
        c.tx.featureFlag.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });
      const hrefs = async () =>
        (await readMenus(c.tx))
          .find((m) => m.key === "footer-info")
          ?.items.map((item) => item.href);
      await flag("blog", false);
      await flag("faq", false);
      expect(await hrefs()).toEqual([null, null, null, "/blogul-meu", "/magazin"]);
      await flag("blog", true);
      expect(await hrefs()).toEqual(["/blog", "/blog/articol", null, "/blogul-meu", "/magazin"]);
      await flag("faq", true);
      expect(await hrefs()).toEqual(urls);
    });
  });
});
