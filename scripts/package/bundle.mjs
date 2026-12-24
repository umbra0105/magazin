#!/usr/bin/env node
// Împachetează în JavaScript worker-ul și comenzile de administrare ale pachetului (Faza 21): imaginea lor NU conține sursele
// TypeScript ale proiectului. Codul pachetelor `@ecom/*` intră în bundle (minificat); dependențele din npm rămân în
// `node_modules`, ca până acum. Rulează în etapa `bundle` din Dockerfile:  node scripts/package/bundle.mjs --out /app/dist
//
// Rezultat: worker.mjs, cli/<comandă>.mjs, chunks/, db/ (configurația, schema și migrările Prisma), data/ (date de referință),
// externals.json + check-externals.mjs (dovada, la construire, că fiecare dependență lăsată afară se găsește în imagine).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

const root = resolve(fileURLToPath(new URL("../../", import.meta.url)));

/** Comenzile de administrare din pachet; aceeași listă de permise ca în `.dockerignore` și în testul de arhitectură. */
export const COMMANDS = {
  seed: "packages/core/scripts/seed.ts",
  "db-roles": "packages/core/scripts/db-roles.ts",
  "admin-create": "packages/core/scripts/admin-create.ts",
  "admin-set-password": "packages/core/scripts/admin-set-password.ts",
  "admin-unlock": "packages/core/scripts/admin-unlock.ts",
  "admin-reset-2fa": "packages/core/scripts/admin-reset-2fa.ts",
  "storage-init": "packages/core/scripts/storage-init.ts",
  "system-record": "packages/core/scripts/system-record.ts",
  "rbac-revoke": "packages/core/scripts/rbac-revoke.ts",
  "media-regenerate": "packages/jobs/scripts/media-regenerate.ts",
};

/** Pasul `migrate` din Compose: migrările, drepturile utilizatorului aplicației, apoi seed-ul de bază (idempotent). */
export const MIGRATE_SCRIPT = [
  "#!/bin/sh",
  "# La fiecare pornire a stivei: migrările, drepturile utilizatorului aplicației, apoi seed-ul de bază.",
  "set -eu",
  "cd /app/dist/db",
  "node /app/node_modules/prisma/build/index.js migrate deploy --config /app/dist/db/prisma.config.mjs",
  "cd /app",
  "node /app/dist/cli/db-roles.mjs",
  "node /app/dist/cli/seed.mjs",
  "",
].join("\n");

const CHECK = `// Fiecare dependență lăsată în afara bundle-ului trebuie să se poată încărca din imagine (rulat la construire).
import { readFileSync } from "node:fs";
const missing = [];
for (const name of JSON.parse(readFileSync(new URL("./externals.json", import.meta.url), "utf8"))) {
  try {
    import.meta.resolve(name);
  } catch {
    missing.push(name);
  }
}
if (missing.length > 0) {
  console.error("lipsesc din imagine: " + missing.join(", "));
  process.exit(1);
}
console.log("dependențele bundle-ului se găsesc");
`;

/** Pachetele proiectului intră în bundle; orice alt nume (npm) rămâne import obișnuit. */
const keepProjectCode = {
  name: "codul-proiectului-in-bundle",
  setup(builder) {
    builder.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.kind === "entry-point" || args.path.startsWith("@ecom/")) return undefined;
      // cale absolută pe Windows (C:\...): fișier de pe disc, nu un pachet
      if (/^[A-Za-z]:[\\/]/.test(args.path)) return undefined;
      return { path: args.path, external: true };
    });
  },
};

export async function bundlePackage(out) {
  // încărcat doar aici: testele citesc constantele de mai sus fără unealta de împachetare
  const { build } = await import("esbuild");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const result = await build({
    absWorkingDir: root,
    entryPoints: [
      { in: "packages/jobs/src/main.ts", out: "worker" },
      ...Object.entries(COMMANDS).map(([name, file]) => ({ in: file, out: `cli/${name}` })),
      { in: "packages/db/prisma.config.ts", out: "db/prisma.config" },
    ],
    outdir: out,
    outExtension: { ".js": ".mjs" },
    chunkNames: "chunks/[hash]",
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "node",
    target: "node24",
    jsx: "automatic",
    tsconfig: "tsconfig.base.json",
    // cod compilat, nu surse: fără comentarii și fără formatare; numele funcțiilor și claselor rămân pentru jurnale
    minify: true,
    keepNames: true,
    sourcemap: false,
    legalComments: "none",
    metafile: true,
    logLevel: "warning",
    plugins: [keepProjectCode],
  });

  const externals = new Set();
  for (const output of Object.values(result.metafile.outputs)) {
    for (const item of output.imports) {
      if (item.external && !item.path.startsWith("node:")) externals.add(item.path);
    }
  }
  const { builtinModules } = await import("node:module");
  const builtins = new Set(builtinModules);
  writeFileSync(
    join(out, "externals.json"),
    `${JSON.stringify([...externals].filter((name) => !builtins.has(name)).sort(), null, 2)}\n`,
  );
  writeFileSync(join(out, "check-externals.mjs"), CHECK);

  // Prisma: schema și migrările (SQL) sunt ce aplică baza de date; stau lângă configurația compilată
  cpSync(join(root, "packages/db/prisma"), join(out, "db/prisma"), { recursive: true });
  // datele de referință citite de seed (../data față de cli/seed.mjs)
  cpSync(join(root, "packages/core/data"), join(out, "data"), { recursive: true });

  writeFileSync(join(out, "migrate.sh"), MIGRATE_SCRIPT);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf("--out");
  const out = index === -1 ? undefined : process.argv[index + 1];
  if (!out) {
    console.error("Folosire: node scripts/package/bundle.mjs --out DIRECTOR");
    process.exit(2);
  }
  await bundlePackage(resolve(out));
  console.log(
    `bundle gata în ${out}: ${JSON.parse(readFileSync(join(out, "externals.json"), "utf8")).length} dependențe externe`,
  );
}
