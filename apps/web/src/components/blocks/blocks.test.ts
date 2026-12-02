import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BLOCK_TYPES, defaultHomeBlocks, type Block } from "@ecom/core";
import { createElement, type ReactElement } from "react";
import { prerender } from "react-dom/static.edge";
import { describe, expect, it, vi } from "vitest";
import { PARITY_CHROME, PARITY_FORMAT } from "@/lib/home-parity.fixtures";
import type { BlockContext } from "./block-context";

/**
 * Blocurile vitrinei: fiecare bloc din registrul nucleului are componentă, niciuna nu scrie culori, textul liber se
 * re-sanitizează la afișare, iar pagina are exact un `h1`. Datele de catalog sunt simulate (fără bază).
 */
vi.mock("@/lib/storefront-chrome", () => ({ getStorefrontChrome: async () => PARITY_CHROME }));
vi.mock("@/lib/storefront-catalog", () => ({
  listProductsCached: async () => ({ items: [], total: 0 }),
  listBrandsCached: async () => [],
  formatPrice: (n: number) => `${n} bani`,
}));

const context = {
  chrome: PARITY_CHROME,
  cardLayout: "vertical",
  format: PARITY_FORMAT,
  images: {},
} as unknown as BlockContext;

async function html(element: ReactElement): Promise<string> {
  const { prelude } = await prerender(element);
  return new Response(prelude).text();
}

async function renderPage(blocks: readonly Block[], hideHeading = false): Promise<string> {
  const { BlockRenderer } = await import("./block-renderer");
  return html(
    createElement(BlockRenderer, { blocks, context, heading: "Titlul paginii", hideHeading }),
  );
}

const block = (type: Block["type"], data: unknown, id = "bloc000001") =>
  ({ id, type, data }) as Block;

const TIMEOUT = { timeout: 60_000 };

describe("registrul de randare", () => {
  it("fiecare bloc din registrul nucleului are componentă", TIMEOUT, async () => {
    const { BLOCK_RENDERERS } = await import("./registry");
    expect(Object.keys(BLOCK_RENDERERS).sort()).toEqual([...BLOCK_TYPES].sort());
  });

  it("nicio componentă de bloc și nicio definiție nu scrie culori (vin din tema magazinului)", () => {
    const root = fileURLToPath(new URL("../../../../../", import.meta.url));
    const folders = ["apps/web/src/components/blocks", "packages/core/src/cms/blocks"];
    for (const folder of folders) {
      for (const file of readdirSync(join(root, folder))) {
        if (/\.test\.tsx?$/.test(file)) continue;
        const source = readFileSync(join(root, folder, file), "utf8");
        expect(source, `${folder}/${file}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(/);
      }
    }
  });
});

describe("«Text liber» la afișare", () => {
  it(
    "HTML ostil ajuns în date se re-sanitizează: fără scripturi, imagini, evenimente sau javascript:",
    TIMEOUT,
    async () => {
      const out = await renderPage([
        block("richText", {
          html: '<p onclick="x()">salut <a href="javascript:alert(1)">aici</a></p><script>alert(1)</script><img data-media-id="mediaaaaaaaa1" alt="x" /><img src="https://rau.test/x" onerror="alert(1)">',
        }),
      ]);
      expect(out).toContain("salut");
      expect(out).not.toMatch(/<script|onclick|onerror|javascript:|<img|rau\.test/i);
    },
  );
});

describe("«Text liber» la afișare: aceleași reguli ca la scriere", () => {
  it("o legătură nepermisă ajunsă în date rămâne text", TIMEOUT, async () => {
    const out = await renderPage([
      block("richText", {
        html: '<p><a href="mailto:a@exemplu.test">poștă</a> <a href="/bun">bun</a></p>',
      }),
    ]);
    expect(out).not.toContain("mailto:");
    expect(out).toContain("poștă");
    expect(out).toContain('<a href="/bun">bun</a>');
  });
});

describe("titlul paginii", () => {
  const benefits = () => defaultHomeBlocks().filter((b) => b.type === "benefitsBar");

  it("fără hero, pagina își arată titlul într-un singur h1", TIMEOUT, async () => {
    const out = await renderPage(benefits());
    expect(out.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(out).toContain("Titlul paginii</h1>");
    expect(out).not.toContain("sr-only");
  });

  it(
    "la pagina de start fără hero titlul e doar pentru cititoarele de ecran",
    TIMEOUT,
    async () => {
      const out = await renderPage(benefits(), true);
      expect(out).toContain('<h1 class="sr-only">Titlul paginii</h1>');
    },
  );

  it("cu două blocuri hero există tot un singur h1: al primului", TIMEOUT, async () => {
    const [hero] = defaultHomeBlocks();
    const data = { ...(hero as Block & { type: "hero" }).data, featuredProductWhenNoImage: false };
    const out = await renderPage([
      block("hero", { ...data, title: "Primul" }, "hero000001"),
      block("hero", { ...data, title: "Al doilea" }, "hero000002"),
    ]);
    expect(out.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(out).toMatch(/<h1[^>]*>Primul<\/h1>/);
    expect(out).toMatch(/<h2[^>]*>Al doilea<\/h2>/);
    expect(out).not.toContain("Titlul paginii");
  });
});

describe("legăturile blocurilor", () => {
  const banner = (buttonHref: string) =>
    block("campaignBanner", {
      image: null,
      title: "Campanie",
      text: "",
      buttonLabel: "Vezi",
      buttonHref,
    });

  it("o legătură externă are rel noopener noreferrer", TIMEOUT, async () => {
    const out = await renderPage([banner("https://partener.test/x")]);
    expect(out).toMatch(/<a href="https:\/\/partener\.test\/x"[^>]*rel="noopener noreferrer"/);
  });

  it("o legătură periculoasă ajunsă în date nu se afișează", TIMEOUT, async () => {
    const out = await renderPage([banner("javascript:alert(1)")]);
    expect(out).not.toMatch(/javascript:|Vezi/);
  });

  it("un bloc de produse fără produse nu lasă secțiune goală", TIMEOUT, async () => {
    const [, , , products] = defaultHomeBlocks();
    const out = await renderPage([products as Block]);
    expect(out).not.toContain("Produse recomandate");
  });
});
