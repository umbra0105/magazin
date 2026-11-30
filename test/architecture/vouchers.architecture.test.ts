import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Regulile de arhitectură ale voucherelor (Faza 15c):
 *  - registrul și voucherele se scriu DOAR din `vouchers/voucher-ledger.ts`;
 *  - aplicația nu modifică și nu șterge rânduri de registru și nu șterge niciodată un voucher;
 *  - variabila de sesiune care permite mutarea datelor unui voucher există doar în scriptul de dezvoltare `dev-voucher`.
 * Citește sursa ca text (fără testele și fără ajutoarele de test).
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const SOURCES = [
  "apps/web/src",
  "packages/core/src",
  "packages/core/scripts",
  "packages/jobs/src",
  "packages/emails/src",
  "packages/integrations/src",
  "scripts",
];
const SKIP_DIRS = new Set(["node_modules", ".next", "generated", "test-utils"]);

function files(directory: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return [];
  }
  return entries.flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return SKIP_DIRS.has(name) ? [] : files(path);
    return /\.(ts|tsx|mjs)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const sources = SOURCES.flatMap((dir) => files(join(root, dir))).map((path) => ({
  path: relative(root, path).replaceAll("\\", "/"),
  text: readFileSync(path, "utf8"),
}));
const LEDGER = "packages/core/src/vouchers/voucher-ledger.ts";
/** Ajutorul E2E (doar teste) creează și curăță date proprii. */
const E2E_SUPPORT = "packages/core/test/";

const matching = (pattern: RegExp, allowed: readonly string[] = []) =>
  sources
    .filter((file) => !allowed.includes(file.path) && !file.path.startsWith(E2E_SUPPORT))
    .filter((file) => pattern.test(file.text))
    .map((file) => file.path);

describe("arhitectura voucherelor", () => {
  it("scanează sursele", () => {
    expect(sources.some((file) => file.path === LEDGER)).toBe(true);
  });

  it("registrul de vouchere se scrie doar din voucher-ledger.ts", () => {
    expect(
      matching(/voucherTransaction\s*\.\s*(create|createMany|createManyAndReturn|upsert)\b/, [
        LEDGER,
      ]),
    ).toEqual([]);
    expect(matching(/INSERT\s+INTO\s+"?voucher(_transaction)?"?\b/i, [LEDGER])).toEqual([]);
  });

  it("voucherele se creează doar din voucher-ledger.ts", () => {
    expect(
      matching(/\bvoucher\s*\.\s*(create|createMany|createManyAndReturn|upsert)\b/, [LEDGER]),
    ).toEqual([]);
  });

  it("nimeni nu modifică sau șterge rânduri de registru și nu șterge vouchere", () => {
    expect(matching(/voucherTransaction\s*\.\s*(update|updateMany|delete|deleteMany)\b/)).toEqual(
      [],
    );
    expect(matching(/\bvoucher\s*\.\s*(delete|deleteMany)\b/)).toEqual([]);
    expect(matching(/DELETE\s+FROM\s+"?voucher(_transaction)?"?\b/i)).toEqual([]);
    expect(matching(/TRUNCATE[^;]*\bvoucher/i)).toEqual([]);
  });

  it("variabila care permite mutarea datelor unui voucher apare doar în scriptul de dezvoltare", () => {
    const users = matching(/ecom\.dev_voucher_dates/);
    expect(users.filter((path) => path !== "packages/core/scripts/dev-voucher.ts")).toEqual([]);
  });
});
