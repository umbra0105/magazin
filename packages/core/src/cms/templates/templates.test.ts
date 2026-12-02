import { readFileSync } from "node:fs";
import { cmsTemplateTextsRo, CMS_TEXT_TOKENS } from "@ecom/shared/cms-texts-ro";
import { describe, expect, it } from "vitest";
import { normalizeBlocks, parseStoredBlocks } from "../blocks/content";
import { BLOCK_DEFINITIONS, type Block } from "../blocks/definitions";
import { defaultHomeBlocks } from "../defaults";
import { settingGroups } from "../../settings/registry";
import { instantiateTemplate, PAGE_TEMPLATES } from "./registry";

/**
 * Registrul șabloanelor de pagină (Faza 16b): testele îl iterează, deci un șablon nou e verificat fără să se atingă testul.
 */

const identity = { storeName: "Magazinul Santinelă", tagline: "Sloganul santinelă" };
const ids = (blocks: readonly Block[]) => blocks.map((block) => block.id);
const types = (blocks: readonly { type: string }[]) => blocks.map((block) => block.type);

/** Toate șirurile din datele unui bloc, la orice adâncime. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

describe("registrul șabloanelor", () => {
  it("are cele trei șabloane de pornire, cu identificatori unici și stabili", () => {
    expect(PAGE_TEMPLATES.map((template) => template.id)).toEqual([
      "classic",
      "image-led",
      "catalog",
    ]);
  });

  it.each(PAGE_TEMPLATES.map((template) => [template.id, template] as const))(
    "«%s»: nume, descriere, cel puțin un bloc și fiecare bloc trece de schema tipului",
    (_id, template) => {
      expect(template.name.trim()).not.toBe("");
      expect(template.description.trim()).not.toBe("");
      expect(template.blocks.length).toBeGreaterThan(0);
      for (const block of template.blocks) {
        const result = BLOCK_DEFINITIONS[block.type].schema.safeParse(block.data);
        expect(result.error?.issues ?? [], `${template.id}/${block.type}`).toEqual([]);
      }
      const instance = instantiateTemplate(template.id, identity);
      expect(instance).not.toBeNull();
      expect(normalizeBlocks(instance)).toEqual(instance);
      expect(parseStoredBlocks(instance).skipped).toEqual([]);
    },
  );

  it.each(PAGE_TEMPLATES.map((template) => [template.id, template] as const))(
    "«%s»: fără imagini; HTML-ul nu conține semne de înlocuit",
    (_id, template) => {
      for (const block of template.blocks) {
        const data = block.data as Record<string, unknown>;
        if ("image" in data) expect(data["image"]).toBeNull();
        if (block.type === "richText") {
          expect(String(data["html"])).not.toContain(CMS_TEXT_TOKENS.store);
          expect(String(data["html"])).not.toContain(CMS_TEXT_TOKENS.tagline);
        }
      }
    },
  );

  it("niciun șablon nu conține numele unui magazin concret: numele vine din setări", () => {
    const concrete = [
      settingGroups.general.storeName.parse(undefined),
      "TotalWater",
      "Total Water",
    ];
    const source = [
      ...PAGE_TEMPLATES.flatMap((template) => [
        template.name,
        template.description,
        ...strings(template.blocks.map((block) => block.data)),
      ]),
      JSON.stringify(cmsTemplateTextsRo),
      readFileSync(new URL("./registry.ts", import.meta.url), "utf8"),
    ].join("\n");
    for (const name of concrete) expect(source.toLowerCase()).not.toContain(name.toLowerCase());
    // fiecare hero își ia titlul din setări, nu dintr-un text scris
    const heroes = PAGE_TEMPLATES.flatMap((template) => template.blocks).filter(
      (block) => block.type === "hero",
    );
    expect(heroes.length).toBeGreaterThan(0);
    for (const hero of heroes)
      expect((hero.data as { title: string }).title).toBe(CMS_TEXT_TOKENS.store);
  });

  it("«Clasic» e aranjamentul paginii de start de azi, cu aceleași date", () => {
    const classic = PAGE_TEMPLATES.find((template) => template.id === "classic");
    expect(classic?.blocks.map((block) => ({ type: block.type, data: block.data }))).toEqual(
      defaultHomeBlocks().map((block) => ({ type: block.type, data: block.data })),
    );
  });

  it("«Accent pe imagine» și «Catalog» au aranjamentul cerut", () => {
    const of = (id: string) => PAGE_TEMPLATES.find((template) => template.id === id)?.blocks ?? [];
    expect(types(of("image-led"))).toEqual([
      "hero",
      "campaignBanner",
      "textWithImage",
      "products",
      "brands",
    ]);
    expect(types(of("catalog"))).toEqual([
      "products",
      "products",
      "featuredCategories",
      "benefitsBar",
      "brands",
    ]);
    const sources = (id: string) =>
      of(id)
        .filter((block) => block.type === "products")
        .map((block) => (block.data as { source: string }).source);
    expect(sources("image-led")).toEqual(["recommended"]);
    expect(sources("catalog")).toEqual(["recommended", "new"]);
  });
});

describe("aplicarea unui șablon (copie)", () => {
  it("numele magazinului și sloganul vin din setări, la aplicare", () => {
    const blocks = instantiateTemplate("classic", identity) ?? [];
    const hero = blocks.find((block) => block.type === "hero");
    expect(hero?.data).toMatchObject({ title: identity.storeName, text: identity.tagline });
    const all = strings(blocks.map((block) => block.data)).join("\n");
    expect(all).not.toContain(CMS_TEXT_TOKENS.store);
    expect(all).not.toContain(CMS_TEXT_TOKENS.tagline);
  });

  it("un nume de magazin cu semne speciale rămâne text", () => {
    const blocks = instantiateTemplate("classic", { storeName: "A $& B", tagline: "" }) ?? [];
    expect(blocks.find((block) => block.type === "hero")?.data).toMatchObject({
      title: "A $& B",
      text: "",
    });
  });

  it("blocurile primesc identificatori noi la fiecare aplicare, iar registrul nu se modifică", () => {
    const before = JSON.stringify(PAGE_TEMPLATES);
    const first = instantiateTemplate("classic", identity) ?? [];
    const second = instantiateTemplate("classic", identity) ?? [];
    const all = [...ids(first), ...ids(second)];
    expect(new Set(all).size).toBe(all.length);
    expect(all).not.toContain("acasa1");
    (first[0]?.data as { title: string }).title = "schimbat";
    expect(JSON.stringify(PAGE_TEMPLATES)).toBe(before);
    expect(second[0]?.data).toMatchObject({ title: identity.storeName });
  });

  it("un șablon necunoscut nu produce nimic", () => {
    expect(instantiateTemplate("nu-exista", identity)).toBeNull();
    expect(instantiateTemplate("toString", identity)).toBeNull();
  });
});
