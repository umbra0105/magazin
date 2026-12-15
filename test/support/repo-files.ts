import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Rădăcina depozitului și citirea fișierelor, pentru testele de arhitectură ale pachetului. */
export const root = fileURLToPath(new URL("../../", import.meta.url));
export const read = (path: string): string => readFileSync(join(root, path), "utf8");

/** Toate fișierele din depozit, fără directoarele generate sau locale. */
export function repoFiles(dir = ""): string[] {
  const skipped =
    /^(node_modules|\.git|\.turbo|\.next.*|local-data|test-results|playwright-report|generated)$/;
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    if (skipped.test(entry.name)) return [];
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    return entry.isDirectory() ? repoFiles(path) : [path];
  });
}

/** Directoarele din `apps/web/src/app` (rutele aplicației), relativ la `app`. */
export function appRouteDirs(dir = ""): string[] {
  const base = `apps/web/src/app${dir ? `/${dir}` : ""}`;
  return readdirSync(join(root, base), { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [];
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    return [path, ...appRouteDirs(path)];
  });
}
