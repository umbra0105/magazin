import { BLOCK_DEFINITIONS, BLOCK_TYPES, createDefaultBlockData, type FieldSpec } from "@ecom/core";
import { createElement } from "react";
import { prerender } from "react-dom/static.edge";
import { describe, expect, it, vi } from "vitest";
import { getMessages } from "@/messages";

/**
 * Registrul blocurilor, partea de administrare: fiecare bloc are textele în `messages` (nume, descriere, eticheta fiecărui
 * câmp și a fiecărei variante) și un formular desenat din câmpurile lui, cu un control pentru fiecare fel de câmp.
 */
vi.mock("@/app/(admin)/admin/media/actions", () => ({
  getMediaStatuses: async () => ({ ok: true, items: [] }),
}));
vi.mock("@/components/admin/media/media-picker", () => ({ MediaPicker: () => null }));
vi.mock("@/app/(admin)/admin/continut/pagini/actions", () => ({
  searchChosenProducts: async () => ({ ok: true, products: [] }),
  describeChosenProducts: async () => ({ ok: true, products: [] }),
}));

const texts = getMessages().admin.content.blocks;

function allFields(fields: readonly FieldSpec[], prefix = ""): { key: string; field: FieldSpec }[] {
  return fields.flatMap((field) => [
    { key: `${prefix}${field.name}`, field },
    ...(field.kind === "items" ? allFields(field.fields, `${field.name}.`) : []),
  ]);
}

describe.each(BLOCK_TYPES)("blocul %s în administrare", (type) => {
  const definition = BLOCK_DEFINITIONS[type];
  const fields = allFields(definition.fields);

  it("are nume, descriere, etichetă pentru fiecare câmp și text pentru fiecare variantă", () => {
    expect(texts[type].name).not.toBe("");
    expect(texts[type].description).not.toBe("");
    for (const { key, field } of fields) {
      expect(texts[type].fields[key], `${type}.${key}`).toBeTruthy();
      if (field.kind === "choice") {
        for (const option of field.options) {
          expect(texts[type].choices?.[key]?.[option], `${type}.${key}.${option}`).toBeTruthy();
        }
      }
    }
    expect(Object.keys(texts[type].fields).sort()).toEqual(fields.map((f) => f.key).sort());
  });

  it(
    "are un formular: fiecare fel de câmp are control, iar etichetele câmpurilor vizibile apar",
    { timeout: 60_000 },
    async () => {
      const { BlockFields, FIELD_CONTROLS, isFieldShown } = await import("./block-fields");
      for (const { field } of fields)
        expect(FIELD_CONTROLS[field.kind], field.kind).toBeTypeOf("function");
      const data = createDefaultBlockData(type) as Record<string, unknown>;
      const { prelude } = await prerender(
        createElement(BlockFields, {
          fields: definition.fields,
          data,
          onChange: () => undefined,
          texts: texts[type],
          path: "blocks.0.data",
          idBase: "bloc",
          errors: {},
          env: {
            options: { categories: [], brands: [], collections: [], workTypes: [] },
            thumbs: {},
            setThumb: () => undefined,
            canPickMedia: true,
            canWrite: true,
          },
        }),
      );
      const html = await new Response(prelude).text();
      const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
      for (const field of definition.fields as readonly FieldSpec[]) {
        if (!isFieldShown(field, data)) continue;
        expect(html, field.name).toContain(escape(texts[type].fields[field.name] ?? "?"));
      }
    },
  );
});

describe("blocul «Produse» cu produse alese manual", () => {
  it(
    "arată căutarea și numărătoarea celor alese, iar numărul de produse dispare",
    { timeout: 60_000 },
    async () => {
      const { BlockFields } = await import("./block-fields");
      const data = {
        ...(createDefaultBlockData("products") as Record<string, unknown>),
        source: "manual",
        productIds: ["a", "b"],
      };
      const { prelude } = await prerender(
        createElement(BlockFields, {
          fields: BLOCK_DEFINITIONS.products.fields,
          data,
          onChange: () => undefined,
          texts: texts.products,
          path: "blocks.0.data",
          idBase: "bloc",
          errors: {},
          env: {
            options: { categories: [], brands: [], collections: [], workTypes: [] },
            thumbs: {},
            setThumb: () => undefined,
            canPickMedia: true,
            canWrite: true,
          },
        }),
      );
      const html = await new Response(prelude).text();
      expect(html).toContain("Caută după nume sau SKU");
      expect(html).toContain("Alese (2 din 12)");
      expect(html).not.toContain(texts.products.fields["count"]);
      expect(html).not.toContain('type="file"');
    },
  );
});
