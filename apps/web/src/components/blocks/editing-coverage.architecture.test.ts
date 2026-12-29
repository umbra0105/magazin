import { readFileSync } from "node:fs";
import { createElement } from "react";
import { prerender } from "react-dom/static.edge";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type * as Core from "@ecom/core";
import {
  APPEARANCE_KEYS,
  BLOCK_APPEARANCE,
  BLOCK_DEFINITIONS,
  BLOCK_TYPES,
  STOREFRONT_THEMES,
  visibleBlocks,
  type Block,
  type BlockStyle,
  type BlockType,
  type FieldSpec,
  type StorefrontTheme,
} from "@ecom/core";
import type { BlockContext } from "@/components/blocks/block-context";
import type * as Catalog from "@/lib/storefront-catalog";
import {
  PARITY_BRANDS,
  PARITY_CHROME,
  PARITY_FORMAT,
  PARITY_PRODUCTS,
} from "@/lib/home-parity.fixtures";
import { adminEditorRo } from "@/messages/admin-editor-ro";

/**
 * «Editor pe site» (mini-faza `editor-pagini`): tot ce ține de o pagină din blocuri se poate alege direct din pagină, în
 * ORICE temă. Un tip de bloc, un câmp de conținut sau o variantă de aspect adăugate fără marcaj, fără etichetă ori fără efect
 * fac testul să pice. O temă nouă intră singură (lista temelor vine din nucleu).
 */
vi.mock("@/lib/storefront-chrome", () => ({ getStorefrontChrome: async () => PARITY_CHROME }));
vi.mock("@/lib/storefront-catalog", async (original) => ({
  ...(await original<typeof Catalog>()),
  listProductsCached: async () => PARITY_PRODUCTS,
  listChosenProductsCached: async () => PARITY_PRODUCTS.items,
  listBrandsCached: async () => PARITY_BRANDS,
}));
vi.mock("@/lib/review-ratings", () => ({ readCardRatings: async () => new Map() }));
vi.mock("@/lib/portfolio", () => ({
  portfolioEnabled: async () => true,
  listPortfolioWorks: async () => [
    {
      id: "w1",
      slug: "lucrare",
      title: "Lucrare",
      locality: "",
      type: { slug: "t", name: "Tip" },
      cover: null,
      draft: false,
    },
  ],
}));
vi.mock("@/lib/blog", () => ({
  blogEnabled: async () => true,
  latestBlogPosts: async () => [
    {
      id: "p1",
      slug: "articol",
      title: "Articol",
      excerpt: "Rezumat",
      publishedAt: new Date("2030-01-01T00:00:00Z"),
      categoryName: null,
      categorySlug: null,
      cover: null,
    },
  ],
  blogDateFormatter: async () => () => "1 ianuarie",
}));
vi.mock("@ecom/core", async (original) => ({
  ...(await original<typeof Core>()),
  listPreviewWorks: async () => [],
}));
vi.mock("@ecom/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/media", () => ({ getStorage: () => ({}) }));
vi.mock("@/lib/contact-consent", () => ({ contactConsent: async () => "Sunt de acord." }));

/** Feluri de câmp care se văd ca text sau fotografie în pagină și se aleg de acolo. */
const ON_PAGE = new Set<FieldSpec["kind"]>(["text", "textarea", "link", "media", "richText"]);

/**
 * EXCEPȚIILE scrise (cele din raport): câmpuri fără element propriu în pagină. Se schimbă din panoul secțiunii, care le
 * arată pe toate. Feluri întregi (nu au text de apăsat): alegerile dintr-o listă, bifele, numerele, categoriile, mărcile,
 * colecția, tipul de lucrări și produsele alese.
 */
const EXCEPTIONS: Readonly<Record<string, string>> = {
  "benefitsBar.label": "numele secțiunii, doar pentru cititoarele de ecran",
  "brands.label": "numele secțiunii, doar pentru cititoarele de ecran",
};

const image = { src: "/media/a.webp", srcSet: null, width: 1600, height: 900 };
const images: Record<string, typeof image> = {};
let photos = 0;

function sample(field: FieldSpec, path: string): unknown {
  if (field.kind === "media") {
    const mediaId = `media${String((photos += 1)).padStart(8, "0")}`;
    images[mediaId] = image;
    return { mediaId, alt: path };
  }
  if (field.kind === "link") return `/x/${path.replaceAll(".", "-")}`;
  if (field.kind === "richText") return `<p>Text ${path}</p>`;
  return `Text ${path}`;
}

/** Datele unui bloc cu TOATE câmpurile de conținut completate; listele au două elemente, primul ascuns. */
function filled(type: BlockType): Record<string, unknown> {
  const data = BLOCK_DEFINITIONS[type].defaults() as Record<string, unknown>;
  for (const field of BLOCK_DEFINITIONS[type].fields as readonly FieldSpec[]) {
    if (ON_PAGE.has(field.kind)) data[field.name] = sample(field, field.name);
    if (field.kind !== "items") continue;
    const item = (hidden: boolean) => ({
      ...Object.fromEntries(
        field.fields.map((one) => [
          one.name,
          ON_PAGE.has(one.kind)
            ? sample(one, `${field.name}.${one.name}`)
            : one.kind === "choice"
              ? one.options[0]
              : "",
        ]),
      ),
      ...(hidden && { hidden: true }),
    });
    data[field.name] = [item(true), item(false)];
  }
  return data;
}

const blockOf = (type: BlockType, style?: BlockStyle): Block =>
  ({
    id: `${type.toLowerCase()}000001`,
    type,
    data: filled(type),
    ...(style && { style }),
  }) as Block;

async function render(
  stored: Block,
  theme: StorefrontTheme,
  editing: boolean,
  content = true,
): Promise<string> {
  const { BlockRenderer } = await import("@/components/blocks/block-renderer");
  const itemIndex = new Map<unknown, number>();
  for (const value of Object.values(stored.data as Record<string, unknown>)) {
    if (Array.isArray(value)) value.forEach((item, position) => itemIndex.set(item, position));
  }
  const context = {
    chrome: PARITY_CHROME,
    cardLayout: "vertical",
    format: PARITY_FORMAT,
    images,
    theme,
    ...(content && stored.type === "pageContent" && { content: createElement("p", null, "Aici") }),
    ...(editing && { edit: { itemIndex, emptyText: "Gol" } }),
  } as unknown as BlockContext;
  const { prelude } = await prerender(
    createElement(BlockRenderer, {
      blocks: visibleBlocks([stored]),
      context,
      heading: "Titlul paginii",
    }),
  );
  return new Response(prelude).text();
}

const marks = (html: string): Set<string> =>
  new Set(
    [...html.matchAll(/data-cms-field="([^"]*)"/g)].flatMap((match) => (match[1] ?? "").split(" ")),
  );

/** Câmpurile de conținut ale unui tip: `titlu` sau `items.1.text` (primul element e ascuns, deci se vede al doilea). */
function contentPaths(type: BlockType): { key: string; path: string }[] {
  return (BLOCK_DEFINITIONS[type].fields as readonly FieldSpec[]).flatMap((field) => {
    if (ON_PAGE.has(field.kind)) return [{ key: `${type}.${field.name}`, path: field.name }];
    if (field.kind !== "items") return [];
    return field.fields
      .filter((one) => ON_PAGE.has(one.kind))
      .map((one) => ({
        key: `${type}.${field.name}.${one.name}`,
        path: `${field.name}.1.${one.name}`,
      }));
  });
}

const css = (theme: StorefrontTheme): string =>
  [
    "apps/web/src/components/blocks/sections.css",
    ...(theme === "default" ? [] : [`apps/web/src/themes/${theme}/theme.css`]),
  ]
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");

const ATTRIBUTE = {
  background: "data-look-bg",
  align: "data-look-align",
  photo: "data-look-photo",
  spaceTop: "data-look-top",
  spaceBottom: "data-look-bottom",
} as const;

/** HTML-ul fără învelișul editorului și fără atributele de aspect: ce schimbă componenta însăși. */
const bare = (html: string): string => html.replace(/ data-(look[a-z-]*|cms-[a-z]+)="[^"]*"/g, "");

beforeAll(async () => {
  await import("@/components/blocks/block-renderer");
}, 120_000);

const TIMEOUT = { timeout: 120_000 };

describe.each(STOREFRONT_THEMES)("editarea pe pagină, tema %s", (theme) => {
  it("fiecare tip de bloc are învelișul prin care se alege", TIMEOUT, async () => {
    const missing: string[] = [];
    for (const type of BLOCK_TYPES) {
      const out = await render(blockOf(type), theme, true);
      if (!out.includes(`data-cms-type="${type}"`)) missing.push(type);
    }
    expect(missing).toEqual([]);
  });

  it(
    "fiecare text, buton, legătură și fotografie se poate alege din pagină (cu numărul din ciornă al elementului)",
    TIMEOUT,
    async () => {
      const missing: string[] = [];
      for (const type of BLOCK_TYPES) {
        const found = marks(await render(blockOf(type), theme, true));
        for (const { key, path } of contentPaths(type)) {
          if (!found.has(path) && !(key in EXCEPTIONS)) missing.push(key);
        }
      }
      expect(missing).toEqual([]);
    },
  );

  it("în paginile publice nu rămâne niciun marcaj de editare", TIMEOUT, async () => {
    for (const type of BLOCK_TYPES) {
      expect(await render(blockOf(type), theme, false), type).not.toContain("data-cms-");
    }
  });

  it("fiecare variantă de aspect are etichetă și schimbă ceva", TIMEOUT, async () => {
    const sheet = css(theme);
    const dead: string[] = [];
    for (const type of BLOCK_TYPES) {
      const plain = bare(await render(blockOf(type), theme, false));
      for (const key of APPEARANCE_KEYS) {
        expect(adminEditorRo.look[key], key).toBeTruthy();
        for (const value of BLOCK_APPEARANCE[type][key] ?? []) {
          expect(
            adminEditorRo.look.values[value as keyof typeof adminEditorRo.look.values],
            value,
          ).toBeTruthy();
          const out = await render(blockOf(type, { [key]: value } as BlockStyle), theme, false);
          expect(out, `${type} ${key}`).toContain(`${ATTRIBUTE[key]}="${value}"`);
          const styled = sheet.includes(`[${ATTRIBUTE[key]}="${value}"]`);
          // «Deschis» poate fi chiar felul în care arată deja secțiunea; restul trebuie să facă ceva
          if (!styled && bare(out) === plain && !(key === "background" && value === "plain")) {
            dead.push(`${type}.${key}=${value}`);
          }
        }
      }
    }
    expect(dead).toEqual([]);
  });
});

describe("lista excepțiilor", () => {
  it("numește doar câmpuri care există și care chiar nu au element în pagină", async () => {
    const all = BLOCK_TYPES.flatMap((type) => contentPaths(type));
    for (const [key, reason] of Object.entries(EXCEPTIONS)) {
      const entry = all.find((one) => one.key === key);
      expect(entry, key).toBeDefined();
      expect(reason).not.toBe("");
      const type = key.split(".")[0] as BlockType;
      for (const theme of STOREFRONT_THEMES) {
        expect(marks(await render(blockOf(type), theme, true)), key).not.toContain(entry?.path);
      }
    }
  });
});
