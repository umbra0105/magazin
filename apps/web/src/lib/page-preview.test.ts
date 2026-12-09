import { defaultHomeBlocks, type Block } from "@ecom/core";
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static.edge";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PARITY_BRANDS,
  PARITY_CHROME,
  PARITY_COMPANY,
  PARITY_FORMAT,
  PARITY_PRODUCTS,
} from "./home-parity.fixtures";

/**
 * Previzualizarea ciornei (Faza 16b): acces cu `content.read` înaintea oricărei citiri, aceleași componente și cititoare ca
 * pagina publică (paritate de HTML), HTML re-curățat la afișare, bandă vizibilă, fără bannerul de cookie-uri. Datele vin
 * din module simulate (fără bază).
 */

const state = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  get: vi.fn(),
  published: null as unknown,
}));

vi.mock("@ecom/config", async (original) => ({
  ...(await original<object>()),
  loadEnv: () => ({ APP_URL: "https://magazin.test" }),
}));
vi.mock("@/lib/storefront-chrome", () => ({ getStorefrontChrome: async () => PARITY_CHROME }));
// recenziile (Faza 17b) sunt oprite în aceste teste: cardurile nu primesc evaluări, iar HTML-ul rămâne cel de dinainte
vi.mock("@/lib/review-ratings", () => ({ readCardRatings: async () => new Map() }));
vi.mock("@/lib/services", () => ({
  getSettings: () => ({ getGroup: async () => PARITY_COMPANY }),
}));
vi.mock("@/lib/storefront-catalog", () => ({
  getStorefrontFormat: async () => PARITY_FORMAT,
  listProductsCached: async () => PARITY_PRODUCTS,
  listBrandsCached: async () => PARITY_BRANDS,
  formatPrice: (n: number) => `${n} bani`,
}));
vi.mock("@/lib/admin-page", () => ({ requireAdmin: state.requireAdmin }));
vi.mock("@/lib/cms-admin", () => ({ getPageService: () => ({ get: state.get }) }));
vi.mock("@/lib/media", () => ({ getStorage: () => ({}) }));
vi.mock("@/lib/cms", () => ({
  getContentPage: async () => state.published,
  getHomePage: async () => state.published,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/components/storefront/storefront-shell", () => ({
  StorefrontShell: ({ children, consent }: { children: ReactNode; consent?: boolean }) =>
    createElement("section", { "data-shell": String(consent) }, children),
}));

const SUBJECT = { userId: "u1", email: "a@exemplu.test", roles: [], permissions: new Set() };

const draftBlocks: Block[] = [
  {
    id: "text000001",
    type: "richText",
    data: { html: "<h2>Titlu din ciornă</h2><p>Text nepublicat</p>" },
  },
  ...defaultHomeBlocks(),
];

const editorPage = (over: Record<string, unknown> = {}) => ({
  id: "pagina1",
  key: null,
  title: "Despre {magazin}",
  slug: "despre",
  seoTitle: null,
  seoDescription: null,
  noindex: false,
  blocks: draftBlocks,
  skipped: [],
  status: "draft",
  ...over,
});

const published = (over: Record<string, unknown> = {}) => ({
  slug: "despre",
  title: "Despre {magazin}",
  seoTitle: null,
  seoDescription: null,
  noindex: false,
  blocks: draftBlocks,
  images: {},
  ...over,
});

async function html(node: ReactNode): Promise<string> {
  const { prelude } = await prerender(node);
  return new Response(prelude).text();
}

const previewModule = () => import("@/app/(preview)/admin/previzualizare/pagini/[id]/page");
const params = Promise.resolve({ id: "pagina1" });
const renderPreview = async () => html(await (await previewModule()).default({ params }));

/** Ce stă în carcasa vitrinei, adică tot ce e sub bandă. */
function insideShell(output: string): string {
  const match = /<section data-shell="false">([\s\S]*)<\/section>(?:<!--[^>]*-->)*$/.exec(output);
  expect(
    match,
    "previzualizarea nu folosește carcasa vitrinei fără bannerul de cookie-uri",
  ).not.toBeNull();
  return match![1]!;
}

/**
 * React mută preîncărcările de imagini la începutul documentului întreg (în previzualizare, deasupra benzii): paritatea se
 * compară pe conținut, iar preîncărcările, separat, pe toată ieșirea.
 */
const PRELOAD = /<link rel="preload"[^>]*\/>/g;
const withoutPreloads = (output: string) => output.replace(PRELOAD, "");
const preloads = (output: string) => (output.match(PRELOAD) ?? []).sort();

async function expectParity(publicHtml: string) {
  const preview = await renderPreview();
  expect(insideShell(withoutPreloads(preview))).toBe(withoutPreloads(publicHtml));
  expect(preloads(preview)).toEqual(preloads(publicHtml));
}

// prima încărcare a paginii transformă tot arborele de componente: sub încărcarea suitei întregi depășește 5 secunde
beforeAll(async () => {
  await previewModule();
}, 60_000);

beforeEach(() => {
  state.requireAdmin.mockReset().mockResolvedValue(SUBJECT);
  state.get.mockReset().mockResolvedValue(editorPage());
  state.published = published();
});

describe("accesul la previzualizare", () => {
  it("cere admin cu content.read, iar ciorna se citește prin serviciu cu acel utilizator", async () => {
    await renderPreview();
    expect(state.requireAdmin).toHaveBeenCalledWith({ permission: "content.read" });
    expect(state.get).toHaveBeenCalledWith(SUBJECT, "pagina1");
  });

  it("fără sesiune sau fără drept (redirecționare) nu se citește și nu se afișează nimic", async () => {
    state.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(renderPreview()).rejects.toThrow("REDIRECT");
    expect(state.get).not.toHaveBeenCalled();
  });

  it("o pagină inexistentă dă 404; altă eroare nu e ascunsă", async () => {
    state.get.mockRejectedValue(Object.assign(new Error("x"), { code: "CMS_PAGE_NOT_FOUND" }));
    await expect(renderPreview()).rejects.toThrow("NOT_FOUND");
    state.get.mockRejectedValue(new Error("baza căzută"));
    await expect(renderPreview()).rejects.toThrow("baza căzută");
  });

  it("nu se indexează", async () => {
    const { metadata, dynamic } = await previewModule();
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
    expect(dynamic).toBe("force-dynamic");
  });
});

describe("conținutul previzualizării", () => {
  it("arată ciorna, cu banda «Previzualizare — conținut nepublicat» și legătura spre editor", async () => {
    state.published = null;
    const output = await renderPreview();
    expect(output).toContain("Previzualizare — conținut nepublicat");
    expect(output).toContain('href="/admin/continut/pagini/pagina1"');
    expect(insideShell(output)).toContain("Text nepublicat");
    expect(output).not.toContain("data-preview-broken");
  });

  it("are exact HTML-ul paginii publice când ciorna e egală cu varianta publicată", async () => {
    const page = await import("@/app/(storefront)/[slug]/page");
    const expected = await html(
      await page.default({ params: Promise.resolve({ slug: "despre" }) }),
    );
    await expectParity(expected);
  });

  it("la fel pentru pagina de start, cu datele structurate ale magazinului", async () => {
    state.get.mockResolvedValue(
      editorPage({
        key: "home",
        slug: null,
        title: "Pagina de start",
        blocks: defaultHomeBlocks(),
      }),
    );
    state.published = published({
      slug: null,
      title: "Pagina de start",
      blocks: defaultHomeBlocks(),
    });
    const page = await import("@/app/(storefront)/page");
    const expected = await html(await page.default());
    expect(expected).toContain("application/ld+json");
    await expectParity(expected);
  });

  it("HTML-ul din «Text liber» se curăță din nou la afișare", async () => {
    state.get.mockResolvedValue(
      editorPage({
        blocks: [
          {
            id: "text000001",
            type: "richText",
            data: {
              html: '<p onclick="furt()">Curat</p><script>furt()</script><a href="javascript:furt()">x</a>',
            },
          },
        ],
      }),
    );
    const output = await renderPreview();
    expect(output).toContain("Curat");
    expect(output).not.toContain("furt()");
    expect(output).not.toContain("javascript:");
  });

  it("blocurile care nu se pot citi sunt anunțate în bandă, restul paginii se vede", async () => {
    state.get.mockResolvedValue(editorPage({ skipped: [{ index: 3, type: "necunoscut" }] }));
    const output = await renderPreview();
    expect(output).toContain("data-preview-broken");
    expect(output).toContain("1 bloc din ciornă nu poate fi afișat");
    expect(output).toContain("Text nepublicat");
  });
});
