import { ValidationError } from "@ecom/shared";
import { describe, expect, it } from "vitest";
import { defaultHomeBlocks } from "../defaults";
import { cmsIssuesOf } from "../errors";
import {
  applyTextTokens,
  blockMediaIds,
  normalizeBlocks,
  parseStoredBlocks,
  rawMediaIds,
  visibleBlocks,
} from "./content";
import { BLOCK_DEFINITIONS, BLOCK_TYPES, type BlockType } from "./definitions";
import type { FieldSpec } from "./fields";

const MEDIA_A = "mediaaaaaaaa1";
const MEDIA_B = "mediabbbbbbbb2";

const block = (type: BlockType, data: Record<string, unknown> = {}, id = "bloc000001") => ({
  id,
  type,
  data: { ...(BLOCK_DEFINITIONS[type].defaults() as object), ...data },
});

const issuesOf = (input: unknown): string[] => {
  try {
    normalizeBlocks(input);
    return [];
  } catch (error) {
    expect(error).toBeInstanceOf(ValidationError);
    return cmsIssuesOf(error).map((issue) => issue.path);
  }
};

describe("registrul de blocuri", () => {
  it("are blocurile primei versiuni, «Din blog» (Faza 16c) și secțiunile temelor de aspect", () => {
    expect([...BLOCK_TYPES].sort()).toEqual(
      [
        "benefitsBar",
        "blogPosts",
        "brands",
        "campaignBanner",
        "featuredCategories",
        "hero",
        "products",
        "richText",
        "textWithImage",
        // secțiunile adăugate de mini-faza `tema-piatra-apa`, cu nume generice
        "beforeAfter",
        "callToAction",
        "cards",
        "contactForm",
        "featureBand",
        "intro",
        "pageContent",
        "photoGroup",
        "pointList",
        "portfolioWorks",
        "questions",
        "steps",
        "titledText",
      ].sort(),
    );
  });

  it.each(BLOCK_TYPES)(
    "%s: valorile de pornire trec schema, iar câmpurile formularului sunt exact cheile datelor",
    (type) => {
      const definition = BLOCK_DEFINITIONS[type];
      const defaults = definition.defaults() as Record<string, unknown>;
      expect(definition.schema.safeParse(defaults).success).toBe(true);
      // opționale în schemă și absente din valorile de pornire, ca blocurile deja salvate să rămână neschimbate
      const optional =
        type === "products"
          ? ["productIds", "image"]
          : type === "hero"
            ? ["kicker", "secondButtonLabel", "secondButtonHref", "mobileImage", "height"]
            : [];
      expect(definition.fields.map((field) => field.name).sort()).toEqual(
        [...Object.keys(defaults), ...optional].sort(),
      );
      for (const field of definition.fields as readonly FieldSpec[]) {
        if (field.kind !== "items") continue;
        const items = defaults[field.name] as Record<string, unknown>[];
        for (const item of items) {
          expect(field.fields.map((f) => f.name).sort()).toEqual(Object.keys(item).sort());
        }
      }
    },
  );

  it.each(BLOCK_TYPES)(
    "%s: un câmp în plus e refuzat (nimic necunoscut nu intră în bază)",
    (type) => {
      expect(issuesOf([block(type, { costPrice: 100 })])).not.toEqual([]);
    },
  );
});

describe("blocuri la scriere", () => {
  it("compoziția implicită a paginii de start e validă și în ordinea de azi", () => {
    expect(defaultHomeBlocks().map((b) => b.type)).toEqual([
      "hero",
      "benefitsBar",
      "featuredCategories",
      "products",
      "brands",
    ]);
  });

  it("refuză: ce nu e listă, tip necunoscut, id lipsă sau dublat, peste 30 de blocuri", () => {
    expect(issuesOf(null)).toEqual(["blocks"]);
    expect(issuesOf([{ id: "bloc000001", type: "slider", data: {} }])).toEqual(["blocks.0.type"]);
    expect(issuesOf([{ type: "richText", data: { html: "" } }])).toEqual(["blocks.0.id"]);
    expect(issuesOf([block("richText"), block("richText")])).toEqual(["blocks.1.id"]);
    const many = Array.from({ length: 31 }, (_, i) =>
      block("richText", {}, `bloc${String(i).padStart(6, "0")}`),
    );
    expect(issuesOf(many)).toEqual(["blocks"]);
    expect(issuesOf(many.slice(0, 30))).toEqual([]);
  });

  it("refuză un conținut peste mărimea maximă a paginii", () => {
    const big = Array.from({ length: 4 }, (_, i) =>
      block("richText", { html: `<p>${"a".repeat(90_000)}</p>` }, `bloc00000${i}`),
    );
    expect(issuesOf(big)).toEqual(["blocks"]);
  });

  it("cere text alternativ la imagine și legătură sigură la buton, cu mesaje la câmp", () => {
    expect(issuesOf([block("hero", { image: { mediaId: MEDIA_A, alt: "  " } })])).toEqual([
      "blocks.0.data.image.alt",
    ]);
    expect(issuesOf([block("hero", { buttonHref: "javascript:alert(1)" })])).toEqual([
      "blocks.0.data.buttonHref",
    ]);
    expect(issuesOf([block("campaignBanner", { buttonLabel: "Vezi" })])).toEqual([
      "blocks.0.data.buttonHref",
    ]);
    expect(
      issuesOf([
        block("benefitsBar", {
          items: [
            { icon: "truck", title: "a", text: "" },
            { icon: "unicorn", title: "b", text: "" },
          ],
        }),
      ]),
    ).toEqual(["blocks.0.data.items.1.icon"]);
  });

  it("«Text liber»: HTML-ul se sanitizează la scriere; scripturile, evenimentele și imaginile dispar", () => {
    const [saved] = normalizeBlocks([
      block("richText", {
        html:
          '<p onclick="x()">Salut aici</p><script>alert(1)</script>' +
          `<img data-media-id="${MEDIA_A}" alt="x"><img src="https://rau.ro/x.png" onerror="alert(1)"><iframe src="//rau"></iframe>`,
      }),
    ]);
    const html = (saved?.data as { html: string }).html;
    expect(html).toContain("Salut");
    expect(html).not.toMatch(/script|onclick|onerror|javascript:|<img|<iframe|rau/i);
    expect(blockMediaIds(saved ? [saved] : [])).toEqual([]);
  });
});

describe("blocuri citite din bază", () => {
  it("un bloc stricat sau de tip necunoscut se sare, restul rămâne; nu aruncă", () => {
    const stored = [
      block("richText", { html: "<p>a</p>" }, "bloc000001"),
      { id: "bloc000002", type: "slider", data: {} },
      { id: "bloc000003", type: "hero", data: { title: 5 } },
      null,
      "text",
      block("richText", { html: "<p>b</p>" }, "bloc000004"),
    ];
    const parsed = parseStoredBlocks(stored);
    expect(parsed.blocks.map((b) => b.id)).toEqual(["bloc000001", "bloc000004"]);
    expect(parsed.skipped.map((s) => s.type)).toEqual(["slider", "hero", "?", "?"]);
  });

  it("o valoare care nu e listă dă pagină goală, nu eroare", () => {
    for (const bad of [{}, "x", 5, true]) {
      expect(parseStoredBlocks(bad).blocks).toEqual([]);
    }
    expect(parseStoredBlocks(null)).toEqual({ blocks: [], skipped: [] });
  });

  it("HTML scris direct în bază se re-sanitizează la citire", () => {
    const { blocks } = parseStoredBlocks([
      { id: "bloc000001", type: "richText", data: { html: "<p>ok</p><script>alert(1)</script>" } },
    ]);
    expect((blocks[0]?.data as { html: string }).html).toBe("<p>ok</p>");
  });
});

describe("fișierele media și semnele din texte", () => {
  it("găsește imaginile din blocuri, fără dubluri; din date brute le găsește și în blocurile stricate", () => {
    const blocks = normalizeBlocks([
      block("hero", { image: { mediaId: MEDIA_B, alt: "b" } }, "bloc000001"),
      block("campaignBanner", { image: { mediaId: MEDIA_A, alt: "a" } }, "bloc000002"),
      block("textWithImage", { image: { mediaId: MEDIA_A, alt: "a" } }, "bloc000003"),
    ]);
    expect(blockMediaIds(blocks)).toEqual([MEDIA_A, MEDIA_B]);
    expect(
      rawMediaIds([{ type: "slider", data: { slides: [{ image: { mediaId: MEDIA_A } }] } }]),
    ).toEqual([MEDIA_A]);
  });

  it("{magazin} și {slogan} se înlocuiesc cu valorile din setări; un slogan gol dispare", () => {
    expect(applyTextTokens("{magazin}: {magazin}", { storeName: "X", tagline: "" })).toBe("X: X");
    expect(applyTextTokens("{slogan}", { storeName: "X", tagline: "" })).toBe("");
    expect(applyTextTokens("Bun venit la {magazin}", { storeName: "$& <b>", tagline: "t" })).toBe(
      "Bun venit la $& <b>",
    );
  });
});

describe("legăturile din «Text liber»: doar https:// sau cale internă cu «/»", () => {
  const html = (href: string) => block("richText", { html: `<p><a href="${href}">aici</a></p>` });

  it.each([
    "http://exemplu.test",
    "mailto:a@exemplu.test",
    "tel:0700000000",
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "&#106;avascript:alert(1)",
    "java&#x09;script:alert(1)",
    "data:text/html,x",
    "//alt-site.test",
    "/\\alt-site.test",
    "pagina-relativa",
    "#sus",
    "",
  ])("serverul refuză la scriere «%s», cu mesaj la câmp", (href) => {
    expect(issuesOf([html(href)])).toEqual(["blocks.0.data.html"]);
  });

  it("acceptă https și căi interne; legăturile externe primesc rel de la server", () => {
    const [saved] = normalizeBlocks([
      block("richText", {
        html: `<p><a href="https://exemplu.test/x">afară</a> și <a href="/despre-noi">înăuntru</a></p>`,
      }),
    ]);
    const out = (saved?.data as { html: string }).html;
    expect(out).toContain(
      `href="https://exemplu.test/x" target="_blank" rel="noopener noreferrer"`,
    );
    expect(out).toContain(`<a href="/despre-noi">înăuntru</a>`);
  });

  it("o legătură nepermisă scrisă direct în bază rămâne doar text la citire; celelalte rămân", () => {
    const { blocks } = parseStoredBlocks([
      {
        id: "bloc000001",
        type: "richText",
        data: {
          html: `<p><a href="mailto:a@exemplu.test">poștă</a> <a href="http://exemplu.test">nesigur</a> <a href="/bun">bun</a></p>`,
        },
      },
    ]);
    expect((blocks[0]?.data as { html: string }).html).toBe(
      `<p>poștă nesigur <a href="/bun">bun</a></p>`,
    );
  });
});

describe("ascunderea blocurilor și a elementelor (mini-faza `tema-piatra-apa`)", () => {
  it("un bloc ascuns rămâne în ciornă, dar nu se arată", () => {
    const saved = normalizeBlocks([
      { ...block("richText", { html: "<p>a</p>" }, "bloc000001"), hidden: true },
      block("richText", { html: "<p>b</p>" }, "bloc000002"),
    ]);
    expect(saved.map((b) => b.hidden ?? false)).toEqual([true, false]);
    expect(parseStoredBlocks(saved).blocks).toEqual(saved);
    expect(visibleBlocks(saved).map((b) => b.id)).toEqual(["bloc000002"]);
  });

  it("un element ascuns dintr-o listă rămâne în ciornă, dar nu se arată", () => {
    const saved = normalizeBlocks([
      block("benefitsBar", {
        items: [
          { icon: "truck", title: "vizibil", text: "" },
          { icon: "truck", title: "ascuns", text: "", hidden: true },
        ],
      }),
    ]);
    const titles = (list: ReturnType<typeof visibleBlocks>) =>
      (list[0]?.data as { items: { title: string }[] }).items.map((item) => item.title);
    expect(titles(saved)).toEqual(["vizibil", "ascuns"]);
    expect(titles(visibleBlocks(saved))).toEqual(["vizibil"]);
  });

  it("blocurile salvate fără aceste câmpuri rămân neschimbate, iar fără nimic ascuns lista e aceeași", () => {
    const saved = normalizeBlocks(defaultHomeBlocks());
    expect(saved).toEqual(defaultHomeBlocks());
    expect(visibleBlocks(saved)).toEqual(saved);
    expect(saved.every((b) => !("hidden" in b))).toBe(true);
  });

  it("secțiunile noi refuză legături periculoase și imagini fără text alternativ", () => {
    for (const type of ["callToAction", "featureBand"] as const) {
      expect(
        issuesOf([block(type, { buttonLabel: "x", buttonHref: "javascript:alert(1)" })]),
      ).toEqual(["blocks.0.data.buttonHref"]);
    }
    const card = { title: "a", text: "", image: null, href: "", linkLabel: "" };
    expect(
      issuesOf([block("cards", { items: [{ ...card, href: "javascript:alert(1)" }] })]),
    ).toEqual(["blocks.0.data.items.0.href"]);
    expect(
      issuesOf([block("cards", { items: [{ ...card, image: { mediaId: MEDIA_A, alt: " " } }] })]),
    ).toEqual(["blocks.0.data.items.0.image.alt"]);
  });
});

describe("aspectul secțiunii, la citire", () => {
  const block = (style: unknown) => ({
    id: "aspect00001",
    type: "richText",
    data: { html: "<p>x</p>" },
    style,
  });

  it("o variantă necunoscută se ignoră, restul rămân, iar blocul nu se pierde", () => {
    const { blocks, skipped } = parseStoredBlocks([
      block({ background: "tinted", spaceTop: "uriaș", culoare: "roșu" }),
    ]);
    expect(skipped).toEqual([]);
    expect(blocks[0]!.style).toEqual({ background: "tinted" });
  });

  it("fără nicio variantă valabilă blocul arată ca dintotdeauna (fără `style`)", () => {
    for (const style of [{}, null, "tinted", { background: "roz" }]) {
      const { blocks } = parseStoredBlocks([block(style)]);
      expect(blocks[0], JSON.stringify(style)).not.toHaveProperty("style");
    }
  });

  it("aspectul rămâne și după ce se scot blocurile și elementele ascunse", () => {
    const { blocks } = parseStoredBlocks([block({ align: "center" })]);
    expect(visibleBlocks(blocks)[0]!.style).toEqual({ align: "center" });
  });
});
