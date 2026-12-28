import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/** Seed-ul conținutului: pagina de start publicată și cele trei meniuri, idempotent și fără să suprascrie nimic din admin. */
const db = getDb();
afterAll(() => db.$disconnect());

const run = <T>(fn: (tx: TestTx) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => {
    await tx.page.deleteMany({ where: { key: "home" } });
    await tx.menu.deleteMany({});
    return fn(tx);
  });

const state = async (tx: TestTx) => ({
  home: await tx.page.findUnique({ where: { key: "home" } }),
  menus: await tx.menu.findMany({
    orderBy: { key: "asc" },
    include: {
      items: { orderBy: { position: "asc" }, select: { label: true, linkType: true, url: true } },
    },
  }),
});

describe("seed-ul conținutului (prin runBaseSeed)", () => {
  it("creează pagina de start publicată, cu blocurile homepage-ului de azi, și meniurile cu legături spre rute existente", async () => {
    await run(async (tx) => {
      await runBaseSeed(tx);
      const { home, menus } = await state(tx);
      expect(home).toMatchObject({
        status: "published",
        slug: null,
        publishedSlug: null,
        publishedNoindex: false,
      });
      expect((home?.publishedContent as { type: string }[]).map((b) => b.type)).toEqual([
        "hero",
        "benefitsBar",
        "featuredCategories",
        "products",
        "brands",
      ]);
      expect(home?.draftContent).toEqual(home?.publishedContent);
      expect(menus.map((m) => [m.key, m.maxDepth, m.items.map((i) => i.url)])).toEqual([
        ["footer-info", 1, []],
        ["footer-legal", 1, ["/termeni-si-conditii", "/politica-de-confidentialitate"]],
        // prima coloană a subsolului în temele de aspect (mini-faza `tema-piatra-apa`); goală la instalare
        ["footer-services", 1, []],
        ["header-extra", 1, []],
      ]);
    });
  });

  it("a doua rulare nu schimbă nimic și nu suprascrie ce s-a modificat din admin", async () => {
    await run(async (tx) => {
      await runBaseSeed(tx);
      await tx.page.update({
        where: { key: "home" },
        data: { title: "Modificat de mine", draftContent: [] },
      });
      const legal = await tx.menu.findUniqueOrThrow({ where: { key: "footer-legal" } });
      await tx.menuItem.deleteMany({ where: { menuId: legal.id } });
      const before = await state(tx);
      await runBaseSeed(tx);
      expect(await state(tx)).toEqual(before);
    });
  });
});
