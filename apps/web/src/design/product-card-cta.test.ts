import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ListedProduct } from "@ecom/core";
import { ProductCard } from "@ecom/ui";
import { ProductCardView, ProductGrid } from "@/components/storefront/catalog/product-grid";
import { getMessages } from "@/messages";

/**
 * Butonul de pe cardul de produs (mini-faza `card-adauga-in-cos`): slotul de sub preț al lui `ProductCard`, cele trei situații în
 * ambele așezări, excepția «Favorite», accesibilitatea și HTML-ul de pe server al listei (cel care intră în cache): fără nimic
 * care să depindă de client. Acțiunile de server și cadrul vitrinei sunt înlocuite: aici se verifică doar ce se desenează.
 */
// recenziile (Faza 17b) sunt oprite în aceste teste: cardurile nu primesc evaluări, iar HTML-ul rămâne cel de dinainte
vi.mock("@/lib/review-ratings", () => ({ readCardRatings: async () => new Map() }));
vi.mock("@/app/(storefront)/cos/actions", () => ({}));
vi.mock("@/app/(storefront)/cont/actions", () => ({}));
vi.mock("@/lib/storefront-chrome", () => ({
  getStorefrontChrome: async () => ({ slots: { wishlist: "active" } }),
}));

const m = getMessages().storefront.catalog;
const FORMAT = { currency: "RON", locale: "ro-RO" };
const LAYOUTS = ["vertical", "horizontal"] as const;
const COST_SENTINEL = 987_651;

const listed = (over: Partial<ListedProduct> = {}): ListedProduct => ({
  id: "p1",
  slug: "pompa-de-filtrare",
  title: "Pompă de filtrare",
  brandName: "Marcă",
  image: null,
  price: { amount: 19_900, compareAt: null, isRange: false },
  availability: {
    state: "in_stock",
    purchasable: true,
    leadTimeDays: null,
    remainingSteps: null,
  },
  energyClass: null,
  variantId: "var-1",
  purchaseInput: "quantity",
  ...over,
});

const SITUATIONS = {
  add: listed(),
  choose: listed({ variantId: null }),
  none: listed({
    availability: {
      state: "unavailable",
      purchasable: false,
      leadTimeDays: null,
      remainingSteps: null,
    },
  }),
};

const render = (element: ReactElement) => renderToStaticMarkup(element);

const card = (
  product: ListedProduct,
  layout: (typeof LAYOUTS)[number],
  purchaseButton = true,
  wishlist = false,
) => render(h(ProductCardView, { product, format: FORMAT, layout, purchaseButton, wishlist }));

/** Eticheta de deschidere a primului element care poartă atributul. */
const tagWith = (html: string, attribute: string): string =>
  new RegExp(`<[a-z]+[^>]*\\s${attribute}[^>]*>`).exec(html)?.[0] ?? "";

const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

describe("ProductCard: slotul de sub preț (`footer`)", () => {
  const props = { href: "/produs/x", name: "Produs", media: null, price: "10 lei" };

  it("fără `footer` cardul rămâne ca înainte: nicio zonă nouă", () => {
    expect(render(h(ProductCard, props))).not.toContain("data-card-footer");
  });

  it.each(LAYOUTS)(
    "%s: stă după preț și stare, deasupra legăturii care acoperă cardul",
    (layout) => {
      const html = render(
        h(ProductCard, {
          ...props,
          layout,
          status: { label: "În stoc", tone: "success" as const },
          footer: h("button", { type: "button" }, "Acțiune"),
        }),
      );
      expect(html.indexOf("data-card-footer")).toBeGreaterThan(html.indexOf("data-status"));
      expect(html.indexOf("data-card-footer")).toBeGreaterThan(html.indexOf("10 lei"));
      // ordinea în pagină = ordinea de tabulare: întâi titlul, apoi acțiunea
      expect(html.indexOf("Acțiune")).toBeGreaterThan(html.indexOf('href="/produs/x"'));
      // stratul de deasupra legăturii e cel al acțiunii: un clic pe el nu ajunge la legătură, nici cât butonul e dezactivat
      expect(html).toMatch(/data-card-footer[^>]*><span class="[^"]*\brelative\b[^"]*\bz-20\b/);
    },
  );

  it("`footer={null}` păstrează înălțimea zonei, ca prețurile dintr-un rând să rămână aliniate", () => {
    const html = render(h(ProductCard, { ...props, footer: null }));
    expect(tagWith(html, "data-card-footer")).toContain("min-h-12");
    expect(html).toMatch(/data-card-footer[^>]*><\/div>/);
  });
});

describe.each(LAYOUTS)("ProductCardView, așezarea %s: cele trei situații", (layout) => {
  it("o variantă cumpărabilă → un singur buton «Adaugă în coș», cu numele produsului, ≥ 44 px și focus vizibil", () => {
    const html = card(SITUATIONS.add, layout);
    expect(count(html, /<button/g)).toBe(1);
    const button = tagWith(html, "data-quick-add");
    expect(button).toContain('type="button"');
    expect(button).toContain(`aria-label="${m.card.addLabel("Pompă de filtrare")}"`);
    // numele accesibil începe cu textul vizibil
    expect(m.card.addLabel("X").startsWith(m.card.add)).toBe(true);
    expect(html).toContain(`>${m.card.add}</button>`);
    for (const token of ["min-h-12", "focus-visible:ring-2", "focus-visible:ring-brand"]) {
      expect(button, token).toContain(token);
    }
    // a doua barieră, pe lângă stratul acțiunii: cât e dezactivat (adăugare în curs), clicul rămâne pe buton
    const classes = (/class="([^"]*)"/.exec(button)?.[1] ?? "").split(/\s+/);
    expect(classes).toContain("disabled:pointer-events-auto");
    expect(classes).not.toContain("disabled:pointer-events-none");
    expect(html).not.toContain("data-card-choose");
    expect(count(html, /<a /g)).toBe(1);
  });

  it("variante de ales → legătură «Alege opțiunile» spre pagina produsului, fără buton de coș", () => {
    const html = card(SITUATIONS.choose, layout);
    const link = tagWith(html, "data-card-choose");
    expect(link.startsWith("<a ")).toBe(true);
    expect(link).toContain('href="/produs/pompa-de-filtrare"');
    expect(link).toContain(`aria-label="${m.card.chooseLabel("Pompă de filtrare")}"`);
    expect(html).toContain(`>${m.card.choose}</a>`);
    for (const token of ["min-h-12", "focus-visible:ring-2", "focus-visible:ring-brand"]) {
      expect(link, token).toContain(token);
    }
    expect(html).not.toContain("data-quick-add");
    expect(count(html, /<button/g)).toBe(0);
  });

  it("indisponibil → niciun buton și nicio a doua legătură; rămâne eticheta de stare", () => {
    const html = card(SITUATIONS.none, layout);
    expect(html).not.toContain("data-quick-add");
    expect(html).not.toContain("data-card-choose");
    expect(count(html, /<button/g)).toBe(0);
    expect(count(html, /<a /g)).toBe(1);
    expect(html).toContain('data-status="problem"');
    // zona rămâne rezervată pentru aliniere
    expect(html).toContain("data-card-footer");
  });
});

describe.each(LAYOUTS)(
  "zona de imagine, așezarea %s: inima se apasă, eticheta energetică nu",
  (layout) => {
    const labelled = listed({ energyClass: "A" });

    /** Clasele zonei de imagine (primul `div` din card) și ale învelișurilor de poziționare ale etichetei și ale acțiunii. */
    const parts = (html: string) => ({
      zone: /<article[^>]*><div class="([^"]*)"/.exec(html)?.[1]?.split(/\s+/) ?? [],
      badge: /<span class="([^"]*)"><span[^>]*data-energy="A"/.exec(html)?.[1]?.split(/\s+/) ?? [],
      heart:
        /<span class="([^"]*)"><button[^>]*data-wishlist-button/.exec(html)?.[1]?.split(/\s+/) ??
        [],
    });

    it.each([
      ["în liste", true],
      ["în «Favorite»", false],
    ])("%s", (_where, purchaseButton) => {
      const found = parts(card(labelled, layout, purchaseButton, true));
      expect(found.zone).toContain("bg-media");
      // `isolate` închidea inima într-un strat de sub legătura care acoperă cardul, deci nu se putea apăsa
      expect(found.zone).not.toContain("isolate");
      // eticheta nu primește clicuri: clicul pe ea ajunge la legătura cardului și deschide produsul, ca până acum
      expect(found.badge).toContain("pointer-events-none");
      expect(found.heart).toContain("z-20");
      expect(found.heart).not.toContain("pointer-events-none");
    });
  },
);

describe("excepția «Favorite»", () => {
  it.each(Object.entries(SITUATIONS))(
    "cu `purchaseButton={false}` (%s): nici buton de coș, nici «Alege opțiunile», nici zonă rezervată; inima rămâne",
    (_name, product) => {
      const html = card(product, "vertical", false, true);
      expect(html).not.toContain("data-quick-add");
      expect(html).not.toContain("data-card-choose");
      expect(html).not.toContain("data-card-footer");
      // inima apare, ca până acum, doar la produsele cu o singură variantă
      expect(html.includes("data-wishlist-button")).toBe(product.variantId !== null);
    },
  );

  it("pagina «Favorite» cere explicit cardul fără buton, iar nicio altă pagină nu îl oprește", () => {
    const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    expect(read("app/(storefront)/cont/favorite/page.tsx")).toContain("purchaseButton={false}");
    for (const path of [
      "app/(storefront)/page.tsx",
      "app/(storefront)/cos/page.tsx",
      "app/(storefront)/produs/[slug]/page.tsx",
      "components/storefront/catalog/catalog-listing.tsx",
    ]) {
      expect(read(path), path).not.toContain("purchaseButton");
    }
  });
});

describe("lista din cache: HTML-ul de pe server nu depinde de client", () => {
  const products = [
    listed(),
    listed({ id: "p2", slug: "doi", variantId: null }),
    // un câmp străin, strecurat în date, nu are cum să ajungă în pagină
    { ...listed({ id: "p3", slug: "trei" }), costPrice: COST_SENTINEL } as ListedProduct,
  ];

  const gridHtml = async () =>
    render(
      (await ProductGrid({
        products,
        format: FORMAT,
        layout: "vertical",
        label: "Produse",
      })) as ReactElement,
    );

  it("grila are butoanele, prețul public și nimic despre grup sau cost", async () => {
    const html = await gridHtml();
    expect(count(html, /data-quick-add/g)).toBe(2);
    expect(count(html, /data-card-choose/g)).toBe(1);
    expect(html).toContain("199,00");
    expect(html).not.toContain(String(COST_SENTINEL));
    expect(html).not.toContain("data-group-standard");
    expect(html).not.toContain("data-group-badge");
    expect(html).not.toContain(m.groupPrice.badgePartner);
    // butonul primește doar varianta, titlul și textele: niciun preț în el
    for (const button of html.match(/<button[^>]*data-quick-add[^>]*>[^<]*<\/button>/g) ?? []) {
      expect(button).not.toMatch(/\d+,\d{2}/);
    }
    expect(await gridHtml()).toBe(html);
  });

  it("componentele cardului nu citesc sesiunea, cookie-urile sau antetele (lista nu devine dinamică)", () => {
    for (const path of [
      "components/storefront/catalog/product-grid.tsx",
      "components/storefront/cart/quick-add-button.tsx",
      "components/storefront/catalog/catalog-listing.tsx",
    ]) {
      const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
      expect(source, path).not.toMatch(
        /next\/headers|cookies\(|headers\(|getSession|requireCustomer|resolveCartOwner|noStore|force-dynamic/,
      );
    }
  });

  it("regulile de cache sunt cele de dinainte: pagina de start și cea de produs sunt ISR la 60 s, citirile au aceeași etichetă", () => {
    const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    for (const path of ["app/(storefront)/page.tsx", "app/(storefront)/produs/[slug]/page.tsx"]) {
      const source = read(path);
      expect(source, path).toContain("export const revalidate = 60;");
      expect(source, path).not.toContain("export const dynamic");
    }
    const catalog = read("lib/storefront-catalog.ts");
    expect(catalog).toContain("const CACHE = { tags: [CATALOG_TAG], revalidate: 60 };");
    expect(catalog).toContain('["catalog-listing"],\n  CACHE,');
    for (const path of [
      "magazin",
      "cautare",
      "categorie/[...path]",
      "brand/[slug]",
      "colectie/[slug]",
    ]) {
      expect(read(`app/(storefront)/${path}/page.tsx`), path).not.toMatch(
        /export const (dynamic|revalidate|fetchCache)/,
      );
    }
  });
});
