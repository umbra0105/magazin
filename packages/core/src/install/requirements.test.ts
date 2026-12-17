import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  REQUIRED_EXTENSIONS,
  checkRequirements,
  type Requirement,
  type RequirementProbes,
} from "./requirements";

const APP_KEY = Buffer.alloc(32, 3).toString("base64");
const fail = () => Promise.reject(new Error("parola=secret conexiune refuzată"));

const healthy = (over: Partial<RequirementProbes> = {}): RequirementProbes => ({
  nodeVersion: "24.7.0",
  database: async () => ({ version: "16.4" }),
  missingExtensions: async () => [],
  migrations: async () => ({ applied: 52, available: 52 }),
  redis: async () => undefined,
  storage: async () => undefined,
  trustedProxyHops: async () => 1,
  appKey: APP_KEY,
  appUrl: "https://magazin.example.com",
  production: true,
  ...over,
});

const levels = (items: Requirement[]) =>
  Object.fromEntries(items.map((item) => [item.id, item.level]));

describe("cerințele instalării", () => {
  it("totul în regulă: toate verzi, cu versiunile și numărul de migrații", async () => {
    const items = await checkRequirements(healthy());
    expect(new Set(items.map((item) => item.level))).toEqual(new Set(["ok"]));
    expect(items.find((item) => item.id === "database")?.detail).toEqual({ version: "16.4" });
    expect(items.find((item) => item.id === "migrations")?.detail).toEqual({
      applied: 52,
      available: 52,
    });
  });

  it.each([
    ["node", { nodeVersion: "24.6.9" }],
    ["node", { nodeVersion: "22.11.0" }],
    ["extensions", { missingExtensions: async () => ["unaccent"] }],
    ["migrations", { migrations: async () => ({ applied: 51, available: 52 }) }],
    ["redis", { redis: fail }],
    ["storage", { storage: fail }],
    ["appKey", { appKey: "scurta" }],
    ["appKey", { appKey: undefined }],
    ["appUrl", { appUrl: "magazin" }],
  ] as const)("%s în roșu când lipsește sau e greșit", async (id, over) => {
    expect(levels(await checkRequirements(healthy(over)))[id]).toBe("fail");
  });

  it("baza care nu răspunde: roșu pe bază și pe ce depinde de ea, fără mesajul tehnic", async () => {
    const items = await checkRequirements(
      healthy({
        database: fail,
        missingExtensions: fail,
        migrations: fail,
        trustedProxyHops: fail,
      }),
    );
    expect(levels(items)).toMatchObject({
      database: "fail",
      extensions: "fail",
      migrations: "fail",
      redis: "ok",
    });
    expect(JSON.stringify(items)).not.toContain("secret");
  });

  it("o verificare care nu răspunde deloc nu blochează pagina", async () => {
    const items = await checkRequirements(
      healthy({ redis: () => new Promise<void>(() => undefined) }),
      50,
    );
    expect(levels(items)["redis"]).toBe("fail");
  });

  it("în producție, adresă fără https și zero proxy-uri sunt avertismente; local sau în dezvoltare nu", async () => {
    const warned = await checkRequirements(
      healthy({ appUrl: "http://magazin.example.com", trustedProxyHops: async () => 0 }),
    );
    expect(levels(warned)).toMatchObject({ appUrl: "warn", trustedProxy: "warn" });
    for (const over of [{ appUrl: "http://localhost:3100" }, { production: false }]) {
      const items = await checkRequirements(healthy({ appUrl: "http://m.example.com", ...over }));
      expect(levels(items)["appUrl"]).toBe("ok");
    }
  });

  it("extensiile cerute sunt exact cele create de migrații", () => {
    const root = fileURLToPath(new URL("../../../db/prisma/migrations/", import.meta.url));
    const created = new Set<string>();
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const sql = readFileSync(`${root}${entry.name}/migration.sql`, "utf8");
      for (const match of sql.matchAll(/CREATE EXTENSION (?:IF NOT EXISTS )?"?([\w-]+)"?/gi)) {
        created.add(match[1]!.toLowerCase());
      }
    }
    expect([...REQUIRED_EXTENSIONS].sort()).toEqual([...created].sort());
  });
});
