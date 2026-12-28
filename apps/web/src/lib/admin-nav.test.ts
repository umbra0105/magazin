import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, can, type PermissionSubject } from "@ecom/core";
import type { FeatureKey } from "@ecom/core";
import {
  ADMIN_NAV,
  CATALOG_ITEMS,
  activeItemId,
  breadcrumbsFor,
  itemHref,
  navEntryForPath,
  pathInGroup,
  visibleItems,
  visibleNav,
  type AdminNavEntry,
} from "./admin-nav";

const subjectFor = (roleKey: string): PermissionSubject => {
  const role = DEFAULT_ROLES.find((r) => r.key === roleKey);
  return {
    userId: `u-${roleKey}`,
    email: `${roleKey}@test.invalid`,
    roles: [roleKey],
    permissions: new Set(role?.permissions ?? []),
  };
};

const visibilityFor = (roleKey: string, enabled: FeatureKey[] = []) => {
  const subject = subjectFor(roleKey);
  return {
    can: (p: Parameters<typeof can>[1]) => can(subject, p),
    isEnabled: (f: FeatureKey) => enabled.includes(f),
  };
};

const idsFor = (roleKey: string, enabled: FeatureKey[] = []) =>
  visibleNav(ADMIN_NAV, visibilityFor(roleKey, enabled)).map((e) => e.id);

const contentFor = (roleKey: string, enabled: FeatureKey[] = []) =>
  visibleNav(ADMIN_NAV, visibilityFor(roleKey, enabled))
    .find((e) => e.id === "content")
    ?.children?.map((item) => item.id) ?? [];

const customersFor = (roleKey: string) =>
  visibleNav(ADMIN_NAV, visibilityFor(roleKey))
    .find((e) => e.id === "customers")
    ?.children?.map((item) => item.id) ?? [];

const settingsFor = (roleKey: string) =>
  visibleNav(ADMIN_NAV, visibilityFor(roleKey))
    .find((e) => e.id === "settings")
    ?.children?.map((item) => item.id) ?? [];

const reportsFor = (roleKey: string) =>
  visibleNav(ADMIN_NAV, visibilityFor(roleKey))
    .find((e) => e.id === "reports")
    ?.children?.map((item) => item.id) ?? [];

describe("grupul «Rapoarte» (Faza 20a): un singur element de meniu, ecranele după permisiune", () => {
  const READS = [
    "reportsSales",
    "customerSales",
    "reportsStock",
    "reportsReturns",
    "reportsDiscounts",
    "reportsCustomers",
    "reportsLate",
  ];

  it("Contabilul vede toate rapoartele, inclusiv TVA, dar nu configurarea (cere settings.write)", () => {
    expect(reportsFor("accountant")).toEqual([
      ...READS.slice(0, 5),
      "reportsVat",
      ...READS.slice(5),
    ]);
    expect(reportsFor("accountant")).not.toContain("reportsScheduled");
  });

  it("Managerul vede rapoartele cu numere, fără TVA (sume în bani)", () => {
    expect(reportsFor("manager")).toEqual(READS);
  });

  it("Owner vede tot, cu configurarea rapoartelor programate la sfârșit", () => {
    const owner = reportsFor("owner");
    expect(owner).toEqual([
      ...READS.slice(0, 5),
      "reportsVat",
      ...READS.slice(5),
      "reportsScheduled",
    ]);
  });

  it("Suport, Depozit și Editor nu au grupul; grupul duce la primul element permis", () => {
    for (const role of ["support", "warehouse", "editor"]) {
      expect(idsFor(role), role).not.toContain("reports");
      expect(reportsFor(role), role).toEqual([]);
    }
    const group = visibleNav(ADMIN_NAV, visibilityFor("accountant")).find(
      (e) => e.id === "reports",
    );
    expect(group?.href).toBe("/admin/rapoarte/vanzari");
  });

  it("adresele nu se repetă; în afara /admin/rapoarte sunt doar cele trei mutate din «Clienți»", () => {
    const group = ADMIN_NAV.find((e) => e.id === "reports");
    const hrefs = group?.children?.map((c) => c.href) ?? [];
    expect(hrefs.filter((href) => !href.startsWith("/admin/rapoarte/"))).toEqual([
      "/admin/clienti/vanzari",
      "/admin/clienti/puncte/datorie",
      "/admin/clienti/vouchere/datorie",
    ]);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe("visibleNav", () => {
  it("cu toate flag-urile oprite, funcțiile opționale lipsesc din meniu (Owner)", () => {
    const ids = idsFor("owner");
    for (const hidden of ["reviews", "vouchers"]) {
      expect(ids, hidden).not.toContain(hidden);
    }
    expect(contentFor("owner")).not.toContain("contentBlog");
    expect(ids).toContain("orders");
    expect(settingsFor("owner")).toEqual(expect.arrayContaining(["users", "roles"]));
  });

  it("«Utilizatori» și «Roluri» stau în grupul «Setări», doar cu users.manage (Owner și Admin)", () => {
    for (const role of ["owner", "admin"]) {
      expect(settingsFor(role), role).toEqual(expect.arrayContaining(["users", "roles"]));
    }
    for (const role of ["manager", "editor", "support", "warehouse", "accountant"]) {
      expect(settingsFor(role), role).not.toContain("users");
      expect(settingsFor(role), role).not.toContain("roles");
    }
  });

  it("flag-ul pornit arată funcția; doar cea pornită", () => {
    const ids = idsFor("owner", ["blog"]);
    expect(contentFor("owner", ["blog"])).toContain("contentBlog");
    expect(ids).not.toContain("reviews");
    expect(ids).not.toContain("blog");
  });

  it("ascunde intrările fără permisiune: Suport nu vede catalogul, setări, utilizatori, audit", () => {
    const ids = idsFor("support");
    expect(ids).toEqual(expect.arrayContaining(["dashboard", "orders", "customers"]));
    for (const hidden of ["catalog", "settings", "users", "audit", "reports", "discounts"]) {
      expect(ids, hidden).not.toContain(hidden);
    }
  });

  it("permisiunea ȘI flag-ul trebuie să fie îndeplinite: Editor vede blogul doar cu flag pornit", () => {
    expect(contentFor("editor")).not.toContain("contentBlog");
    expect(contentFor("editor", ["blog"])).toContain("contentBlog");
    // Depozit nu are content.read: nu vede blogul nici cu flag pornit.
    expect(contentFor("warehouse", ["blog"])).not.toContain("contentBlog");
    expect(contentFor("warehouse", ["blog"])).not.toContain("contentPages");
  });

  it("«Lucrări» apare în «Conținut» doar cu funcția pornită și cu drept de conținut", () => {
    expect(contentFor("owner")).not.toContain("contentPortfolio");
    expect(contentFor("editor")).not.toContain("contentPortfolio");
    expect(contentFor("editor", ["portfolio"])).toContain("contentPortfolio");
    expect(contentFor("support", ["portfolio"])).not.toContain("contentPortfolio");
    expect(contentFor("warehouse", ["portfolio"])).not.toContain("contentPortfolio");
  });

  it("mesajele de contact (date personale) stau la «Clienți»: Suportul le vede, fără nicio pagină de conținut; Editorul și Depozitul nu", () => {
    expect(customersFor("support")).toContain("contentContact");
    expect(contentFor("support", ["blog", "faq"]).filter((id) => id.startsWith("content"))).toEqual(
      [],
    );
    expect(customersFor("editor")).not.toContain("contentContact");
    expect(customersFor("warehouse")).not.toContain("contentContact");
    for (const role of ["owner", "admin", "manager"]) {
      expect(customersFor(role), role).toContain("contentContact");
    }
  });

  it("paginile legale: doar rolurile cu legal.read (Owner și Admin)", () => {
    for (const role of ["owner", "admin"]) expect(contentFor(role), role).toContain("contentLegal");
    for (const role of ["manager", "editor", "support", "warehouse", "accountant"]) {
      expect(contentFor(role, ["blog", "faq"]), role).not.toContain("contentLegal");
    }
  });

  it("Panoul e vizibil oricărui rol cu acces în admin", () => {
    for (const role of DEFAULT_ROLES) expect(idsFor(role.key), role.key).toContain("dashboard");
  });

  it("fiecare intrare cu permisiune folosește o permisiune din catalog", () => {
    const known = new Set(DEFAULT_ROLES.flatMap((r) => r.permissions));
    for (const entry of ADMIN_NAV) {
      if (entry.permission) expect(known.has(entry.permission), entry.id).toBe(true);
    }
  });
});

const marketingFor = (roleKey: string, enabled: FeatureKey[] = []) =>
  visibleNav(ADMIN_NAV, visibilityFor(roleKey, enabled))
    .find((e) => e.id === "marketing")
    ?.children?.map((item) => item.id) ?? [];

describe("«Audit SEO» în grupul «Marketing» (Faza 17d)", () => {
  it("apare fără flag, doar cu marketing.read (Owner, Admin, Manager); ceilalți nu-l văd", () => {
    for (const role of ["owner", "admin", "manager"]) {
      expect(marketingFor(role), role).toContain("seoAudit");
    }
    for (const role of ["support", "warehouse", "editor", "accountant"]) {
      expect(marketingFor(role), role).not.toContain("seoAudit");
    }
  });
});

describe("«Analytics» în grupul «Marketing» (Faza 17d)", () => {
  it("apare doar cu flag-ul analytics pornit ȘI cu marketing.read; ceilalți nu-l văd", () => {
    for (const role of ["owner", "admin", "manager"]) {
      expect(marketingFor(role), role).not.toContain("analytics");
      expect(marketingFor(role, ["analytics"]), role).toContain("analytics");
    }
    for (const role of ["support", "warehouse", "editor", "accountant"]) {
      expect(marketingFor(role, ["analytics"]), role).not.toContain("analytics");
    }
  });
});

describe("«Feed Merchant» în grupul «Marketing» (Faza 17d)", () => {
  it("apare doar cu flag-ul merchantFeed pornit ȘI cu marketing.read (Owner, Admin, Manager)", () => {
    for (const role of ["owner", "admin", "manager"]) {
      expect(marketingFor(role), role).not.toContain("merchantFeed");
      expect(marketingFor(role, ["merchantFeed"]), role).toContain("merchantFeed");
    }
    for (const role of ["support", "warehouse", "editor", "accountant"]) {
      expect(marketingFor(role, ["merchantFeed"]), role).not.toContain("merchantFeed");
    }
  });

  it("e un element al grupului (nu o intrare nouă de meniu): același grup «Marketing», fără bară de taburi", () => {
    const ids = idsFor("owner", ["merchantFeed"]);
    expect(ids).not.toContain("merchantFeed");
    expect(ids.filter((id) => id === "marketing")).toHaveLength(1);
  });
});

describe("navEntryForPath", () => {
  it("alege intrarea cu prefixul cel mai lung", () => {
    expect(navEntryForPath("/admin/comenzi/123")?.id).toBe("orders");
    expect(navEntryForPath("/admin")?.id).toBe("dashboard");
    expect(navEntryForPath("/admin/necunoscut")?.id).toBe("dashboard");
  });
  it("nu confundă prefixe de nume (/admin/comenzile)", () => {
    expect(navEntryForPath("/admin/comenzile")?.id).toBe("dashboard");
  });
  it("tot ce e sub /admin/produse aparține grupului «Catalog»", () => {
    for (const path of [
      "/admin/produse",
      "/admin/produse/stoc",
      "/admin/produse/nou",
      "/admin/produse/cm123",
      "/admin/produse/import/istoric",
    ]) {
      expect(navEntryForPath(path)?.id, path).toBe("catalog");
    }
  });
});

describe("pathInGroup: grupul se deschide singur pe paginile ecranelor lui", () => {
  it("ecranele din lista grupului și tot ce e sub ele; nu confundă prefixe de nume", () => {
    expect(pathInGroup("/admin/produse", "catalog")).toBe(true);
    expect(pathInGroup("/admin/produse/stoc/abc", "catalog")).toBe(true);
    expect(pathInGroup("/admin/produse/nou", "catalog")).toBe(true);
    expect(pathInGroup("/admin/produsele", "catalog")).toBe(false);
    expect(pathInGroup("/admin/media", "catalog")).toBe(false);
    expect(pathInGroup("/admin", "catalog")).toBe(false);
  });
});

describe("breadcrumbsFor", () => {
  const label = (id: string) => `L:${id}`;
  it("Panou pentru /admin, fără link pe ultima migă", () => {
    expect(breadcrumbsFor("/admin", label, "Panou")).toEqual([{ label: "Panou", href: null }]);
  });
  it("Panou › secțiune pentru o secțiune", () => {
    // «Clienți» e grup: pe adresa lui se vede elementul implicit (lista clienților)
    expect(breadcrumbsFor("/admin/clienti", label, "Panou")).toEqual([
      { label: "Panou", href: "/admin" },
      { label: "L:customers", href: "/admin/clienti" },
      { label: "L:customerList", href: null },
    ]);
  });
  it("grupul și ecranul cu același nume apar o singură dată (Acasă › Comenzi)", () => {
    const same = (id: string) => (id === "orders" || id === "allOrders" ? "Comenzi" : id);
    expect(breadcrumbsFor("/admin/comenzi", same, "Acasă")).toEqual([
      { label: "Acasă", href: "/admin" },
      { label: "Comenzi", href: null },
    ]);
    expect(breadcrumbsFor("/admin/comenzi/abc", same, "Acasă")).toEqual([
      { label: "Acasă", href: "/admin" },
      { label: "Comenzi", href: "/admin/comenzi" },
      { label: "abc", href: null },
    ]);
  });
  it("Panou › secțiune › id, cu segmentul decodat și linkuri intermediare", () => {
    expect(breadcrumbsFor("/admin/clienti/ABC%20123?x=1", label, "Panou")).toEqual([
      { label: "Panou", href: "/admin" },
      { label: "L:customers", href: "/admin/clienti" },
      { label: "L:customerList", href: "/admin/clienti" },
      { label: "ABC 123", href: null },
    ]);
  });
  it("o cale care nu aparține niciunei secțiuni (404) are o singură migă fixă, nu slug-ul brut", () => {
    expect(
      breadcrumbsFor(
        "/admin/pagina-care-nu-exista",
        label,
        "Panou",
        undefined,
        undefined,
        "Pagină negăsită",
      ),
    ).toEqual([
      { label: "Panou", href: "/admin" },
      { label: "Pagină negăsită", href: null },
    ]);
    // mai multe segmente necunoscute dau tot o singură migă
    expect(
      breadcrumbsFor("/admin/a/b/c", label, "Panou", undefined, undefined, "Pagină negăsită").map(
        (crumb) => crumb.label,
      ),
    ).toEqual(["Panou", "Pagină negăsită"]);
    // fără eticheta de 404, comportamentul vechi (segmentele decodate) rămâne
    expect(breadcrumbsFor("/admin/zzz", label, "Panou")[1]).toEqual({ label: "zzz", href: null });
  });
  it("un etichetator de segmente poate înlocui „nou” și id-urile tehnice", () => {
    const labeler = (section: string | null, raw: string) =>
      section === "allProducts" ? (raw === "nou" ? "Produs nou" : "Editare produs") : null;
    expect(breadcrumbsFor("/admin/produse/nou", label, "Panou", undefined, labeler)).toEqual([
      { label: "Panou", href: "/admin" },
      { label: "L:catalog", href: "/admin/produse" },
      { label: "L:allProducts", href: "/admin/produse" },
      { label: "Produs nou", href: null },
    ]);
    expect(breadcrumbsFor("/admin/produse/cm123", label, "Panou", undefined, labeler)[3]).toEqual({
      label: "Editare produs",
      href: null,
    });
    // alte secțiuni rămân neschimbate
    expect(breadcrumbsFor("/admin/clienti/ABC", label, "Panou", undefined, labeler)[3]).toEqual({
      label: "ABC",
      href: null,
    });
  });
  it("în afara adminului nu produce firimituri; segment cu % invalid nu aruncă", () => {
    expect(breadcrumbsFor("/cont", label, "Panou")).toEqual([]);
    expect(() => breadcrumbsFor("/admin/comenzi/%E0%A4%A", label, "Panou")).not.toThrow();
  });
});

const itemIdsFor = (roleKey: string, enabled: FeatureKey[] = []) =>
  visibleItems(CATALOG_ITEMS, visibilityFor(roleKey, enabled)).map((t) => t.id);

describe("grupul «Catalog»: o singură intrare de meniu, ecranele ca sub-elemente", () => {
  it("meniul are un singur grup pentru tot ce ține de catalog; biblioteca media nu ține de el", () => {
    const ids = ADMIN_NAV.map((e) => e.id);
    for (const moved of [
      "allProducts",
      "products",
      "categories",
      "collections",
      "brands",
      "attributes",
      "measureUnits",
      "partsDiagrams",
      "inventory",
      "warehouses",
    ]) {
      expect(ids, moved).not.toContain(moved);
    }
    expect(ids.filter((id) => id === "catalog")).toHaveLength(1);
    expect(ids).not.toContain("media");
    expect(ADMIN_NAV.find((e) => e.id === "content")?.children?.map((c) => c.id)).toContain(
      "media",
    );
    expect(CATALOG_ITEMS.map((t) => t.id as string)).not.toContain("media");
  });

  it("sub-elementele, în ordinea cerută, toate sub /admin/produse, fiecare cu adresă proprie", () => {
    expect(CATALOG_ITEMS.map((t) => t.id)).toEqual([
      "allProducts",
      "categories",
      "collections",
      "brands",
      "attributes",
      "measureUnits",
      "partsDiagrams",
      "inventory",
      "warehouses",
      "nirImport",
    ]);
    expect(CATALOG_ITEMS.map((t) => t.href)).toEqual([
      "/admin/produse",
      "/admin/produse/categorii",
      "/admin/produse/colectii",
      "/admin/produse/branduri",
      "/admin/produse/atribute",
      "/admin/produse/unitati-de-masura",
      "/admin/produse/fise-explodate",
      "/admin/produse/stoc",
      "/admin/produse/depozite",
      "/admin/produse/import-nir",
    ]);
    expect(ADMIN_NAV.find((e) => e.id === "catalog")?.children).toBe(CATALOG_ITEMS);
    // grupul stă după «Bani» și înainte de «Clienți»
    const order = ADMIN_NAV.map((e) => e.id);
    expect(order.indexOf("catalog")).toBe(order.indexOf("money") + 1);
    expect(order.indexOf("customers")).toBe(order.indexOf("catalog") + 1);
  });

  it("Owner, Admin, Manager și Depozit văd toate elementele (Fișele explodate doar cu flag-ul pornit)", () => {
    for (const role of ["owner", "admin", "manager", "warehouse"]) {
      // importul prețurilor NIR cere `products.cost.import`: doar Owner și Admin îl văd (Faza 15)
      const nir = role === "owner" || role === "admin" ? ["nirImport"] : [];
      expect(itemIdsFor(role), role).toEqual([
        "allProducts",
        "categories",
        "collections",
        "brands",
        "attributes",
        "measureUnits",
        "inventory",
        ...nir,
      ]);
      expect(itemIdsFor(role, ["partsDiagrams"]), role).toEqual([
        "allProducts",
        "categories",
        "collections",
        "brands",
        "attributes",
        "measureUnits",
        "partsDiagrams",
        "inventory",
        ...nir,
      ]);
    }
  });

  it("«Depozite» apare doar cu flag-ul multiWarehouse pornit ȘI cu inventory.read, imediat după Stoc", () => {
    for (const role of ["owner", "admin", "manager", "warehouse"]) {
      expect(itemIdsFor(role), role).not.toContain("warehouses");
      const withFlag = itemIdsFor(role, ["multiWarehouse"]);
      expect(withFlag, role).toContain("warehouses");
      // după el mai e doar importul NIR, la cine îl are
      expect(
        withFlag.slice(withFlag.indexOf("warehouses") + 1).filter((id) => id !== "nirImport"),
        role,
      ).toEqual([]);
      expect(withFlag.indexOf("warehouses"), role).toBe(withFlag.indexOf("inventory") + 1);
    }
    // Editorul nu are inventory.read: nici cu flag-ul pornit
    expect(itemIdsFor("editor", ["multiWarehouse"])).not.toContain("warehouses");
    for (const role of ["support", "accountant"]) {
      expect(itemIdsFor(role, ["multiWarehouse"]), role).toEqual([]);
    }
  });

  it("flag-ul multiWarehouse oprit ascunde «Depozite» chiar dacă are toate drepturile, fără să atingă restul", () => {
    const all = { can: () => true, isEnabled: () => false };
    const off = visibleNav(ADMIN_NAV, all)
      .find((e) => e.id === "catalog")
      ?.children?.map((t) => t.id);
    expect(off).not.toContain("warehouses");
    expect(off).toContain("inventory");
    const on = visibleNav(ADMIN_NAV, {
      can: () => true,
      isEnabled: (f: FeatureKey) => f === "multiWarehouse",
    })
      .find((e) => e.id === "catalog")
      ?.children?.map((t) => t.id);
    expect(on?.filter((id) => id !== "warehouses")).toEqual(off);
    expect(on?.indexOf("warehouses")).toBe((on?.indexOf("inventory") ?? 0) + 1);
  });

  it("Editorul vede elementele catalogului, dar nu Stoc (nu are inventory.read)", () => {
    expect(itemIdsFor("editor")).toEqual([
      "allProducts",
      "categories",
      "collections",
      "brands",
      "attributes",
      "measureUnits",
    ]);
  });

  it("Suportul și Contabilul nu văd niciun element, deci nici grupul «Catalog»", () => {
    for (const role of ["support", "accountant"]) {
      expect(itemIdsFor(role), role).toEqual([]);
      expect(idsFor(role, ["partsDiagrams"]), role).not.toContain("catalog");
    }
  });

  it("grupul păstrează doar elementele vizibile și își păstrează adresa de rezervă", () => {
    const entry = (roleKey: string) =>
      visibleNav(ADMIN_NAV, visibilityFor(roleKey)).find((e) => e.id === "catalog");
    expect(entry("owner")?.basePath).toBe("/admin/produse");
    expect(entry("owner")?.children?.map((c) => c.id)).toEqual([
      "allProducts",
      "categories",
      "collections",
      "brands",
      "attributes",
      "measureUnits",
      "inventory",
      "nirImport",
    ]);
    // un rol doar cu inventory.read: grupul apare, cu un singur element (Stoc)
    const onlyInventory = { can: (p: string) => p === "inventory.read", isEnabled: () => false };
    const e = visibleNav(ADMIN_NAV, onlyInventory as never).find((x) => x.id === "catalog");
    expect(e?.basePath).toBe("/admin/produse");
    expect(e?.children?.map((t) => t.id)).toEqual(["inventory"]);
    expect(e?.href).toBe("/admin/produse/stoc");
  });

  it("fiecare element apare doar cu dreptul lui: pe rând, fiecare permisiune arată exact elementele ei", () => {
    const only = (permission: string, features: FeatureKey[] = []) =>
      visibleNav(ADMIN_NAV, {
        can: (p) => p === permission,
        isEnabled: (f) => features.includes(f),
      })
        .find((x) => x.id === "catalog")
        ?.children?.map((t) => t.id);
    expect(only("products.read")).toEqual([
      "allProducts",
      "categories",
      "collections",
      "brands",
      "attributes",
      "measureUnits",
    ]);
    expect(only("products.read", ["partsDiagrams"])).toContain("partsDiagrams");
    expect(only("inventory.read")).toEqual(["inventory"]);
    expect(only("inventory.read", ["multiWarehouse"])).toEqual(["inventory", "warehouses"]);
    expect(only("inventory.write", ["multiWarehouse"])).toBeUndefined();
    expect(only("orders.read")).toBeUndefined();
  });

  it("un rol fără niciun drept de catalog nu primește grupul, chiar cu toate flag-urile pornite", () => {
    const none = { can: () => false, isEnabled: () => true };
    expect(visibleNav(ADMIN_NAV, none).some((e) => e.id === "catalog")).toBe(false);
  });

  it("flag-ul partsDiagrams ascunde «Fișe explodate» și dacă are dreptul", () => {
    const all = { can: () => true, isEnabled: () => false };
    const ids = visibleNav(ADMIN_NAV, all)
      .find((e) => e.id === "catalog")
      ?.children?.map((t) => t.id);
    expect(ids).not.toContain("partsDiagrams");
    const withFlag = { can: () => true, isEnabled: (f: FeatureKey) => f === "partsDiagrams" };
    expect(
      visibleNav(ADMIN_NAV, withFlag)
        .find((e) => e.id === "catalog")
        ?.children?.map((t) => t.id),
    ).toContain("partsDiagrams");
  });

  it("elementul activ: potrivire pe prefix; editorul, produsul nou și importul țin «Produse» evidențiat", () => {
    expect(activeItemId("/admin/produse", CATALOG_ITEMS)).toBe("allProducts");
    expect(activeItemId("/admin/produse/stoc", CATALOG_ITEMS)).toBe("inventory");
    expect(activeItemId("/admin/produse/stoc/abc123", CATALOG_ITEMS)).toBe("inventory");
    expect(activeItemId("/admin/produse/depozite", CATALOG_ITEMS)).toBe("warehouses");
    expect(activeItemId("/admin/produse/categorii", CATALOG_ITEMS)).toBe("categories");
    expect(activeItemId("/admin/produse/fise-explodate/x", CATALOG_ITEMS)).toBe("partsDiagrams");
    // paginile de produs: editor, produs nou, import, istoricul importurilor
    for (const path of [
      "/admin/produse/nou",
      "/admin/produse/cm123",
      "/admin/produse/import",
      "/admin/produse/import/istoric",
      "/admin/produse/import/istoric/abc",
    ]) {
      expect(activeItemId(path, CATALOG_ITEMS), path).toBe("allProducts");
    }
    // un nume care doar începe la fel ca un element NU e acel element
    expect(activeItemId("/admin/produse/stocuri", CATALOG_ITEMS)).toBe("allProducts");
    expect(activeItemId("/admin/produse/categorii-vechi", CATALOG_ITEMS)).toBe("allProducts");
    // în afara grupului nu e evidențiat nimic
    expect(activeItemId("/admin/media", CATALOG_ITEMS)).toBeUndefined();
    expect(activeItemId("/admin", CATALOG_ITEMS)).toBeUndefined();
    expect(activeItemId("/admin/produsele", CATALOG_ITEMS)).toBeUndefined();
  });

  it("un singur element e evidențiat odată, și când elementul permis lipsește din listă", () => {
    // Editorul nu vede Stoc: pe o adresă de stoc (pagina îl refuză oricum) rămâne evidențiat «Produse»
    const editorItems = visibleItems(CATALOG_ITEMS, visibilityFor("editor"));
    expect(activeItemId("/admin/produse/stoc", editorItems)).toBe("allProducts");
  });

  it("fiecare element cere o permisiune din catalog", () => {
    const known = new Set(DEFAULT_ROLES.flatMap((r) => r.permissions));
    for (const item of CATALOG_ITEMS) expect(known.has(item.permission), item.id).toBe(true);
  });
});

describe("logica de grup e generică: aceleași reguli pentru orice alt grup (Comenzi, Clienți…)", () => {
  // grup sintetic, cu id-uri existente ca substituenți: dovedește că regulile nu sunt legate de «Catalog»
  const entries: readonly AdminNavEntry[] = [
    { id: "dashboard", href: "/admin" },
    {
      id: "customers",
      href: "/admin/clienti",
      children: [
        {
          id: "reviews",
          href: "/admin/clienti/recenzii",
          permission: "content.read",
          feature: "reviews",
        },
        { id: "discounts", href: "/admin/clienti", permission: "discounts.read" },
      ],
    },
    {
      id: "orders",
      href: "/admin/comenzi",
      children: [{ id: "reports", href: "/admin/comenzi/rapoarte", permission: "reports.read" }],
    },
  ];
  const vis = (granted: string[], features: FeatureKey[] = []) => ({
    can: (p: string) => granted.includes(p),
    isEnabled: (f: FeatureKey) => features.includes(f),
  });

  it("grupul apare doar dacă are cel puțin un element vizibil și le păstrează pe cele permise", () => {
    expect(
      visibleNav(entries, vis(["discounts.read"] as never)).map((e) => [e.id, e.children?.length]),
    ).toEqual([
      ["dashboard", undefined],
      ["customers", 1],
    ]);
    const both = visibleNav(
      entries,
      vis(["discounts.read", "content.read", "reports.read"] as never, ["reviews"]),
    );
    expect(both.find((e) => e.id === "customers")?.children?.map((c) => c.id)).toEqual([
      "reviews",
      "discounts",
    ]);
    expect(both.map((e) => e.id)).toContain("orders");
    // fără niciun drept: ambele grupuri dispar
    expect(visibleNav(entries, vis([])).map((e) => e.id)).toEqual(["dashboard"]);
  });

  it("flag-ul unui element îl ascunde chiar cu dreptul; grupul rămâne cu celelalte", () => {
    const ids = visibleNav(entries, vis(["content.read", "discounts.read"] as never))
      .find((e) => e.id === "customers")
      ?.children?.map((c) => c.id);
    expect(ids).toEqual(["discounts"]);
  });

  it("elementul activ și apartenența la grup funcționează pe alte adrese", () => {
    const customers = entries.find((e) => e.id === "customers");
    expect(activeItemId("/admin/clienti/recenzii/7", customers?.children ?? [])).toBe("reviews");
    expect(activeItemId("/admin/clienti/55", customers?.children ?? [])).toBe("discounts");
    expect(pathInGroup("/admin/clienti/55", "customers", entries)).toBe(true);
    expect(pathInGroup("/admin/comenzi", "customers", entries)).toBe(false);
  });

  it("firimiturile merg la fel: Panou › grup › element › segment", () => {
    const label = (id: string) => `L:${id}`;
    expect(breadcrumbsFor("/admin/clienti/recenzii/7", label, "Panou", entries)).toEqual([
      { label: "Panou", href: "/admin" },
      { label: "L:customers", href: "/admin/clienti" },
      { label: "L:reviews", href: "/admin/clienti/recenzii" },
      { label: "7", href: null },
    ]);
  });
});

describe("breadcrumbsFor pe grupul «Catalog»", () => {
  const label = (id: string) => `L:${id}`;
  it("Panou › Catalog › Stoc pentru elementul Stoc", () => {
    expect(breadcrumbsFor("/admin/produse/stoc", label, "Panou")).toEqual([
      { label: "Panou", href: "/admin" },
      { label: "L:catalog", href: "/admin/produse" },
      { label: "L:inventory", href: null },
    ]);
  });
  it("lista de produse: Panou › Catalog › Produse", () => {
    expect(breadcrumbsFor("/admin/produse", label, "Panou")).toEqual([
      { label: "Panou", href: "/admin" },
      { label: "L:catalog", href: "/admin/produse" },
      { label: "L:allProducts", href: null },
    ]);
  });
  it("segmentele de după element primesc id-ul elementului ca secțiune", () => {
    const seen: (string | null)[] = [];
    const crumbs = breadcrumbsFor(
      "/admin/produse/stoc/v1",
      label,
      "Panou",
      undefined,
      (section) => {
        seen.push(section);
        return "Istoric";
      },
    );
    expect(seen).toEqual(["inventory"]);
    expect(crumbs.map((c) => c.label)).toEqual(["Panou", "L:catalog", "L:inventory", "Istoric"]);
    expect(crumbs[2]?.href).toBe("/admin/produse/stoc");
  });
  it("editorul de produs: Panou › Catalog › Produse › segment, cu «Produse» ca secțiune", () => {
    const seen: (string | null)[] = [];
    const crumbs = breadcrumbsFor("/admin/produse/cm123", label, "Panou", undefined, (section) => {
      seen.push(section);
      return null;
    });
    expect(crumbs.map((c) => c.label)).toEqual(["Panou", "L:catalog", "L:allProducts", "cm123"]);
    expect(crumbs[2]?.href).toBe("/admin/produse");
    expect(seen).toEqual(["allProducts"]);
  });
});

describe("itemHref: filtrele din adresă se păstrează doar între ecrane care le înțeleg", () => {
  const byId = (id: string) => CATALOG_ITEMS.find((item) => item.id === id)!;
  const params = (q: string) => new URLSearchParams(q);
  it("căutarea (q) trece între «Produse» și «Stoc», în ambele sensuri", () => {
    expect(itemHref(byId("inventory"), byId("allProducts"), params("q=liner"))).toBe(
      "/admin/produse/stoc?q=liner",
    );
    expect(itemHref(byId("allProducts"), byId("inventory"), params("q=pompa"))).toBe(
      "/admin/produse?q=pompa",
    );
  });
  it("celelalte filtre și pagina se resetează la schimbarea elementului", () => {
    expect(
      itemHref(byId("inventory"), byId("allProducts"), params("q=a&stare=draft&pagina=3")),
    ).toBe("/admin/produse/stoc?q=a");
    expect(itemHref(byId("inventory"), byId("allProducts"), params("stare=draft&pagina=3"))).toBe(
      "/admin/produse/stoc",
    );
  });
  it("căutarea dintr-un element care nu o folosește pentru produse nu se duce în altul", () => {
    expect(itemHref(byId("inventory"), byId("categories"), params("q=x"))).toBe(
      "/admin/produse/stoc",
    );
    expect(itemHref(byId("categories"), byId("inventory"), params("q=x"))).toBe(
      "/admin/produse/categorii",
    );
    expect(itemHref(byId("brands"), byId("allProducts"), params("q=x"))).toBe(
      "/admin/produse/branduri",
    );
  });
  it("fără element curent (în afara grupului) nu se duce nimic; valoarea se codifică", () => {
    expect(itemHref(byId("inventory"), undefined, params("q=x"))).toBe("/admin/produse/stoc");
    expect(itemHref(byId("inventory"), byId("allProducts"), params("q=a%26b+c"))).toBe(
      "/admin/produse/stoc?q=a%26b+c",
    );
  });
});

describe("punctele de loialitate în meniu (Faza 15b)", () => {
  const children = (role: string, group: string, flags: FeatureKey[]) =>
    visibleNav(ADMIN_NAV, visibilityFor(role, flags))
      .find((entry) => entry.id === group)
      ?.children?.map((item) => item.id) ?? [];
  const points = ["loyaltyPoints", "loyaltyDebt"];

  it("sunt sub «Clienți», «Rapoarte» și «Setări», nu o intrare separată de meniu", () => {
    expect(ADMIN_NAV.map((entry) => entry.id as string)).not.toContain("loyalty");
    expect(children("owner", "customers", ["loyalty"])).toContain("loyaltyPoints");
    expect(children("owner", "reports", ["loyalty"])).toContain("loyaltyDebt");
    expect(children("owner", "settings", ["loyalty"])).toContain("loyaltySettings");
  });

  it("cu flag-ul oprit dispar toate", () => {
    for (const id of [...points, "loyaltySettings"]) {
      for (const group of ["customers", "reports", "settings"]) {
        expect(children("owner", group, []), id).not.toContain(id);
      }
    }
  });

  it("permisiunile: Suport și Contabil văd punctele, dar nu setările; Depozit și Editor nu văd nimic", () => {
    for (const role of ["support", "accountant", "manager"]) {
      expect(children(role, "customers", ["loyalty"]), role).toContain("loyaltyPoints");
      expect(children(role, "reports", ["loyalty"]), role).toContain("loyaltyDebt");
      expect(children(role, "settings", ["loyalty"]), role).not.toContain("loyaltySettings");
    }
    for (const role of ["warehouse", "editor"]) {
      for (const id of points)
        for (const group of ["customers", "reports"]) {
          expect(children(role, group, ["loyalty"]), role).not.toContain(id);
        }
    }
    expect(children("admin", "settings", ["loyalty"])).toContain("loyaltySettings");
  });

  it("fișa unui client ține evidențiat «Puncte», iar raportul pe el însuși", () => {
    const items = ADMIN_NAV.flatMap((entry) => entry.children ?? []);
    expect(activeItemId("/admin/clienti/puncte/abc", items)).toBe("loyaltyPoints");
    expect(activeItemId("/admin/clienti/puncte/datorie", items)).toBe("loyaltyDebt");
  });
});

describe("voucherele cadou în meniu (Faza 15c)", () => {
  const items = (
    roleKey: string,
    enabled: FeatureKey[],
    group: "customers" | "reports" | "settings",
  ) =>
    visibleNav(ADMIN_NAV, visibilityFor(roleKey, enabled))
      .find((entry) => entry.id === group)
      ?.children?.map((item) => item.id) ?? [];

  it("cu funcția oprită nu apare nimic, nici la Owner", () => {
    expect(items("owner", [], "customers")).not.toContain("voucherList");
    expect(items("owner", [], "reports")).not.toContain("voucherDebt");
    expect(items("owner", [], "settings")).not.toContain("voucherSettings");
  });

  it("sub «Clienți», «Rapoarte» și «Setări», după permisiuni: suportul vede lista, nu și setările", () => {
    expect(items("owner", ["vouchers"], "customers")).toContain("voucherList");
    expect(items("owner", ["vouchers"], "reports")).toContain("voucherDebt");
    expect(items("owner", ["vouchers"], "settings")).toContain("voucherSettings");
    expect(items("support", ["vouchers"], "customers")).toContain("voucherList");
    expect(items("support", ["vouchers"], "settings")).not.toContain("voucherSettings");
    expect(items("warehouse", ["vouchers"], "customers")).not.toContain("voucherList");
  });

  it("nu mai există intrare separată de primul nivel", () => {
    expect(ADMIN_NAV.map((entry) => entry.id as string)).not.toContain("vouchers");
  });
});

describe("«Setări» → «Date demo» (Faza 18c)", () => {
  const settingsWith = (roleKey: string, data: boolean) =>
    visibleNav(ADMIN_NAV, { ...visibilityFor(roleKey), has: () => data })
      .find((e) => e.id === "settings")
      ?.children?.map((item) => item.id) ?? [];

  it("apare doar cât există date demo și doar cui poate modifica produse", () => {
    expect(settingsWith("owner", true)).toContain("demoData");
    expect(settingsWith("owner", false)).not.toContain("demoData");
    expect(settingsWith("support", true)).not.toContain("demoData");
    // fără condiția dată, elementul nu apare (nu e un element mort)
    expect(settingsFor("owner")).not.toContain("demoData");
  });
});
