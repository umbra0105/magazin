import { getDb } from "@ecom/db";
import { ForbiddenError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "../rbac/catalog";
import { STOREFRONT_CHROME_TAG } from "../storefront/revalidation";
import { cmsWorld, makePage, roleSubject, uid, type CmsWorld } from "../test-utils/cms-fixtures";
import { inRolledBackTransaction } from "../test-utils/rollback";
import { CMS_TAG } from "./constants";
import { cmsIssuesOf, CmsError } from "./errors";

/**
 * Serviciul meniurilor pe Postgres real: permisiuni, legături sigure, ținte (pagină, categorie, colecție, marcă, produs)
 * ascunse în vitrină și marcate în admin când lipsesc, adâncime, audit și rezerva implicită.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const run = <T>(fn: (world: CmsWorld) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await cmsWorld(tx)));

const urlItem = (label: string, url: string, over: Record<string, unknown> = {}) => ({
  label,
  linkType: "url",
  url,
  targetId: null,
  openInNewTab: false,
  ...over,
});

const targetItem = (label: string, linkType: string, targetId: string) => ({
  label,
  linkType,
  targetId,
  url: null,
  openInNewTab: false,
});

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (
      error instanceof CmsError ||
      error instanceof ForbiddenError ||
      error instanceof ValidationError
    ) {
      return error.code;
    }
    throw error;
  }
};

async function targets(world: CmsWorld) {
  const page = await makePage(world);
  const category = await world.tx.category.create({
    data: { slug: `c-${uid()}`, name: "Pompe", path: `c-${uid()}` },
  });
  const brand = await world.tx.brand.create({ data: { slug: `m-${uid()}`, name: "Marca" } });
  const collection = await world.tx.collection.create({
    data: { slug: `col-${uid()}`, name: "Vară" },
  });
  const product = await world.tx.product.create({
    data: { slug: `p-${uid()}`, title: "Filtru", status: "active" },
  });
  return { page, category, brand, collection, product };
}

const footer = async (world: CmsWorld) => (await world.reader.getMenus())["footer-info"];

describe("permisiuni", () => {
  it("citirea și căutarea de ținte cer content.read, salvarea cere content.write", async () => {
    await run(async (world) => {
      for (const role of DEFAULT_ROLES) {
        const subject = roleSubject(role.key);
        const allowed = ["owner", "admin", "editor"].includes(role.key);
        const expected = allowed ? "ok" : "AUTH_FORBIDDEN";
        expect(await codeOf(world.menus.list(subject)), role.key).toBe(expected);
        expect(await codeOf(world.menus.searchTargets(subject, "page", "")), role.key).toBe(
          expected,
        );
        if (!allowed) {
          expect(await codeOf(world.menus.save(subject, "footer-info", [])), role.key).toBe(
            "AUTH_FORBIDDEN",
          );
        }
      }
      const viewer = roleSubject("editor", ["admin.access", "content.read"]);
      expect(await codeOf(world.menus.save(viewer, "footer-info", []))).toBe("AUTH_FORBIDDEN");
      expect(await world.tx.menu.count()).toBe(0);
      expect(world.audit.rows).toEqual([]);
    });
  });
});

describe("legăturile proprii", () => {
  it("acceptă căi interne și https; vitrina știe care sunt externe", async () => {
    await run(async (world) => {
      await world.menus.save(world.editor, "footer-info", [
        urlItem("Magazin", "/magazin"),
        urlItem("Partener", "https://partener.test/x", { openInNewTab: true }),
      ]);
      expect(await footer(world)).toMatchObject([
        { label: "Magazin", href: "/magazin", external: false, openInNewTab: false },
        { label: "Partener", href: "https://partener.test/x", external: true, openInNewTab: true },
      ]);
    });
  });

  it("javascript:, http:, adresele relative la protocol și goale se refuză; nimic nu se salvează", async () => {
    await run(async (world) => {
      for (const url of [
        "javascript:alert(1)",
        "JAVASCRIPT:x",
        "http://x.test",
        "//x.test",
        "data:x",
        "",
      ]) {
        const error = await world.menus
          .save(world.editor, "footer-info", [urlItem("bun", "/magazin"), urlItem("rău", url)])
          .catch((e: unknown) => e);
        expect(
          cmsIssuesOf(error).map((i) => i.path),
          url,
        ).toEqual(["items.1.url"]);
      }
      expect(await world.tx.menuItem.count()).toBe(0);
    });
  });

  it("un javascript: scris direct în bază nu ajunge în vitrină", async () => {
    await run(async (world) => {
      await world.menus.save(world.editor, "footer-info", [urlItem("ok", "/magazin")]);
      const menu = await world.tx.menu.findUniqueOrThrow({ where: { key: "footer-info" } });
      // baza refuză schemele străine; o cale cu bară inversă trece de CHECK, dar nu de regula vitrinei
      await world.tx.menuItem.create({
        data: { menuId: menu.id, position: 1, label: "rău", linkType: "url", url: "/\\x.test" },
      });
      expect((await footer(world)).map((i) => i.label)).toEqual(["ok"]);
    });
  });

  it("etichetă obligatorie, cel mult 30 de elemente, meniu necunoscut refuzat", async () => {
    await run(async (world) => {
      expect(
        await codeOf(world.menus.save(world.editor, "footer-info", [urlItem("  ", "/x")])),
      ).toBe("VALIDATION_ERROR");
      const many = Array.from({ length: 31 }, (_, i) => urlItem(`n${i}`, "/x"));
      expect(await codeOf(world.menus.save(world.editor, "footer-info", many))).toBe(
        "VALIDATION_ERROR",
      );
      expect(await codeOf(world.menus.save(world.editor, "sidebar", []))).toBe("CMS_MENU_UNKNOWN");
    });
  });
});

describe("ținte", () => {
  it("fiecare tip de țintă dă adresa ei", async () => {
    await run(async (world) => {
      const t = await targets(world);
      await world.menus.save(world.editor, "footer-info", [
        targetItem("pagina", "page", t.page.id),
        targetItem("categoria", "category", t.category.id),
        targetItem("marca", "brand", t.brand.id),
        targetItem("colectia", "collection", t.collection.id),
        targetItem("produsul", "product", t.product.id),
      ]);
      expect((await footer(world)).map((i) => i.href)).toEqual([
        `/${t.page.input.slug}`,
        `/categorie/${t.category.path}`,
        `/brand/${t.brand.slug}`,
        `/colectie/${t.collection.slug}`,
        `/produs/${t.product.slug}`,
      ]);
    });
  });

  it("o țintă ștearsă, nepublicată sau inexistentă ascunde elementul în vitrină și îl marchează în admin", async () => {
    await run(async (world) => {
      const t = await targets(world);
      const items = [
        targetItem("pagina", "page", t.page.id),
        targetItem("categoria", "category", t.category.id),
        targetItem("marca", "brand", t.brand.id),
        targetItem("colectia", "collection", t.collection.id),
        targetItem("produsul", "product", t.product.id),
        urlItem("rămâne", "/magazin"),
      ];
      await world.menus.save(world.editor, "footer-info", items);
      await world.pages.unpublish(world.editor, t.page.id);
      await world.tx.category.delete({ where: { id: t.category.id } });
      await world.tx.brand.delete({ where: { id: t.brand.id } });
      await world.tx.collection.delete({ where: { id: t.collection.id } });
      await world.tx.product.update({ where: { id: t.product.id }, data: { status: "draft" } });

      expect((await footer(world)).map((i) => i.label)).toEqual(["rămâne"]);
      const admin = (await world.menus.list(world.editor)).find((m) => m.key === "footer-info");
      expect(admin?.items.map((i) => i.missing)).toEqual([true, true, true, true, true, false]);

      // meniul cu ținte dispărute se poate salva mai departe; o țintă NOUĂ inexistentă, nu
      await world.menus.save(world.editor, "footer-info", items.slice(1));
      expect(
        await codeOf(
          world.menus.save(world.editor, "footer-info", [targetItem("x", "brand", "nu-exista")]),
        ),
      ).toBe("VALIDATION_ERROR");
    });
  });

  it("un produs șters (soft delete) nu produce legătură", async () => {
    await run(async (world) => {
      const t = await targets(world);
      await world.menus.save(world.editor, "footer-info", [
        targetItem("p", "product", t.product.id),
      ]);
      await world.tx.product.update({
        where: { id: t.product.id },
        data: { deletedAt: new Date() },
      });
      expect(await footer(world)).toEqual([]);
    });
  });

  it("pagina de start ca țintă duce la «/»", async () => {
    await run(async (world) => {
      const home = await world.pages.createHome(world.editor);
      await world.menus.save(world.editor, "header-extra", [targetItem("Acasă", "page", home.id)]);
      expect((await world.reader.getMenus())["header-extra"]).toMatchObject([{ href: "/" }]);
    });
  });

  it("o pagină încă nepublicată se poate pune în meniu, dar apare abia după publicare", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, {}, { publish: false });
      await world.menus.save(world.editor, "footer-info", [targetItem("nouă", "page", id)]);
      expect(await footer(world)).toEqual([]);
      await world.pages.publish(world.editor, id);
      expect((await footer(world)).map((i) => i.href)).toEqual([`/${input.slug}`]);
    });
  });

  it("căutarea de ținte întoarce doar id, etichetă și un detaliu public", async () => {
    await run(async (world) => {
      const t = await targets(world);
      await world.tx.productVariant.create({
        data: { productId: t.product.id, sku: `S-${uid()}`, price: 100, costPrice: 4242424 },
      });
      const found = await world.menus.searchTargets(world.editor, "product", "Filtru");
      const mine = found.find((row) => row.id === t.product.id);
      expect(mine && Object.keys(mine).sort()).toEqual(["detail", "id", "label"]);
      expect(JSON.stringify(found)).not.toContain("4242424");
    });
  });
});

describe("adâncimea", () => {
  const nested = [{ ...urlItem("părinte", "/a"), children: [urlItem("copil", "/b")] }];

  it("un meniu de adâncime 1 refuză subelemente; unul de adâncime 2 le păstrează ca arbore", async () => {
    await run(async (world) => {
      expect(await codeOf(world.menus.save(world.editor, "footer-info", nested))).toBe(
        "CMS_MENU_TOO_DEEP",
      );
      await world.tx.menu.create({ data: { key: "header-extra", maxDepth: 2 } });
      await world.menus.save(world.editor, "header-extra", nested);
      expect((await world.reader.getMenus())["header-extra"]).toMatchObject([
        { label: "părinte", children: [{ label: "copil", href: "/b" }] },
      ]);
    });
  });
});

describe("audit, cache și rezervă", () => {
  it("salvarea scrie cms.menu.update cu numere și tipuri, fără etichete și adrese, și invalidează cadrul vitrinei", async () => {
    await run(async (world) => {
      await world.menus.save(world.editor, "footer-info", [
        urlItem("eticheta-secreta", "/adresa-secreta"),
      ]);
      const [row] = world.audit.for("footer-info");
      expect(row).toMatchObject({
        action: "cms.menu.update",
        entity: "menu",
        actorId: world.editor.userId,
        after: { itemCount: 1, itemTypes: ["url"] },
      });
      expect(JSON.stringify(world.audit.rows)).not.toMatch(/secreta/);
      expect(world.invalidated).toEqual([[CMS_TAG, STOREFRONT_CHROME_TAG]]);
    });
  });

  it("fără rândul meniului (instalare fără seed) vitrina arată legăturile implicite; un meniu golit rămâne gol", async () => {
    await run(async (world) => {
      const menus = await world.reader.getMenus();
      expect(menus["footer-legal"].map((i) => i.href)).toEqual([
        "/termeni-si-conditii",
        "/politica-de-confidentialitate",
      ]);
      expect(menus["footer-info"]).toEqual([]);
      await world.menus.save(world.editor, "footer-legal", []);
      expect((await world.reader.getMenus())["footer-legal"]).toEqual([]);
    });
  });
});
