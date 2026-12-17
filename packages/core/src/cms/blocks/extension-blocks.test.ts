import { afterEach, describe, expect, it, vi } from "vitest";
import {
  blockMediaIds,
  createDefaultBlockData,
  normalizeBlocks,
  parseStoredBlocks,
} from "./content";
import {
  EXTENSION_BLOCK_PREFIX,
  EXTENSION_BLOCK_REGISTRY_KEY,
  extensionBlockType,
  getExtensionBlock,
  listExtensionBlocks,
  registerExtensionBlocks,
  resetExtensionBlocksForTests,
  type ExtensionBlockDefinition,
} from "./extension-blocks";

afterEach(() => resetExtensionBlocksForTests());

const MEDIA = "cm0123456789abcdefghijklmn";

function promo(overrides: Partial<ExtensionBlockDefinition> = {}): ExtensionBlockDefinition {
  return {
    key: "promo",
    label: "Promoție",
    fields: [
      { name: "title", kind: "text", max: 80, required: true },
      { name: "note", kind: "textarea", max: 300 },
      { name: "count", kind: "integer", min: 1, max: 5 },
      { name: "tone", kind: "choice", options: ["info", "warm"] },
      { name: "link", kind: "link" },
      { name: "image", kind: "media" },
      { name: "body", kind: "richText" },
    ],
    defaults: {
      title: "Oferta",
      note: "",
      count: 3,
      tone: "info",
      link: "",
      image: null,
      body: "",
    },
    ...overrides,
  };
}

const block = (data: Record<string, unknown>, id = "bloc01") => ({
  id,
  type: extensionBlockType("promo"),
  data,
});
const valid = () => ({ ...promo().defaults, title: "Salut" });

describe("înregistrarea blocurilor din extensii", () => {
  it("o declarație validă se înregistrează, cu tipul «ext-<cheie>»", () => {
    const result = registerExtensionBlocks([promo()]);
    expect(result.rejected).toEqual([]);
    expect(result.registered).toEqual(["ext-promo"]);
    expect(extensionBlockType("promo")).toBe(`${EXTENSION_BLOCK_PREFIX}promo`);
    expect(getExtensionBlock("ext-promo")?.definition.label).toBe("Promoție");
    expect(listExtensionBlocks().map((entry) => entry.type)).toEqual(["ext-promo"]);
  });

  it("registrul stă pe globalThis: două copii ale modulului văd aceleași blocuri", async () => {
    registerExtensionBlocks([promo()]);
    expect(Symbol.keyFor(EXTENSION_BLOCK_REGISTRY_KEY)).toBe("ecom.cms.extension-blocks.v1");
    vi.resetModules();
    const copy = await import("./extension-blocks");
    expect(copy.getExtensionBlock("ext-promo")).not.toBeNull();
  });

  it("o a doua înregistrare înlocuiește complet prima", () => {
    registerExtensionBlocks([promo()]);
    registerExtensionBlocks([]);
    expect(listExtensionBlocks()).toEqual([]);
  });

  it.each([
    ["cheie cu majuscule", { key: "Promo" }],
    ["cheie cu spațiu", { key: "pro mo" }],
    ["cheie prea lungă", { key: "a".repeat(40) }],
    ["fără câmpuri", { fields: [] }],
    [
      "prea multe câmpuri",
      {
        fields: Array.from({ length: 25 }, (_, i) => ({
          name: `f${i}`,
          kind: "text" as const,
          max: 10,
        })),
      },
    ],
    [
      "nume de câmp duplicat",
      {
        fields: [
          { name: "a", kind: "text" as const, max: 10 },
          { name: "a", kind: "text" as const, max: 10 },
        ],
      },
    ],
    ["nume de câmp invalid", { fields: [{ name: "Un Nume", kind: "text" as const, max: 10 }] }],
    ["etichetă cu HTML", { label: "<b>x</b>" }],
    ["etichetă goală", { label: "" }],
    ["valori implicite care nu respectă schema", { defaults: { title: "" } }],
    ["valori implicite cu câmp în plus", { defaults: { ...promo().defaults, extra: 1 } }],
  ])("refuză: %s", (_label, change) => {
    const result = registerExtensionBlocks([promo(change as Partial<ExtensionBlockDefinition>)]);
    expect(result.registered).toEqual([]);
    expect(result.rejected).toHaveLength(1);
    expect(listExtensionBlocks()).toEqual([]);
  });

  it("refuză un tip de câmp din afara listei închise (produse, categorii, elemente, valori logice)", () => {
    for (const kind of [
      "products",
      "categories",
      "brands",
      "collection",
      "items",
      "boolean",
      "script",
    ]) {
      const result = registerExtensionBlocks([
        promo({ fields: [{ name: "x", kind } as never], defaults: { x: null } }),
      ]);
      expect(result.rejected, kind).toHaveLength(1);
    }
  });

  it("un bloc stricat nu strică celelalte declarații", () => {
    const result = registerExtensionBlocks([promo({ key: "Rau" }), promo({ key: "bun" })]);
    expect(result.registered).toEqual(["ext-bun"]);
    expect(result.rejected.map((entry) => entry.key)).toEqual(["Rau"]);
  });

  it("două declarații cu aceeași cheie: doar prima rămâne", () => {
    const result = registerExtensionBlocks([promo(), promo({ label: "Altă etichetă" })]);
    expect(result.registered).toEqual(["ext-promo"]);
    expect(result.rejected).toHaveLength(1);
    expect(getExtensionBlock("ext-promo")?.definition.label).toBe("Promoție");
  });
});

describe("validarea datelor unui bloc din extensie (scriere)", () => {
  it("acceptă date valide și întoarce blocul", () => {
    registerExtensionBlocks([promo()]);
    const [stored] = normalizeBlocks([block(valid())]);
    expect(stored).toMatchObject({
      id: "bloc01",
      type: "ext-promo",
      data: { title: "Salut", count: 3 },
    });
  });

  it("valorile implicite ale blocului sunt valide", () => {
    registerExtensionBlocks([promo()]);
    expect(createDefaultBlockData("ext-promo")).toEqual(promo().defaults);
    expect(() =>
      normalizeBlocks([block(createDefaultBlockData("ext-promo") as Record<string, unknown>)]),
    ).not.toThrow();
  });

  it.each([
    ["titlu lipsă", { title: "" }],
    ["titlu prea lung", { title: "x".repeat(81) }],
    ["număr în afara intervalului", { count: 9 }],
    ["număr zecimal", { count: 2.5 }],
    ["alegere necunoscută", { tone: "rosu" }],
    ["legătură nepermisă", { link: "javascript:alert(1)" }],
    ["imagine care nu e din bibliotecă", { image: { mediaId: "http://evil", alt: "x" } }],
    ["imagine fără text alternativ", { image: { mediaId: MEDIA, alt: "" } }],
    ["câmp necunoscut", { extra: "x" }],
  ])("refuză: %s", (_label, change) => {
    registerExtensionBlocks([promo()]);
    expect(() => normalizeBlocks([block({ ...valid(), ...change })])).toThrow();
  });

  it("refuză un tip de bloc din extensie care nu e înregistrat", () => {
    expect(() => normalizeBlocks([block(valid())])).toThrow();
  });

  it("un tip fără prefixul ext- sau cu cheie invalidă nu trece niciodată", () => {
    registerExtensionBlocks([promo()]);
    for (const type of [
      "promo",
      "ext-",
      "ext-Promo",
      "ext-promo/x",
      "EXT-promo",
      "__proto__",
      "constructor",
      "toString",
    ]) {
      expect(() => normalizeBlocks([{ id: "bloc01", type, data: valid() }]), type).toThrow();
    }
  });
});

describe("HTML-ul dintr-un bloc din extensie trece mereu prin sanitizator", () => {
  it("la scriere: script, atribute de eveniment și imagini sunt scoase", () => {
    registerExtensionBlocks([promo()]);
    const [stored] = normalizeBlocks([
      block({
        ...valid(),
        body: '<p onclick="x()">Salut <script>alert(1)</script><img src="http://x/y.png" onerror="z()"></p>',
      }),
    ]);
    const html = (stored?.data as { body: string }).body;
    expect(html).toContain("Salut");
    expect(html).not.toMatch(/<script|onclick|onerror|javascript:|<img/i);
  });

  it("o legătură nepermisă în text îmbogățit oprește scrierea", () => {
    registerExtensionBlocks([promo()]);
    expect(() =>
      normalizeBlocks([block({ ...valid(), body: '<p><a href="ftp://x">legătură</a></p>' })]),
    ).toThrow();
  });

  it("la citire: HTML stricat din bază e curățat din nou (nu are încredere în ce e stocat)", () => {
    registerExtensionBlocks([promo()]);
    const { blocks } = parseStoredBlocks([
      block({ ...valid(), body: "<p>Ok</p><script>alert(1)</script>" }),
    ]);
    const html = (blocks[0]?.data as { body: string }).body;
    expect(html).toContain("Ok");
    expect(html).not.toContain("<script");
  });
});

describe("citirea din bază", () => {
  it("fără extensia înregistrată, blocul se SARE (pagina rămâne), nu aruncă", () => {
    const { blocks, skipped } = parseStoredBlocks([
      block(valid()),
      { id: "alt001", type: "richText", data: { html: "<p>x</p>" } },
    ]);
    expect(blocks.map((entry) => entry.type)).toEqual(["richText"]);
    expect(skipped).toEqual([{ index: 0, type: "ext-promo" }]);
  });

  it("cu extensia înregistrată, blocul se citește", () => {
    registerExtensionBlocks([promo()]);
    expect(parseStoredBlocks([block(valid())]).blocks).toHaveLength(1);
  });

  it("date stricate în bază: blocul se sare, nu aruncă", () => {
    registerExtensionBlocks([promo()]);
    expect(parseStoredBlocks([block({ title: 3 })]).skipped).toHaveLength(1);
  });
});

describe("imagini din blocurile extensiilor", () => {
  it("se numără ca imaginile oricărui bloc (legăturile cu biblioteca media rămân la zi)", () => {
    registerExtensionBlocks([promo()]);
    const [stored] = normalizeBlocks([
      block({ ...valid(), image: { mediaId: MEDIA, alt: "Poză" } }),
    ]);
    expect(blockMediaIds(stored ? [stored] : [])).toEqual([MEDIA]);
  });
});
