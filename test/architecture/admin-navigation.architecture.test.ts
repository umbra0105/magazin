import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ADMIN_NAV,
  CATALOG_ITEMS,
  CONTENT_ITEMS,
  CUSTOMERS_ITEMS,
  MONEY_ITEMS,
  ORDERS_ITEMS,
  SETTINGS_ITEMS,
  activeItemId,
} from "../../apps/web/src/lib/admin-nav";
import { LEGACY_ADMIN_ROUTES } from "../../apps/web/src/lib/admin-redirects";

/**
 * Navigația de admin (blocul 8c): meniul din stânga are GRUPURI care se deschid și se închid (primul: «Catalog»), cu
 * ecranele grupului ca sub-elemente; nu mai există bară de taburi. Garanții, pe sursa reală:
 *  1. fiecare element al grupului duce la o pagină care există, iar fiecare pagină de sub adresa grupului are un
 *     element evidențiat în meniu (editorul de produs, produsul nou și importul țin «Produse» evidențiat);
 *  2. bara de taburi și dosarul de rute `(tabs)` au dispărut, iar meniul desenează grupurile generic (săgeată,
 *     `aria-expanded`), nu cu cod special pentru «Catalog»;
 *  3. nicio sursă nu mai leagă de adresele vechi (ele există doar în tabelul de redirecturi).
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const ADMIN_PAGES = "apps/web/src/app/(admin)/admin";

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".git" || entry.startsWith(".next")) continue;
    if (entry === "test-results" || entry === "playwright-report" || entry === "local-data")
      continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const rel = (full: string): string => relative(root, full).replaceAll("\\", "/");
const read = (path: string): string => readFileSync(join(root, path), "utf8");

/** Toate ecranele meniului: un ecran ține de grupul în lista căruia e, nu de începutul adresei. */
const ALL_ITEMS = ADMIN_NAV.flatMap((entry) => entry.children ?? []);
const underPrefix = (url: string, prefix: string): boolean =>
  url === prefix || url.startsWith(`${prefix}/`);
const concrete = (url: string): string => url.replace(/\[[^\]]+\]/g, "x");

/** `…/admin/produse/stoc/[variantId]/page.tsx` → `/admin/produse/stoc/[variantId]` (grupurile de rute în paranteze nu intră în adresă). */
function adminPages(): { url: string; file: string }[] {
  return walk(join(root, ADMIN_PAGES))
    .map(rel)
    .filter((f) => f.endsWith("/page.tsx"))
    .map((file) => {
      const segments = file
        .slice(ADMIN_PAGES.length, -"/page.tsx".length)
        .split("/")
        .filter(Boolean);
      return {
        file,
        url: `/admin${segments
          .filter((s) => !/^\(.*\)$/.test(s))
          .map((s) => `/${s}`)
          .join("")}`,
      };
    });
}

describe("grupul «Catalog» din meniu", () => {
  const pages = adminPages();
  const group = ADMIN_NAV.find((entry) => entry.id === "catalog");

  it("fiecare element are o pagină care există", () => {
    const urls = new Set(pages.map((p) => p.url));
    for (const item of CATALOG_ITEMS) expect(urls.has(item.href), item.href).toBe(true);
  });

  it("fiecare pagină de sub adresa grupului are un element evidențiat (niciuna fără loc în meniu)", () => {
    const underGroup = pages.filter((p) => underPrefix(p.url, group?.href ?? "/nu-exista"));
    expect(underGroup.length).toBeGreaterThanOrEqual(CATALOG_ITEMS.length);
    for (const page of underGroup) {
      // segmentele dinamice se înlocuiesc cu o valoare oarecare
      expect(activeItemId(concrete(page.url), CATALOG_ITEMS), page.file).toBeDefined();
    }
  });

  it("paginile de produs (editor, produs nou, import, istoric) țin «Produse» evidențiat; ecranele proprii, elementul lor", () => {
    const highlighted = (url: string) =>
      activeItemId(url.replace(/\[[^\]]+\]/g, "x"), CATALOG_ITEMS);
    expect(highlighted("/admin/produse/[id]")).toBe("allProducts");
    expect(highlighted("/admin/produse/nou")).toBe("allProducts");
    expect(highlighted("/admin/produse/import")).toBe("allProducts");
    expect(highlighted("/admin/produse/import/istoric")).toBe("allProducts");
    expect(highlighted("/admin/produse/import/istoric/[id]")).toBe("allProducts");
    expect(highlighted("/admin/produse/stoc/[variantId]")).toBe("inventory");
    expect(highlighted("/admin/produse/fise-explodate/[id]")).toBe("partsDiagrams");
    // paginile reale chiar există la aceste adrese
    const urls = new Set(pages.map((p) => p.url));
    for (const url of [
      "/admin/produse/[id]",
      "/admin/produse/nou",
      "/admin/produse/import",
      "/admin/produse/import/istoric",
      "/admin/produse/import/istoric/[id]",
      "/admin/produse/stoc/[variantId]",
      "/admin/produse/fise-explodate/[id]",
    ]) {
      expect(urls.has(url), url).toBe(true);
    }
  });

  it("meniul are un singur grup pentru tot catalogul, iar niciun element nu e și intrare separată", () => {
    expect(ADMIN_NAV.filter((e) => e.children).map((e) => e.id)).toEqual([
      "orders",
      "money",
      "catalog",
      "customers",
      "marketing",
      "content",
      "reports",
      "settings",
    ]);
    const hrefs = ADMIN_NAV.map((e) => e.href);
    for (const item of CATALOG_ITEMS.filter((i) => i.href !== group?.href)) {
      expect(hrefs, item.href).not.toContain(item.href);
    }
    // toate elementele stau sub adresa grupului
    for (const item of CATALOG_ITEMS) {
      expect(underPrefix(item.href, group?.href ?? ""), item.href).toBe(true);
    }
  });
});

describe("grupul «Clienți» din meniu (Faza 15, același model ca «Catalog»)", () => {
  const group = ADMIN_NAV.find((entry) => entry.id === "customers");
  const pages = adminPages();

  it("fiecare element are o pagină care există; niciun element nu e și intrare separată", () => {
    const urls = new Set(pages.map((p) => p.url));
    expect(urls.has(group?.href ?? "/nu-exista")).toBe(true);
    for (const item of CUSTOMERS_ITEMS) expect(urls.has(item.href), item.href).toBe(true);
    for (const item of CUSTOMERS_ITEMS.filter((i) => i.href !== group?.href)) {
      expect(
        ADMIN_NAV.map((e) => e.href),
        item.href,
      ).not.toContain(item.href);
    }
  });

  it("fiecare pagină de sub adresa grupului are un element evidențiat; grupurile nu țin evidențiată lista", () => {
    const underGroup = pages.filter((p) => underPrefix(p.url, group?.href ?? "/nu-exista"));
    expect(underGroup.length).toBeGreaterThanOrEqual(CUSTOMERS_ITEMS.length);
    for (const page of underGroup) {
      expect(activeItemId(concrete(page.url), ALL_ITEMS), page.file).toBeDefined();
    }
    expect(activeItemId("/admin/clienti", CUSTOMERS_ITEMS)).toBe("customerList");
    expect(activeItemId("/admin/clienti/grupuri", CUSTOMERS_ITEMS)).toBe("customerGroups");
  });

  it("elementele cer permisiunea ecranului lor (meniul nu e securitate; paginile și acțiunile o verifică oricum)", () => {
    expect(Object.fromEntries(CUSTOMERS_ITEMS.map((item) => [item.id, item.permission]))).toEqual({
      customerList: "customers.read",
      customerGroups: "customers.read",
      contentContact: "contact.read",
      reviews: "reviews.read",
      loyaltyPoints: "loyalty.view",
      voucherList: "vouchers.view",
    });
  });
});

describe("grupul «Magazinul meu» din meniu (același model ca «Catalog»)", () => {
  const group = ADMIN_NAV.find((entry) => entry.id === "content");
  const pages = adminPages();

  it("are aspectul, conținutul și biblioteca de imagini, cu pagini care există; adresa grupului duce la o pagină", () => {
    expect(CONTENT_ITEMS.map((item) => [item.id, item.href, item.permission])).toEqual([
      ["siteEditor", "/admin/editor", "content.read"],
      ["appearance", "/admin/setari/aspect", "settings.read"],
      ["contentPackage", "/admin/continut/incarcare", "settings.write"],
      ["contentPages", "/admin/continut/pagini", "content.read"],
      ["contentMenus", "/admin/continut/meniuri", "content.read"],
      ["contentBlocks", "/admin/continut/blocuri", "content.read"],
      ["contentBanners", "/admin/continut/bannere", "content.read"],
      ["contentBlog", "/admin/continut/blog", "content.read"],
      ["contentPortfolio", "/admin/continut/lucrari", "content.read"],
      ["contentFaq", "/admin/continut/intrebari-frecvente", "content.read"],
      ["contentLegal", "/admin/continut/pagini-legale", "legal.read"],
      ["media", "/admin/media", "media.read"],
    ]);
    expect(CONTENT_ITEMS.find((item) => item.id === "contentFaq")?.feature).toBe("faq");
    expect(CONTENT_ITEMS.find((item) => item.id === "contentBlog")?.feature).toBe("blog");
    expect(CONTENT_ITEMS.find((item) => item.id === "contentPortfolio")?.feature).toBe("portfolio");
    const urls = new Set(pages.map((p) => p.url));
    expect(urls.has(group?.href ?? "/nu-exista")).toBe(true);
    for (const item of CONTENT_ITEMS) expect(urls.has(item.href), item.href).toBe(true);
  });

  it("editorul unei pagini și pagina nouă țin evidențiat «Pagini»", () => {
    expect(activeItemId("/admin/continut/pagini/x", CONTENT_ITEMS)).toBe("contentPages");
    expect(activeItemId("/admin/continut/pagini/nou", CONTENT_ITEMS)).toBe("contentPages");
    expect(activeItemId("/admin/continut/meniuri", CONTENT_ITEMS)).toBe("contentMenus");
    expect(activeItemId("/admin/continut/blocuri", CONTENT_ITEMS)).toBe("contentBlocks");
    expect(activeItemId("/admin/continut/bannere/nou", CONTENT_ITEMS)).toBe("contentBanners");
    expect(activeItemId("/admin/continut/pagini-legale/terms", CONTENT_ITEMS)).toBe("contentLegal");
  });

  it("blogul e element al grupului, nu intrare separată; ecranele lui țin evidențiat «Blog»", () => {
    expect(ADMIN_NAV.map((entry) => entry.id as string)).not.toContain("blog");
    expect(activeItemId("/admin/continut/blog/categorii", CONTENT_ITEMS)).toBe("contentBlog");
    expect(activeItemId("/admin/continut/blog/x", CONTENT_ITEMS)).toBe("contentBlog");
  });
});

describe("grupul «Comenzi» din meniu (același model ca «Catalog»)", () => {
  const group = ADMIN_NAV.find((entry) => entry.id === "orders");
  const pages = adminPages();

  it("fiecare element din «Comenzi» și «Bani» are o pagină care există, sub /admin/comenzi; niciun element nu e și intrare separată", () => {
    const urls = new Set(pages.map((p) => p.url));
    expect(urls.has(group?.href ?? "/nu-exista")).toBe(true);
    for (const item of [...ORDERS_ITEMS, ...MONEY_ITEMS]) {
      expect(urls.has(item.href), item.href).toBe(true);
      expect(underPrefix(item.href, group?.href ?? ""), item.href).toBe(true);
    }
    // ca la «Catalog»: primul element are adresa grupului; celelalte nu sunt și intrări separate de meniu
    for (const item of ORDERS_ITEMS.filter((i) => i.href !== group?.href)) {
      expect(
        ADMIN_NAV.map((e) => e.href),
        item.href,
      ).not.toContain(item.href);
    }
  });

  it("fiecare pagină de sub adresa grupului are un element evidențiat; detaliul comenzii ține «Comenzi», detaliul plății ține «Plăți»", () => {
    const underGroup = pages.filter((p) => underPrefix(p.url, group?.href ?? "/nu-exista"));
    expect(underGroup.length).toBeGreaterThanOrEqual(ORDERS_ITEMS.length + MONEY_ITEMS.length);
    for (const page of underGroup) {
      expect(activeItemId(concrete(page.url), ALL_ITEMS), page.file).toBeDefined();
    }
    expect(activeItemId("/admin/comenzi/x", ALL_ITEMS)).toBe("allOrders");
    expect(activeItemId("/admin/comenzi/plati/x", ALL_ITEMS)).toBe("payments");
    expect(activeItemId("/admin/comenzi/sabloane-email/x", ALL_ITEMS)).toBe("emailTemplates");
    expect(activeItemId("/admin/comenzi/oferte/nou", ALL_ITEMS)).toBe("offers");
    expect(activeItemId("/admin/comenzi/oferte/x", ALL_ITEMS)).toBe("offers");
  });

  it("elementele cer permisiunea ecranului lor (meniul nu e securitate, dar nu arată ce nu poți deschide)", () => {
    const byId = Object.fromEntries(
      [...ORDERS_ITEMS, ...MONEY_ITEMS].map((item) => [item.id, item.permission]),
    );
    expect(byId).toEqual({
      allOrders: "orders.read",
      payments: "payments.read",
      shipments: "orders.fulfill",
      codReconciliation: "orders.read",
      invoices: "invoices.read",
      uninvoiced: "invoices.read",
      returns: "returns.view",
      withdrawals: "returns.view",
      digitalAccess: "digital.view",
      offers: "orders.offers",
      installRequests: "orders.read",
    });
    // «Șabloane email» a trecut la «Setări», cu aceeași permisiune
    expect(SETTINGS_ITEMS.find((item) => item.id === "emailTemplates")?.permission).toBe(
      "email.read",
    );
    expect(ORDERS_ITEMS.find((item) => item.id === "installRequests")?.feature).toBe(
      "installationRequests",
    );
  });
});

describe("grupul «Setări» din meniu (același model ca «Catalog»)", () => {
  const group = ADMIN_NAV.find((entry) => entry.id === "settings");
  const pages = adminPages();

  it("fiecare element are o pagină care există, iar adresa grupului duce la o pagină", () => {
    const urls = new Set(pages.map((p) => p.url));
    expect(urls.has(group?.href ?? "/nu-exista")).toBe(true);
    for (const item of SETTINGS_ITEMS) {
      expect(urls.has(item.href), item.href).toBe(true);
      expect(
        ADMIN_NAV.map((e) => e.href),
        item.href,
      ).not.toContain(item.href);
    }
  });

  it("fiecare pagină de sub adresa grupului are un element evidențiat (în afară de pagina grupului, care redirecționează)", () => {
    const underGroup = pages.filter(
      (p) => underPrefix(p.url, group?.href ?? "/nu-exista") && p.url !== group?.href,
    );
    // fără «Aspect», care e la «Magazinul meu»
    expect(underGroup.length).toBeGreaterThanOrEqual(15);
    for (const page of underGroup) {
      expect(activeItemId(concrete(page.url), ALL_ITEMS), page.file).toBeDefined();
    }
  });

  it("elementul Aspect cere settings.read (ca pagina lui)", () => {
    expect(CONTENT_ITEMS.find((item) => item.id === "appearance")?.permission).toBe(
      "settings.read",
    );
  });
});

describe("fiecare pagină de admin are loc în meniu", () => {
  /** Paginile care nu au element de meniu: contul propriu, refuzul, previzualizările și adresele de grup care redirecționează. */
  const OFF_MENU = [
    "/admin",
    "/admin/acces-interzis",
    "/admin/contul-meu",
    "/admin/continut",
    "/admin/marketing",
    "/admin/rapoarte",
    "/admin/setari",
    "/admin/[...slug]",
  ];

  it("în afara lor, fiecare adresă are un ecran evidențiat; niciun ecran nu apare de două ori", () => {
    const pages = adminPages().filter(
      (p) => !OFF_MENU.includes(p.url) && !underPrefix(p.url, "/admin/previzualizare"),
    );
    expect(pages.length).toBeGreaterThan(ALL_ITEMS.length);
    for (const page of pages) {
      expect(activeItemId(concrete(page.url), ALL_ITEMS), page.file).toBeDefined();
    }
    expect(new Set(ALL_ITEMS.map((item) => item.href)).size).toBe(ALL_ITEMS.length);
    expect(new Set(ALL_ITEMS.map((item) => item.id)).size).toBe(ALL_ITEMS.length);
  });
});

describe("bara de taburi a dispărut; grupurile sunt generice", () => {
  it("fără AdminTabBar, fără dosarul (tabs), fără eticheta barei", () => {
    expect(existsSync(join(root, "apps/web/src/components/admin/admin-tab-bar.tsx"))).toBe(false);
    const files = walk(join(root, "apps", "web", "src")).map(rel);
    expect(files.some((f) => f.includes("/(tabs)/"))).toBe(false);
    const offenders: string[] = [];
    for (const file of files.filter((f) => /\.[tj]sx?$/.test(f))) {
      const text = readFileSync(join(root, file), "utf8");
      if (/AdminTabBar|admin-tab-bar|productTabsLabel|PRODUCT_TABS|\(tabs\)/.test(text)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("meniul desenează orice grup cu săgeată și aria-expanded, din datele ADMIN_NAV (nu cod special pentru «Catalog»)", () => {
    // în cod, fără comentarii: un cuvânt dintr-un comentariu nu dovedește că atributul e pus
    const sidebar = read("apps/web/src/components/admin/sidebar-nav.tsx")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(sidebar).toMatch(/aria-expanded=\{/);
    expect(sidebar).toMatch(/aria-controls=\{/);
    expect(sidebar).toMatch(/hidden=\{/);
    expect(sidebar).toMatch(/item\.children/);
    expect(sidebar).toMatch(/pathInGroup\(/);
    // fără ramuri speciale pentru un anumit grup sau element (pictograma grupului stă în harta de pictograme, nu într-o condiție)
    expect(sidebar).not.toMatch(/===\s*["']catalog["']|allProducts|inventory|partsDiagrams/);
    const layout = read("apps/web/src/app/(admin)/admin/layout.tsx");
    expect(layout).toMatch(/children/);
    expect(layout).not.toMatch(/catalog/i);
  });
});

describe("adresele vechi există doar în tabelul de redirecturi", () => {
  // și în regex-uri (`/\/admin\/stoc$/`), nu doar în șiruri
  const OLD =
    /(?:["'`]|\/\\)?\/admin(?:\/|\\\/)(?:categorii|branduri|atribute|unitati-de-masura|fise-explodate|stoc|plati|utilizatori)(?=[/?"'`$\\\s)]|$)/;
  const ALLOWED = new Set([
    "apps/web/src/lib/admin-redirects.ts",
    "apps/web/src/lib/admin-redirects.test.ts",
    "e2e/admin-navigation.spec.ts",
  ]);

  it("nicio sursă (aplicație, pachete, teste E2E) nu leagă de ele", () => {
    const files = ["apps", "packages", "e2e", "scripts"]
      .flatMap((dir) => walk(join(root, dir)))
      .map(rel)
      .filter((f) => /\.[cm]?[jt]sx?$/.test(f) && !ALLOWED.has(f));
    expect(files.length).toBeGreaterThan(200);
    const offenders: string[] = [];
    for (const file of files) {
      readFileSync(join(root, file), "utf8")
        .split("\n")
        .forEach((line, index) => {
          if (OLD.test(line)) offenders.push(`${file}:${index + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    expect(offenders).toEqual([]);
  });

  it("detectorul prinde adresele vechi și lasă pe cele noi", () => {
    for (const bad of [
      'href="/admin/stoc"',
      "`/admin/stoc/${id}`",
      '"/admin/categorii?edit=1"',
      "'/admin/fise-explodate/x'",
    ]) {
      expect(OLD.test(bad), bad).toBe(true);
    }
    for (const good of [
      'href="/admin/produse/stoc"',
      "`/admin/produse/categorii?edit=1`",
      '"/admin/stocuri-vechi"',
    ]) {
      expect(OLD.test(good), good).toBe(false);
    }
  });

  it("tabelul de redirecturi e singurul loc cu ele și acoperă exact adresele detectate", () => {
    expect(LEGACY_ADMIN_ROUTES.map((r) => r.from).sort()).toEqual(
      [
        "/admin/atribute",
        "/admin/branduri",
        "/admin/categorii",
        "/admin/fise-explodate",
        "/admin/plati",
        "/admin/recenzii",
        "/admin/reduceri",
        "/admin/stoc",
        "/admin/unitati-de-masura",
        "/admin/utilizatori",
      ].sort(),
    );
  });
});
