import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { getMessages } from "@/messages";
import { IMPORT_FIELDS } from "../../packages/core/src/catalog/import/import-fields";
import { BLOCK_DEFINITIONS } from "../../packages/core/src/cms/blocks/definitions";
import { defaultHomeBlocks } from "../../packages/core/src/cms/defaults";
import { PAGE_TEMPLATES } from "../../packages/core/src/cms/templates/registry";
import { cmsHomeTextsRo } from "../../packages/shared/src/cms-texts-ro";

/**
 * Pachetul e white-label (mini-faza `neutru-oferte`): textele și exemplele livrate nu țin de un domeniu anume. Ilustrația
 * «Planul unui bazin» rămâne o opțiune pe care o alege cine vrea; nimic nu o pune singur.
 */

const ROOT = join(__dirname, "..", "..");

/** Cuvinte care leagă un exemplu de un domeniu (comentariile din cod nu se numără). */
const DOMAIN_WORDS =
  /piscin|bazin|saun[aă]|jacuzzi|hidromasaj|\bpomp(ă|a|e|ei|ele|elor)(?![a-zăâîșț])|dezumidific|\bliner(?![a-z])|linerul|bisulfat|skimmer|\bclor(ul)?\b|cu nisip|de filtrare|tratarea apei|mozaic|hayward|electroliz/i;

/** Singurele locuri care pot vorbi despre bazin: ilustrația aleasă de administrator și numele ei din listă. */
const ALLOWED_FILES = new Set(["apps/web/src/components/blocks/pool-plan.tsx"]);
const ALLOWED_LINES = [/pool: "Planul unui bazin"/];

/** Fără teste, fără hărțile și galeriile de dezvoltare (nu intră în build-ul de producție). */
const SKIPPED =
  /\.(test|e2e|fixtures)\.tsx?$|(^|\/)(node_modules|\.next[^/]*|generated|test-utils|e2e-harness|galerie-vitrina|galerie-componente)(\/|$)/;

function sources(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (SKIPPED.test(path)) return [];
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Comentariile devin rânduri goale, ca numerele de rând să rămână cele din fișier. */
function withoutComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ""))
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

const SHIPPED = [
  "apps/web/src",
  ...readdirSync(join(ROOT, "packages")).map((name) => `packages/${name}/src`),
];

describe("exemplele livrate sunt neutre", () => {
  it("niciun text din codul livrat nu ține de un domeniu anume", () => {
    const hits = SHIPPED.flatMap(sources)
      .filter((path) => !ALLOWED_FILES.has(path))
      .flatMap((path) =>
        withoutComments(readFileSync(join(ROOT, path), "utf8"))
          .split(/\r?\n/)
          .flatMap((line, index) =>
            DOMAIN_WORDS.test(line) && !ALLOWED_LINES.some((allowed) => allowed.test(line))
              ? [`${relative(ROOT, join(ROOT, path)).replace(/\\/g, "/")}:${index + 1}`]
              : [],
          ),
      );
    expect(hits).toEqual([]);
  });

  it("garanția din blocul de avantaje implicit nu promite un termen și nu numește un fel de marfă", () => {
    const guarantee = cmsHomeTextsRo.trust.items.find((item) => item.title === "Garanție");
    expect(guarantee?.text).toBe("Garanție legală de conformitate.");
  });

  it("meniul previzualizării, datele de probă și șablonul de import folosesc nume generice", () => {
    const gallery = getMessages().storefront.gallery;
    expect(gallery.menu.map((top) => top.name)).toEqual([
      "Categoria A",
      "Categoria B",
      "Categoria C",
      "Categoria D",
      "Categoria E",
    ]);
    expect(gallery.footerCompany.tagline).toBe("Produse alese cu grijă");
    const examples = (key: string) => IMPORT_FIELDS.find((field) => field.key === key)?.examples;
    expect(examples("sku")).toEqual(["PRODUS-001", "PRODUS-002"]);
    expect(examples("title")).toEqual(["Produs exemplu 1", "Produs exemplu 2"]);
    expect(examples("brand")).toEqual(["Marca Exemplu", ""]);
  });

  it("ilustrația «Planul unui bazin» nu e implicită: nici pagina de start, nici șabloanele, nici un bloc nou", () => {
    const used = JSON.stringify([
      defaultHomeBlocks(),
      PAGE_TEMPLATES,
      Object.values(BLOCK_DEFINITIONS).map((definition) => definition.defaults()),
    ]);
    expect(used).not.toContain('"pool"');
  });
});
