#!/usr/bin/env node
// Generează hărțile extensiilor de INTERFAȚĂ (Faza 19) din `extensions/`: înlocuirile de componente ale vitrinei (`overrides/`) și
// blocurile CMS noi (`blocks/`). Rulează la construirea imaginii (înainte de `next build`), fără dependențe. Copiază fișierele ÎN
// aplicație (apps/web/src/extensions-map/{overrides,blocks}/), ca bundler-ul și verificatorul de tipuri să le trateze ca pe orice
// alt cod al ei, apoi rescrie `overrides.ts` și `blocks.ts`. Fără folder sau fără fișiere: hărți goale (comportament identic).
// Un nume în afara regulilor oprește construirea.
//
//   node scripts/generate-extension-ui.mjs [--source DIR] [--target DIR]
//   (sau ECOM_EXTENSIONS_SOURCE=DIR; implicit ./extensions)
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

// Aceeași listă ca în apps/web/src/extensions-map/overridable.ts (un test le compară)
const ALLOWED = ["ProductCard", "StoreFooter"];
// Cheia unui bloc: la fel ca în packages/core/src/cms/blocks/extension-blocks.ts
const BLOCK_KEY = /^[a-z][a-z0-9-]{0,30}$/;

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : (process.argv[index + 1] ?? fallback);
}
function stop(message) {
  console.error(message);
  process.exit(1);
}

const root = process.cwd();
const source = resolve(
  arg("--source", process.env.ECOM_EXTENSIONS_SOURCE ?? join(root, "extensions")),
);
const target = resolve(arg("--target", join(root, "apps/web/src/extensions-map")));

/** Fișierele unui folder `extensions/<folder>/`: doar fișiere obișnuite `.tsx` (fără legături, foldere sau alte extensii). */
function filesOf(folder, namePattern, hint) {
  const dir = join(source, folder);
  if (!existsSync(dir)) return [];
  if (lstatSync(dir).isSymbolicLink())
    stop(`extensions/${folder} nu poate fi o legătură simbolică.`);
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith(".")) continue;
    const stat = lstatSync(join(dir, name));
    if (stat.isSymbolicLink() || !stat.isFile()) {
      stop(`extensions/${folder}/${name}: doar fișiere obișnuite (fără legături și foldere).`);
    }
    const match = /^(.+)\.tsx$/.exec(name);
    if (!match || !namePattern(match[1]))
      stop(`extensions/${folder}/${name}: nume nepermis. ${hint}`);
    // HTML-ul ajunge în pagină doar prin componenta comună (props.RichText): fără dangerouslySetInnerHTML, fără ocoliri
    if (
      /dangerouslySetInnerHTML|innerHTML\s*=|outerHTML\s*=|insertAdjacentHTML/.test(
        readFileSync(join(dir, name), "utf8"),
      )
    ) {
      stop(
        `extensions/${folder}/${name}: nu poate pune HTML direct în pagină. Folosește props.RichText pentru text îmbogățit.`,
      );
    }
    found.push(match[1]);
  }
  return found;
}

const overrides = filesOf(
  "overrides",
  (name) => ALLOWED.includes(name),
  `Se pot înlocui doar: ${ALLOWED.join(", ")} (fișier «Nume.tsx»).`,
);
const blocks = filesOf(
  "blocks",
  (name) => BLOCK_KEY.test(name),
  "Cheia blocului: litere mici, cifre și cratime (fișier «cheie.tsx»).",
);

for (const folder of ["overrides", "blocks"])
  rmSync(join(target, folder), { recursive: true, force: true });
for (const [folder, names] of [
  ["overrides", overrides],
  ["blocks", blocks],
]) {
  if (names.length === 0) continue;
  mkdirSync(join(target, folder), { recursive: true });
  for (const name of names)
    cpSync(join(source, folder, `${name}.tsx`), join(target, folder, `${name}.tsx`));
}

const ident = (key) => `block_${key.replaceAll("-", "_")}`;
writeFileSync(
  join(target, "overrides.ts"),
  [
    "/**",
    " * GENERAT de scripts/generate-extension-ui.mjs: nu edita și nu comite. Harta înlocuirilor de componente (Faza 19).",
    " */",
    'import type { OverrideMap } from "./overridable";',
    ...overrides.map((name) => `import ${name} from "./overrides/${name}";`),
    "",
    `export const EXTENSION_OVERRIDES: OverrideMap = {${overrides.length ? ` ${overrides.join(", ")} ` : ""}};`,
    "",
  ].join("\n"),
);
writeFileSync(
  join(target, "blocks.ts"),
  [
    "/**",
    " * GENERAT de scripts/generate-extension-ui.mjs: nu edita și nu comite. Blocurile CMS noi din extensii (Faza 19); la încărcare le",
    " * înregistrează în nucleu, ca editorul și validarea să le cunoască. Fără extensii: listă goală.",
    " */",
    'import { registerExtensionBlocks } from "@ecom/core";',
    'import type { ExtensionBlockModule } from "./block-types";',
    ...blocks.map((key) => `import * as ${ident(key)} from "./blocks/${key}";`),
    "",
    `export const EXTENSION_BLOCKS: readonly ExtensionBlockModule[] = [${blocks
      .map(
        (key) =>
          `\n  { key: "${key}", definition: ${ident(key)}.definition, Render: ${ident(key)}.default },`,
      )
      .join("")}${blocks.length ? "\n" : ""}];`,
    "",
    "registerExtensionBlocks(EXTENSION_BLOCKS.map((block) => block.definition));",
    "",
  ].join("\n"),
);
console.log(
  `extensii de interfață: înlocuiri ${overrides.length ? overrides.join(", ") : "niciuna"}; blocuri ${blocks.length ? blocks.join(", ") : "niciunul"}`,
);
