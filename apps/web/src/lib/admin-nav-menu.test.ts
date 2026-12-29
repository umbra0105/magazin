import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, can, type FeatureKey, type PermissionKey } from "@ecom/core";
import {
  ADMIN_NAV,
  activeItemId,
  navEntryForPath,
  visibleNav,
  type AdminNavEntry,
  type AdminNavItem,
} from "./admin-nav";

/**
 * Meniul cu 9 intrări (mini-faza `admin-temelie`, decizia utilizatorului din 2026-12-28). Două garanții:
 *  1. reorganizarea nu pierde niciun ecran și nu schimbă drepturile: tabelul `SCREENS` este meniul de DINAINTE (adresă,
 *     permisiune, flag, condiție de date), copiat ca atare, iar meniul nou trebuie să ofere exact aceleași, fiecare o dată;
 *  2. fiecare ecran stă în grupul cerut, în ordinea cerută.
 */
type Screen = readonly [
  href: string,
  permission: string | null,
  feature: string | null,
  when?: string,
];

const SCREENS: readonly Screen[] = [
  ["/admin", null, null],
  ["/admin/comenzi", "orders.read", null],
  ["/admin/comenzi/plati", "payments.read", null],
  ["/admin/comenzi/expedieri", "orders.fulfill", null],
  ["/admin/comenzi/rambursuri", "orders.read", null],
  ["/admin/comenzi/facturi", "invoices.read", null],
  ["/admin/comenzi/fara-factura", "invoices.read", null],
  ["/admin/comenzi/retururi", "returns.view", null],
  ["/admin/comenzi/retrageri", "returns.view", null],
  ["/admin/comenzi/digital", "digital.view", null],
  ["/admin/comenzi/oferte", "orders.offers", null],
  ["/admin/comenzi/sabloane-email", "email.read", null],
  ["/admin/comenzi/cereri-instalare", "orders.read", "installationRequests"],
  ["/admin/produse", "products.read", null],
  ["/admin/produse/categorii", "products.read", null],
  ["/admin/produse/colectii", "products.read", null],
  ["/admin/produse/branduri", "products.read", null],
  ["/admin/produse/atribute", "products.read", null],
  ["/admin/produse/unitati-de-masura", "products.read", null],
  ["/admin/produse/fise-explodate", "products.read", "partsDiagrams"],
  ["/admin/produse/import-nir", "products.cost.import", null],
  ["/admin/produse/stoc", "inventory.read", null],
  ["/admin/produse/depozite", "inventory.read", "multiWarehouse"],
  ["/admin/clienti", "customers.read", null],
  ["/admin/clienti/grupuri", "customers.read", null],
  ["/admin/clienti/vanzari", "reports.read", null],
  ["/admin/clienti/puncte", "loyalty.view", "loyalty"],
  ["/admin/clienti/puncte/datorie", "loyalty.view", "loyalty"],
  ["/admin/clienti/vouchere", "vouchers.view", "vouchers"],
  ["/admin/clienti/vouchere/datorie", "vouchers.view", "vouchers"],
  ["/admin/marketing/reduceri", "discounts.read", null],
  ["/admin/marketing/recenzii", "reviews.read", "reviews"],
  ["/admin/marketing/abonati", "marketing.read", "newsletter"],
  ["/admin/marketing/cos-abandonat", "marketing.read", "abandonedCart"],
  ["/admin/marketing/feed-merchant", "marketing.read", "merchantFeed"],
  ["/admin/marketing/analytics", "marketing.read", "analytics"],
  ["/admin/marketing/audit-seo", "marketing.read", null],
  // «Editor pe site» (mini-faza editor-pagini): ecran nou, cu dreptul de citire a conținutului
  ["/admin/editor", "content.read", null],
  ["/admin/continut/pagini", "content.read", null],
  ["/admin/continut/meniuri", "content.read", null],
  ["/admin/continut/blocuri", "content.read", null],
  ["/admin/continut/bannere", "content.read", null],
  ["/admin/continut/blog", "content.read", "blog"],
  ["/admin/continut/lucrari", "content.read", "portfolio"],
  ["/admin/continut/intrebari-frecvente", "content.read", "faq"],
  ["/admin/continut/pagini-legale", "legal.read", null],
  ["/admin/continut/mesaje", "contact.read", null],
  ["/admin/media", "media.read", null],
  ["/admin/rapoarte/vanzari", "reports.read", null],
  ["/admin/rapoarte/stoc", "reports.read", null],
  ["/admin/rapoarte/retururi", "reports.read", null],
  ["/admin/rapoarte/reduceri", "reports.read", null],
  ["/admin/rapoarte/tva", "reports.financial", null],
  ["/admin/rapoarte/clienti", "reports.read", null],
  ["/admin/rapoarte/colete-intarziate", "reports.read", null],
  ["/admin/rapoarte/programate", "settings.write", null],
  ["/admin/setari/aspect", "settings.read", null],
  ["/admin/continut/incarcare", "settings.write", null],
  ["/admin/setari/mentenanta", "settings.read", null],
  ["/admin/setari/functii", "settings.write", null],
  ["/admin/setari/firma", "settings.read", null],
  ["/admin/setari/cos", "settings.read", null],
  ["/admin/setari/puncte", "loyalty.configure", "loyalty"],
  ["/admin/setari/vouchere", "vouchers.configure", "vouchers"],
  ["/admin/setari/livrare", "settings.read", null],
  ["/admin/setari/paleti", "settings.read", null],
  ["/admin/setari/curieri", "integrations.write", null],
  ["/admin/setari/facturare", "invoices.configure", null],
  ["/admin/setari/livrare-digitala", "settings.read", null],
  ["/admin/setari/plati", "payments.configure", null],
  ["/admin/setari/email", "email.configure", null],
  ["/admin/setari/securitate", "settings.security.write", null],
  ["/admin/setari/date-demo", "products.write", null, "demoData"],
  ["/admin/setari/utilizatori", "users.manage", null],
  ["/admin/setari/roluri", "users.manage", null],
  ["/admin/sistem/actualizari", "settings.security.write", null],
  ["/admin/sistem/cozi", "system.update", null],
  ["/admin/jurnal", "audit.read", null],
];

const key = ([href, permission, feature, when]: Screen): string =>
  `${href} ${permission ?? "-"} ${feature ?? "-"} ${when ?? "-"}`;

/** Ecranele pe care le oferă meniul: sub-elementele grupurilor și intrările fără sub-elemente. */
const menuScreens = (): string[] =>
  ADMIN_NAV.flatMap(
    (entry): readonly (AdminNavItem | AdminNavEntry)[] => entry.children ?? [entry],
  ).map((item) =>
    key([
      item.href,
      item.permission ?? null,
      item.feature ?? null,
      "when" in item ? item.when : undefined,
    ]),
  );

const ALL_FEATURES = [
  ...new Set(SCREENS.flatMap((screen) => (screen[2] ? [screen[2]] : []))),
] as FeatureKey[];

describe("reorganizarea meniului nu pierde ecrane și nu schimbă drepturile", () => {
  it("aceleași ecrane, cu aceleași permisiuni și flag-uri ca înainte, fiecare o singură dată", () => {
    expect([...menuScreens()].sort()).toEqual(SCREENS.map(key).sort());
    expect(new Set(menuScreens()).size).toBe(SCREENS.length);
  });

  it("fiecare rol vede exact ecranele de dinainte, cu funcțiile oprite și pornite, cu și fără date demo", () => {
    for (const role of DEFAULT_ROLES) {
      const subject = {
        userId: `u-${role.key}`,
        email: `${role.key}@test.invalid`,
        roles: [role.key],
        permissions: new Set(role.permissions),
      };
      const allowed = (permission: string | null) =>
        permission === null || can(subject, permission as PermissionKey);
      for (const enabled of [[], ALL_FEATURES, ...ALL_FEATURES.map((feature) => [feature])]) {
        for (const demo of [false, true]) {
          const seen = visibleNav(ADMIN_NAV, {
            can: (permission) => can(subject, permission),
            isEnabled: (feature) => enabled.includes(feature),
            has: () => demo,
          }).flatMap((entry) => entry.children?.map((item) => item.href) ?? [entry.href]);
          const expected = SCREENS.filter(
            ([, permission, feature, when]) =>
              allowed(permission) &&
              (feature === null || enabled.includes(feature as FeatureKey)) &&
              (!when || demo),
          ).map(([href]) => href);
          expect([...seen].sort(), `${role.key} ${enabled.join(",")} ${demo}`).toEqual(
            expected.sort(),
          );
        }
      }
    }
  });

  it("un grup fără nimic permis nu apare: cine răspunde doar la mesaje vede la «Clienți» numai mesajele", () => {
    const nav = visibleNav(ADMIN_NAV, {
      can: (permission) => permission === "contact.read",
      isEnabled: () => true,
    });
    expect(nav.map((entry) => entry.id)).toEqual(["dashboard", "customers"]);
    expect(nav[1]?.children?.map((item) => item.id)).toEqual(["contentContact"]);
    expect(nav[1]?.href).toBe("/admin/continut/mesaje");
  });
});

describe("cele 9 intrări ale meniului", () => {
  const groups = Object.fromEntries(
    ADMIN_NAV.map((entry) => [entry.id, entry.children?.map((item) => item.id) ?? []]),
  );

  it("în ordinea cerută", () => {
    expect(ADMIN_NAV.map((entry) => entry.id)).toEqual([
      "dashboard",
      "orders",
      "money",
      "catalog",
      "customers",
      "marketing",
      "content",
      "reports",
      "settings",
    ]);
  });

  it("fiecare grup are ecranele lui, în ordine", () => {
    expect(groups["orders"]).toEqual([
      "allOrders",
      "offers",
      "shipments",
      "returns",
      "withdrawals",
      "installRequests",
      "digitalAccess",
    ]);
    expect(groups["money"]).toEqual(["payments", "codReconciliation", "invoices", "uninvoiced"]);
    expect(groups["catalog"]).toEqual([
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
    expect(groups["customers"]).toEqual([
      "customerList",
      "customerGroups",
      "contentContact",
      "reviews",
      "loyaltyPoints",
      "voucherList",
    ]);
    expect(groups["marketing"]).toEqual([
      "discounts",
      "subscribers",
      "abandonedCart",
      "merchantFeed",
      "analytics",
      "seoAudit",
    ]);
    expect(groups["content"]).toEqual([
      "siteEditor",
      "appearance",
      "contentPackage",
      "contentPages",
      "contentMenus",
      "contentBlocks",
      "contentBanners",
      "contentBlog",
      "contentPortfolio",
      "contentFaq",
      "contentLegal",
      "media",
    ]);
    expect(groups["reports"]).toEqual([
      "reportsSales",
      "customerSales",
      "reportsStock",
      "reportsReturns",
      "reportsDiscounts",
      "reportsVat",
      "reportsCustomers",
      "reportsLate",
      "loyaltyDebt",
      "voucherDebt",
      "reportsScheduled",
    ]);
  });

  it("«Setări» are șase capitole cu titlu, fiecare cu ecranele lui", () => {
    const settings = ADMIN_NAV.find((entry) => entry.id === "settings")?.children ?? [];
    expect(settings.map((item) => [item.chapter, item.id])).toEqual([
      ["company", "companyData"],
      ["company", "features"],
      ["company", "demoData"],
      ["sales", "cartSettings"],
      ["sales", "shippingZones"],
      ["sales", "palletSettings"],
      ["sales", "carrierSettings"],
      ["sales", "digitalDelivery"],
      ["billing", "paymentSettings"],
      ["billing", "invoicingSettings"],
      ["billing", "loyaltySettings"],
      ["billing", "voucherSettings"],
      ["email", "emailSettings"],
      ["email", "emailTemplates"],
      ["team", "users"],
      ["team", "roles"],
      ["team", "securitySettings"],
      ["team", "audit"],
      ["care", "maintenance"],
      ["care", "updates"],
      ["care", "queues"],
    ]);
  });

  it("grupul deschis se alege după lista lui de ecrane, nu după începutul adresei", () => {
    const at = (path: string) => [
      navEntryForPath(path)?.id,
      activeItemId(
        path,
        ADMIN_NAV.flatMap((entry) => entry.children ?? []),
      ),
    ];
    expect(at("/admin/comenzi/abc")).toEqual(["orders", "allOrders"]);
    expect(at("/admin/comenzi/plati/abc")).toEqual(["money", "payments"]);
    expect(at("/admin/comenzi/sabloane-email/x")).toEqual(["settings", "emailTemplates"]);
    expect(at("/admin/setari/aspect")).toEqual(["content", "appearance"]);
    expect(at("/admin/media")).toEqual(["content", "media"]);
    expect(at("/admin/continut/mesaje/abc")).toEqual(["customers", "contentContact"]);
    expect(at("/admin/marketing/recenzii/setari")).toEqual(["customers", "reviews"]);
    expect(at("/admin/clienti/abc")).toEqual(["customers", "customerList"]);
    expect(at("/admin/clienti/puncte/abc")).toEqual(["customers", "loyaltyPoints"]);
    expect(at("/admin/clienti/puncte/datorie")).toEqual(["reports", "loyaltyDebt"]);
    expect(at("/admin/clienti/vouchere/datorie")).toEqual(["reports", "voucherDebt"]);
    expect(at("/admin/clienti/vanzari")).toEqual(["reports", "customerSales"]);
    expect(at("/admin/jurnal/abc")).toEqual(["settings", "audit"]);
    expect(at("/admin/sistem/cozi")).toEqual(["settings", "queues"]);
    expect(at("/admin/produse/nou")).toEqual(["catalog", "allProducts"]);
  });

  it("adresele de grup fără ecran propriu țin de grupul lor, iar ce nu e în meniu rămâne la panou", () => {
    expect(navEntryForPath("/admin/setari")?.id).toBe("settings");
    expect(navEntryForPath("/admin/continut")?.id).toBe("content");
    expect(navEntryForPath("/admin/marketing")?.id).toBe("marketing");
    expect(navEntryForPath("/admin/rapoarte")?.id).toBe("reports");
    expect(navEntryForPath("/admin/necunoscut")?.id).toBe("dashboard");
  });
});
