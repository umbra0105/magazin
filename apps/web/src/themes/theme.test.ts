import type * as Core from "@ecom/core";
import { BLOCK_DEFINITIONS, BLOCK_TYPES, type Block, type BlockType } from "@ecom/core";
import { createElement, type ReactElement } from "react";
import { prerender } from "react-dom/static.edge";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockContext } from "@/components/blocks/block-context";
import { PARITY_CHROME, PARITY_COMPANY, PARITY_FORMAT } from "@/lib/home-parity.fixtures";

/**
 * Temele de aspect (mini-faza `tema-piatra-apa`), fără bază: secțiunile noi în ambele teme, lucrările cu funcția oprită sau
 * fără lucrări, locul conținutului propriu al unei pagini și elementele cerute de lege în ambele subsoluri.
 */
const portfolio = vi.hoisted(() => ({ enabled: vi.fn(), list: vi.fn(), preview: vi.fn() }));

vi.mock("@/lib/storefront-chrome", () => ({ getStorefrontChrome: async () => PARITY_CHROME }));
vi.mock("@/lib/storefront-catalog", () => ({
  listProductsCached: async () => ({ items: [], total: 0 }),
  listChosenProductsCached: async () => [],
  listBrandsCached: async () => [],
}));
vi.mock("@/lib/portfolio", () => ({
  portfolioEnabled: portfolio.enabled,
  listPortfolioWorks: portfolio.list,
}));
vi.mock("@ecom/core", async (original) => ({
  ...(await original<typeof Core>()),
  listPreviewWorks: portfolio.preview,
}));
vi.mock("@ecom/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/media", () => ({ getStorage: () => ({}) }));
vi.mock("@/lib/contact-consent", () => ({ contactConsent: async () => "Sunt de acord." }));

const context = (over: Partial<BlockContext> = {}): BlockContext =>
  ({
    chrome: PARITY_CHROME,
    cardLayout: "vertical",
    format: PARITY_FORMAT,
    images: {},
    ...over,
  }) as BlockContext;

async function html(element: ReactElement): Promise<string> {
  const { prelude } = await prerender(element);
  return new Response(prelude).text();
}

const block = (type: BlockType, data: Record<string, unknown> = {}, id = `${type}000001`) =>
  ({
    id: id.toLowerCase(),
    type,
    data: { ...(BLOCK_DEFINITIONS[type].defaults() as object), ...data },
  }) as Block;

async function page(blocks: readonly Block[], over: Partial<BlockContext> = {}): Promise<string> {
  const { BlockRenderer } = await import("@/components/blocks/block-renderer");
  return html(
    createElement(BlockRenderer, { blocks, context: context(over), heading: "Titlul paginii" }),
  );
}

const work = (title: string, draft = false) => ({
  id: `id-${title}`,
  slug: `slug-${title}`,
  title,
  locality: "Sibiu",
  type: { slug: "t", name: "Tip" },
  cover: null,
  draft,
});

const image = { src: "/media/a.webp", srcSet: null, width: 1600, height: 900 };
const media = { mediaId: "mediaaaaaaaa1", alt: "Apă" };

beforeAll(async () => {
  await import("@/components/blocks/block-renderer");
}, 120_000);

beforeEach(() => {
  portfolio.enabled.mockReset().mockResolvedValue(true);
  portfolio.list.mockReset().mockResolvedValue([work("Publicată")]);
  portfolio.preview.mockReset().mockResolvedValue([work("Ciornă", true)]);
});

const TIMEOUT = { timeout: 60_000 };

describe.each(["default", "stone-water"] as const)("secțiunile în tema %s", (theme) => {
  const sections = BLOCK_TYPES.filter((type) => !["campaignBanner", "blogPosts"].includes(type));

  it(
    "fiecare bloc se randează cu valorile de pornire, fără imagini, cu un singur h1",
    TIMEOUT,
    async () => {
      const out = await page(
        sections.map((type) => block(type)),
        { theme },
      );
      expect(out.match(/<h1/g)).toHaveLength(1);
      // fără imagine aleasă nu rămâne nicio ramă goală de fotografie
      expect(out).not.toContain("sec-photo");
      expect(out).not.toMatch(/javascript:|undefined|\[object/);
    },
  );
});

describe("lucrările într-o secțiune", () => {
  const works = [
    block("portfolioWorks", {
      title: "Lucrările noastre",
      linkLabel: "Toate",
      linkHref: "/lucrari",
    }),
  ];

  it("cu funcția oprită nu rămâne nici titlu, nici legătură", TIMEOUT, async () => {
    portfolio.enabled.mockResolvedValue(false);
    const out = await page(works);
    expect(out).not.toContain("Lucrările noastre");
    expect(out).not.toContain("/lucrari");
    expect(portfolio.list).not.toHaveBeenCalled();
  });

  it("fără lucrări, secțiunea lipsește cu totul", TIMEOUT, async () => {
    portfolio.list.mockResolvedValue([]);
    const out = await page(works);
    expect(out).not.toContain("Lucrările noastre");
    expect(out).not.toContain("/lucrari");
  });

  it(
    "publicul primește lista publicată; previzualizarea arată și ciornele, marcate",
    TIMEOUT,
    async () => {
      const live = await page(works);
      expect(live).toContain("/lucrari/slug-Publicată");
      expect(portfolio.preview).not.toHaveBeenCalled();
      const preview = await page(works, { preview: { subject: {} as never } });
      expect(preview).toContain("/admin/previzualizare/lucrari/id-Ciornă");
      expect(preview).toContain("sec-draft");
    },
  );
});

describe("deschiderea paginii în tema «Piatră și apă»", () => {
  const hero = block("hero", {
    title: "Titlu",
    image: media,
    mobileImage: { ...media, mediaId: "mediabbbbbbbb2" },
  });
  const images = { mediaaaaaaaa1: image, mediabbbbbbbb2: { ...image, src: "/media/tel.webp" } };

  it(
    "are fotografie separată pentru telefon, antetul transparent peste ea și reflexele de apă",
    TIMEOUT,
    async () => {
      const out = await page([hero], { theme: "stone-water", images, trail: "Pagina" });
      expect(out).toMatch(/<source[^>]+media="\(max-width: 47\.99rem\)"[^>]+\/media\/tel\.webp/);
      expect(out).toContain('data-first=""');
      expect(out).toContain('data-fx="water"');
      expect(out).toContain('aria-current="page"');
      expect(out.match(/<h1/g)).toHaveLength(1);
    },
  );

  it("tema implicită păstrează hero-ul ei", TIMEOUT, async () => {
    const out = await page([hero], { theme: "default", images });
    expect(out).not.toContain("th-hero");
  });
});

describe("forme ale secțiunilor", () => {
  const images = { mediaaaaaaaa1: image };

  it(
    "un card cu fotografie «înainte» compară, iar cursorul nu stă într-o legătură",
    TIMEOUT,
    async () => {
      const cards = block("cards", {
        items: [
          {
            title: "Card",
            text: "",
            image: media,
            beforeImage: media,
            href: "/undeva",
            linkLabel: "",
          },
        ],
      });
      const out = await page([cards], { images });
      expect(out).toContain('type="range"');
      // orice legătură din card se închide înainte de cursor sau începe după el
      for (const link of out.match(/<a[\s\S]*?<\/a>/g) ?? [])
        expect(link).not.toContain('type="range"');
      expect(out).toContain('href="/undeva"');
    },
  );

  it("punctele fără explicații devin listă cu bife; cu explicații rămân", TIMEOUT, async () => {
    const points = (text: string) =>
      block("pointList", {
        title: "Ce influențează",
        text: "Nota",
        items: [{ title: "Unu", text }],
      });
    const short = await page([points("")]);
    expect(short).toContain("sec-checks");
    expect(short.indexOf("Nota")).toBeGreaterThan(short.indexOf("Unu"));
    expect(await page([points("Explicație")])).not.toContain("sec-checks");
  });

  it("secțiunea are ancora din titlu, ca un buton să poată duce la ea", TIMEOUT, async () => {
    const out = await page([
      block("pointList", { title: "Ce includem în preț", items: [{ title: "Unu", text: "" }] }),
    ]);
    expect(out).toContain('id="sectiune-ce-includem-in-pret"');
  });

  it("banda închisă arată rândurile scrise sub text", TIMEOUT, async () => {
    const out = await page([
      block("featureBand", { title: "Saune", items: [{ title: "Lemn de molid" }] }),
    ]);
    expect(out).toMatch(/sec-band-list[\s\S]*Lemn de molid/);
  });

  it("un magazin fără produse nu arată secțiunea, nici fotografia ei", TIMEOUT, async () => {
    const out = await page(
      [block("products", { title: "Din magazin", image: media }), block("richText")],
      { images },
    );
    expect(out).not.toContain("Din magazin");
    expect(out).not.toContain("data-block-media");
  });
});

describe("locul conținutului propriu al unei pagini", () => {
  it("apare la sfârșit dacă niciun bloc nu îl pune; la contact, un formular îl înlocuiește", async () => {
    const { placedBlocks } = await import("@/components/storefront/content-page-body");
    const types = (blocks: Block[]) => blocks.map((b) => b.type);
    const text = block("richText");
    expect(types(placedBlocks([text], null))).toEqual(["richText"]);
    expect(types(placedBlocks([text], "works"))).toEqual(["richText", "pageContent"]);
    expect(types(placedBlocks([block("pageContent"), text], "works"))).toEqual([
      "pageContent",
      "richText",
    ]);
    expect(types(placedBlocks([block("contactForm")], "contact"))).toEqual(["contactForm"]);
    expect(types(placedBlocks([block("contactForm")], "works"))).toEqual([
      "contactForm",
      "pageContent",
    ]);
  });
});

describe("elementele cerute de lege, în subsolul ambelor teme", () => {
  const legal = { anpcUrl: "https://anpc.ro/", salUrl: "https://reclamatiisal.anpc.ro" };
  const chrome = (over: Record<string, unknown> = {}) =>
    ({
      ...PARITY_CHROME,
      theme: "stone-water",
      themeChrome: {
        logo: null,
        logoOnDark: null,
        headerCta: { label: "", href: "" },
        footerIntro: "",
        footerNavTitle: "",
        footerInfoTitle: "",
        footerLegalTitle: "",
      },
      company: { ...PARITY_COMPANY, address: "Strada 1", vatId: "", tradeRegisterNo: "" },
      legal,
      // toate meniurile goale: ce cere legea nu depinde de ele
      menus: { "footer-info": [], "footer-legal": [], "header-extra": [], "footer-services": [] },
      newsletter: false,
      ...over,
    }) as never;

  const footers = async (over: Record<string, unknown> = {}) => {
    const [{ StoreFooter }, { StoneFooter }] = await Promise.all([
      import("@/components/storefront/store-footer"),
      import("./stone-water/footer"),
    ]);
    const value = chrome(over) as { company: never; legal: never };
    return {
      default: await html(
        createElement(StoreFooter, {
          storeName: "Magazin",
          tagline: "",
          menu: [],
          company: value.company,
          legal: value.legal,
          infoLinks: [],
          legalLinks: [],
          year: 2030,
        }),
      ),
      "stone-water": await html(createElement(StoneFooter, { chrome: chrome(over), year: 2030 })),
    };
  };

  it("retragerea din contract, garanția legală, ANPC și pictograma SAL", TIMEOUT, async () => {
    for (const [theme, out] of Object.entries(await footers())) {
      expect(out, theme).toContain("Retrageți-vă din contract aici");
      expect(out, theme).toContain('href="/garantie-legala"');
      expect(out, theme).toContain('href="https://anpc.ro/"');
      expect(out, theme).toContain("data-sal-pictogram");
    }
  });

  it("o adresă care nu e web nu devine legătură", TIMEOUT, async () => {
    const out = await footers({ legal: { anpcUrl: "javascript:alert(1)", salUrl: "data:x" } });
    for (const [theme, markup] of Object.entries(out)) {
      expect(markup, theme).not.toMatch(/javascript:|data:x/);
      expect(markup, theme).not.toContain("data-sal-pictogram");
    }
  });
});
