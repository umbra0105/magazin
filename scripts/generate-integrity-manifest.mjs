#!/usr/bin/env node
// Generează manifestul de integritate al fișierelor de cod din imagine (Faza 19): sume SHA-256 ale fișierelor core.
// Rulează DOAR la construirea imaginii (Dockerfile), după `next build`. Fără dependențe. Regulile de scanare se scriu în
// manifest (`rules`), iar verificarea de la rulare (packages/core/src/system/integrity.ts) le citește de acolo: un singur loc.
//
// Excluse prin construcție: `extensions/`, `storage/`, `.env`, `cache/`, `node_modules/` și tot ce nu e cod (`.html`, `.rsc`,
// `.meta`, imagini): Next le rescrie la rulare, iar o schimbare legitimă n-are voie să pară «modificare».
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const DEFAULT_ROOTS = ["apps/web/server.js", "apps/web/.next/server", "apps/web/.next/static"];
const EXTENSIONS = [".js", ".mjs", ".cjs", ".css"];
const EXCLUDE_DIRS = ["node_modules", "cache", "extensions", "storage", ".git"];

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  if (value === undefined) {
    console.error(`${name} cere o valoare`);
    process.exit(2);
  }
  return value;
}

const root = resolve(arg("--root", process.cwd()));
const version = arg("--version", "");
const out = resolve(arg("--out", join(root, "integrity.json")));
const roots = arg("--roots", DEFAULT_ROOTS.join(",")).split(",").filter(Boolean);
if (!/^\d+\.\d+\.\d+([-+][0-9A-Za-z.+-]+)?$/.test(version)) {
  console.error("--version cere o versiune semantică (de exemplu 0.1.0)");
  process.exit(2);
}

function* walk(path) {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) return;
  if (stat.isFile()) {
    if (EXTENSIONS.some((extension) => path.endsWith(extension))) yield path;
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of readdirSync(path).sort()) {
    if (EXCLUDE_DIRS.includes(name)) continue;
    yield* walk(join(path, name));
  }
}

const files = {};
for (const entry of roots) {
  const absolute = join(root, entry);
  try {
    for (const file of walk(absolute)) {
      const key = relative(root, file).split(sep).join("/");
      files[key] = createHash("sha256").update(readFileSync(file)).digest("hex");
    }
  } catch (error) {
    if (error && error.code === "ENOENT") continue;
    throw error;
  }
}

const sorted = Object.fromEntries(
  Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
);
const manifest = {
  version: 1,
  generatedAt: new Date().toISOString(),
  appVersion: version,
  rules: { roots, extensions: EXTENSIONS, excludeDirs: EXCLUDE_DIRS },
  files: sorted,
};
writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`integritate: ${Object.keys(sorted).length} de fișiere în ${out}`);
