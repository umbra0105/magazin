import { describe, expect, it } from "vitest";
import { CATALOG_ITEMS, MARKETING_ITEMS, ORDERS_ITEMS, SETTINGS_ITEMS } from "./admin-nav";
import { LEGACY_ADMIN_ROUTES, legacyAdminRedirects } from "./admin-redirects";

describe("redirecturile adreselor vechi de admin", () => {
  it("fiecare adresă veche duce permanent (308) la elementul nou, păstrând restul căii", () => {
    expect(legacyAdminRedirects()).toEqual(
      LEGACY_ADMIN_ROUTES.map(({ from, to }) => ({
        source: `${from}/:path*`,
        destination: `${to}/:path*`,
        permanent: true,
      })),
    );
  });

  it("acoperă exact cele zece adrese mutate (șase sub «Produse», plățile sub «Comenzi», conturile sub «Setări», reducerile și recenziile sub «Marketing»)", () => {
    expect(LEGACY_ADMIN_ROUTES).toEqual([
      { from: "/admin/categorii", to: "/admin/produse/categorii" },
      { from: "/admin/branduri", to: "/admin/produse/branduri" },
      { from: "/admin/atribute", to: "/admin/produse/atribute" },
      { from: "/admin/unitati-de-masura", to: "/admin/produse/unitati-de-masura" },
      { from: "/admin/fise-explodate", to: "/admin/produse/fise-explodate" },
      { from: "/admin/stoc", to: "/admin/produse/stoc" },
      { from: "/admin/plati", to: "/admin/comenzi/plati" },
      { from: "/admin/utilizatori", to: "/admin/setari/utilizatori" },
      { from: "/admin/reduceri", to: "/admin/marketing/reduceri" },
      { from: "/admin/recenzii", to: "/admin/marketing/recenzii" },
    ]);
  });

  it("destinația fiecărei redirecționări e un element real al unui grup din meniu", () => {
    const tabHrefs = new Set(
      [...CATALOG_ITEMS, ...ORDERS_ITEMS, ...SETTINGS_ITEMS, ...MARKETING_ITEMS].map(
        (item) => item.href,
      ),
    );
    for (const { to } of LEGACY_ADMIN_ROUTES) expect(tabHrefs.has(to), to).toBe(true);
  });

  it("nicio adresă veche nu mai e un element al grupului și nicio sursă nu se repetă", () => {
    const tabHrefs = new Set([...CATALOG_ITEMS, ...ORDERS_ITEMS].map((item) => item.href));
    const sources = LEGACY_ADMIN_ROUTES.map((r) => r.from);
    for (const from of sources) expect(tabHrefs.has(from), from).toBe(false);
    expect(new Set(sources).size).toBe(sources.length);
  });
});
