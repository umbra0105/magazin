/**
 * Verificarea de integritate a fișierelor core (Faza 19, docs/08 §3): compară sumele SHA-256 din manifestul generat la
 * construirea imaginii (`scripts/generate-integrity-manifest.mjs`) cu fișierele de pe disc. **Doar avertisment**: nu oprește
 * niciodată magazinul, nu aruncă și nu face nicio cerere de rețea. Rezultatul se memorează (`system.integrity`) și se arată
 * doar în ecranul «Actualizări»; nu se publică în pagini publice.
 */
import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import type { settingGroups } from "../settings/registry";

export const MAX_LISTED_FILES = 100;
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024;
const POOL = 16;

export type IntegrityResult = NonNullable<z.output<typeof settingGroups.system.integrity>>;

/** O cale relativă a manifestului: cu `/`, fără rădăcină, fără `..`, fără bară inversă. */
function isSafeRelative(path: string): boolean {
  if (path.length === 0 || path.length > 300 || path.includes("\\") || path.includes("\0"))
    return false;
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path)) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

const relativePath = z.string().refine(isSafeRelative, { error: "cale nepermisă în manifest" });

const manifestSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string(),
  appVersion: z.string(),
  rules: z.object({
    roots: z.array(relativePath),
    extensions: z.array(z.string().regex(/^\.[a-z0-9]+$/)),
    excludeDirs: z.array(z.string().min(1)),
  }),
  files: z.record(relativePath, z.string().regex(/^[0-9a-f]{64}$/)),
});

async function sha256(path: string): Promise<string | null> {
  try {
    return createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
  } catch {
    return null;
  }
}

async function scan(
  root: string,
  entry: string,
  rules: { extensions: string[]; excludeDirs: string[] },
  into: Set<string>,
): Promise<void> {
  const absolute = join(root, entry);
  let stat;
  try {
    stat = await lstat(absolute);
  } catch {
    return;
  }
  if (stat.isSymbolicLink()) return;
  if (stat.isFile()) {
    if (rules.extensions.some((extension) => absolute.endsWith(extension))) {
      into.add(relative(root, absolute).split(sep).join("/"));
    }
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of await readdir(absolute)) {
    if (rules.excludeDirs.includes(name)) continue;
    await scan(root, `${entry}/${name}`, rules, into);
  }
}

function result(
  now: () => Date,
  status: IntegrityResult["status"],
  partial: Partial<Pick<IntegrityResult, "total" | "modified" | "missing" | "added">> = {},
): IntegrityResult {
  const lists = {
    modified: partial.modified ?? [],
    missing: partial.missing ?? [],
    added: partial.added ?? [],
  };
  const truncated = Object.values(lists).some((list) => list.length > MAX_LISTED_FILES);
  return {
    checkedAt: now().toISOString(),
    status,
    total: partial.total ?? 0,
    modified: lists.modified.slice(0, MAX_LISTED_FILES),
    missing: lists.missing.slice(0, MAX_LISTED_FILES),
    added: lists.added.slice(0, MAX_LISTED_FILES),
    truncated,
  };
}

export async function verifyIntegrity(input: {
  root: string;
  manifestPath: string;
  now?: () => Date;
}): Promise<IntegrityResult> {
  const now = input.now ?? (() => new Date());
  try {
    const root = resolve(input.root);
    let text: string;
    try {
      const stat = await lstat(input.manifestPath);
      if (!stat.isFile() || stat.size > MAX_MANIFEST_BYTES) return result(now, "error");
      text = await readFile(input.manifestPath, "utf8");
    } catch {
      return result(now, "manifest_missing");
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return result(now, "error");
    }
    const parsed = manifestSchema.safeParse(json);
    if (!parsed.success) return result(now, "error");
    const manifest = parsed.data;

    const listed = Object.entries(manifest.files);
    const modified: string[] = [];
    const missing: string[] = [];
    for (let start = 0; start < listed.length; start += POOL) {
      await Promise.all(
        listed.slice(start, start + POOL).map(async ([path, expected]) => {
          const actual = await sha256(join(root, path));
          if (actual === null) missing.push(path);
          else if (actual !== expected) modified.push(path);
        }),
      );
    }
    const found = new Set<string>();
    for (const entry of manifest.rules.roots) await scan(root, entry, manifest.rules, found);
    const added = [...found].filter((path) => !(path in manifest.files));

    const sort = (list: string[]) => list.sort();
    const dirty = modified.length + missing.length + added.length > 0;
    return result(now, dirty ? "modified" : "ok", {
      total: listed.length,
      modified: sort(modified),
      missing: sort(missing),
      added: sort(added),
    });
  } catch {
    return result(now, "error");
  }
}
