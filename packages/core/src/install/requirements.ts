/**
 * Cerințele instalării, doar ca STARE (Faza 18c): nimic nu se configurează și nimic nu se repară de aici. Fără texte și
 * fără mesaje tehnice: mesajele sunt în interfață, iar erorile (care pot conține parole din adrese) se aruncă aici.
 * `fail` blochează pasul următor, `warn` lasă să continui.
 */
import { readdir } from "node:fs/promises";
import type { PrismaClient } from "@ecom/db";
import { CHECK_TIMEOUT_MS, runCheck } from "../health/checks";

export interface Requirement {
  id: RequirementId;
  level: "ok" | "warn" | "fail";
  detail?: Record<string, string | number>;
}

export type RequirementId =
  | "node"
  | "database"
  | "extensions"
  | "migrations"
  | "redis"
  | "storage"
  | "appKey"
  | "appUrl"
  | "trustedProxy";

/** Extensiile Postgres create de migrații (un test compară lista cu migrațiile). */
export const REQUIRED_EXTENSIONS = ["pg_trgm", "unaccent"] as const;
const MIN_NODE: readonly [number, number] = [24, 7];

export interface RequirementProbes {
  nodeVersion: string;
  database(): Promise<{ version: string }>;
  missingExtensions(): Promise<string[]>;
  migrations(): Promise<{ applied: number; available: number }>;
  redis(): Promise<void>;
  storage(): Promise<void>;
  trustedProxyHops(): Promise<number>;
  appKey: string | undefined;
  appUrl: string | undefined;
  production: boolean;
}

/** Verificările care ating baza, pe clientul dat. `migrationsDir` = folderul migrațiilor din pachet. */
export function databaseProbes(
  db: Pick<PrismaClient, "$queryRaw">,
  migrationsDir: string,
): Pick<RequirementProbes, "database" | "missingExtensions" | "migrations"> {
  return {
    async database() {
      const rows = await db.$queryRaw<{ server_version: string }[]>`SHOW server_version`;
      return { version: String(rows[0]?.server_version ?? "").split(" ")[0]! };
    },
    async missingExtensions() {
      // instalată sau, pe o bază nemigrată, măcar disponibilă pe server
      const rows = await db.$queryRaw<{ name: string }[]>`
        SELECT extname::text AS name FROM pg_extension
        UNION SELECT name::text FROM pg_available_extensions`;
      const present = new Set(rows.map((row) => row.name));
      return REQUIRED_EXTENSIONS.filter((name) => !present.has(name));
    },
    async migrations() {
      const available = (await readdir(migrationsDir, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
      const table = await db.$queryRaw<{ ready: boolean }[]>`
        SELECT to_regclass('_prisma_migrations') IS NOT NULL AS ready`;
      const rows =
        table[0]?.ready === true
          ? await db.$queryRaw<{ migration_name: string }[]>`
              SELECT migration_name FROM _prisma_migrations
              WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`
          : [];
      const done = new Set(rows.map((row) => row.migration_name));
      return {
        applied: available.filter((name) => done.has(name)).length,
        available: available.length,
      };
    },
  };
}

function nodeOk(version: string): boolean {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  return major > MIN_NODE[0] || (major === MIN_NODE[0] && minor >= MIN_NODE[1]);
}

function appUrlLevel(value: string | undefined, production: boolean): Requirement["level"] {
  let url: URL;
  try {
    url = new URL(value ?? "");
  } catch {
    return "fail";
  }
  if (url.protocol === "https:") return "ok";
  if (url.protocol !== "http:") return "fail";
  const host = url.hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost");
  return production && !local ? "warn" : "ok";
}

export async function checkRequirements(
  probes: RequirementProbes,
  timeoutMs: number = CHECK_TIMEOUT_MS,
): Promise<Requirement[]> {
  const probe = async <T>(work: () => Promise<T>): Promise<{ ok: true; value: T } | null> => {
    let value: T | undefined;
    const result = await runCheck(async () => {
      value = await work();
    }, timeoutMs);
    return result.ok ? { ok: true, value: value as T } : null;
  };

  const [database, extensions, migrations, redis, storage, hops] = await Promise.all([
    probe(() => probes.database()),
    probe(() => probes.missingExtensions()),
    probe(() => probes.migrations()),
    probe(() => probes.redis()),
    probe(() => probes.storage()),
    probe(() => probes.trustedProxyHops()),
  ]);
  const level = (ok: boolean): Requirement["level"] => (ok ? "ok" : "fail");

  return [
    {
      id: "node",
      level: level(nodeOk(probes.nodeVersion)),
      detail: { version: probes.nodeVersion },
    },
    {
      id: "database",
      level: level(database !== null),
      ...(database && { detail: { version: database.value.version } }),
    },
    {
      id: "extensions",
      level: level(extensions !== null && extensions.value.length === 0),
      ...(extensions &&
        extensions.value.length > 0 && { detail: { missing: extensions.value.join(", ") } }),
    },
    {
      id: "migrations",
      level: level(migrations !== null && migrations.value.applied === migrations.value.available),
      ...(migrations && { detail: { ...migrations.value } }),
    },
    { id: "redis", level: level(redis !== null) },
    { id: "storage", level: level(storage !== null) },
    {
      id: "appKey",
      level: level(Buffer.from(probes.appKey ?? "", "base64").length === 32),
    },
    { id: "appUrl", level: appUrlLevel(probes.appUrl, probes.production) },
    {
      id: "trustedProxy",
      level: hops !== null && (hops.value > 0 || !probes.production) ? "ok" : "warn",
      ...(hops && { detail: { hops: hops.value } }),
    },
  ];
}
