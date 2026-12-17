#!/usr/bin/env node
// Generează harta înlocuirilor de componente ale vitrinei din `extensions/overrides/` (Faza 19). Rulează la construirea imaginii
// (înainte de `next build`), fără dependențe. Copiază fișierele înlocuitoare ÎN aplicație (apps/web/src/extensions-map/overrides/),
// ca bundler-ul și verificatorul de tipuri să le trateze ca pe orice alt cod al ei, apoi rescrie `overrides.ts`.
// Fără folder sau fără fișiere: scrie harta goală (comportament identic). Un nume în afara listei închise oprește construirea.
//
//   node scripts/generate-extension-overrides.mjs [--source DIR] [--target DIR]
//   (sau ECOM_EXTENSIONS_SOURCE=DIR; implicit ./extensions)
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

// Aceeași listă ca în apps/web/src/extensions-map/overridable.ts (un test le compară)
const ALLOWED = ["ProductCard", "StoreFooter"];

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : (process.argv[index + 1] ?? fallback);
}

const root = process.cwd();
const source = resolve(
  arg("--source", process.env.ECOM_EXTENSIONS_SOURCE ?? join(root, "extensions")),
);
const target = resolve(arg("--target", join(root, "apps/web/src/extensions-map")));
const folder = join(source, "overrides");
const copies = join(target, "overrides");

rmSync(copies, { recursive: true, force: true });

const found = [];
if (existsSync(folder)) {
  if (lstatSync(folder).isSymbolicLink()) {
    console.error("extensions/overrides nu poate fi o legătură simbolică.");
    process.exit(1);
  }
  for (const name of readdirSync(folder).sort()) {
    const full = join(folder, name);
    if (name.startsWith(".")) continue;
    const stat = lstatSync(full);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      console.error(
        `extensions/overrides/${name}: doar fișiere obișnuite (fără legături și foldere).`,
      );
      process.exit(1);
    }
    const match = /^([A-Za-z]+)\.tsx$/.exec(name);
    if (!match || !ALLOWED.includes(match[1])) {
      console.error(
        `extensions/overrides/${name}: nume nepermis. Se pot înlocui doar: ${ALLOWED.join(", ")} (fișier «Nume.tsx»).`,
      );
      process.exit(1);
    }
    found.push(match[1]);
  }
}

if (found.length > 0) {
  mkdirSync(copies, { recursive: true });
  for (const name of found) cpSync(join(folder, `${name}.tsx`), join(copies, `${name}.tsx`));
}

const lines = [
  "/**",
  " * GENERAT de scripts/generate-extension-overrides.mjs: nu edita și nu comite. Harta înlocuirilor de componente (Faza 19).",
  " */",
  'import type { OverrideMap } from "./overridable";',
  ...found.map((name) => `import ${name} from "./overrides/${name}";`),
  "",
  `export const EXTENSION_OVERRIDES: OverrideMap = {${found.length ? ` ${found.join(", ")} ` : ""}};`,
  "",
];
writeFileSync(join(target, "overrides.ts"), lines.join("\n"));
console.log(
  found.length
    ? `înlocuiri de componente: ${found.join(", ")}`
    : "înlocuiri de componente: niciuna",
);
