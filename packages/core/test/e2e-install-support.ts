/**
 * Baza și Redis-ul instalării izolate din `e2e/install.spec.ts` (Faza 18c). Doar nume de test: baza `ecom_e2e_install_test`
 * (niciodată `ecom_test`) și un index Redis propriu.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { Redis } from "ioredis";
import { Client } from "pg";
import { prepareTestDatabase } from "../../db/test/prepare-test-database";

const DATABASE = "ecom_e2e_install_test";
const REDIS_INDEX = 6;

const withPath = (url: string | undefined, path: string): string => {
  if (!url) throw new Error("Lipsesc adresele bazelor de test (le pune playwright.config.ts).");
  const next = new URL(url);
  next.pathname = `/${path}`;
  return next.toString();
};
export const installDatabaseUrl = (): string =>
  withPath(process.env["TEST_DATABASE_URL"], DATABASE);
export const installRedisUrl = (): string =>
  withPath(process.env["TEST_REDIS_URL"], String(REDIS_INDEX));

export async function installSql<T = unknown>(
  text: string,
  database: string = DATABASE,
): Promise<T[]> {
  const client = new Client({ connectionString: withPath(installDatabaseUrl(), database) });
  await client.connect();
  try {
    return (await client.query(text)).rows as T[];
  } finally {
    await client.end();
  }
}

export async function clearInstallRedis(): Promise<void> {
  const redis = new Redis(installRedisUrl(), { maxRetriesPerRequest: 1 });
  redis.on("error", () => undefined);
  try {
    const keys = await redis.keys("ecom:*");
    if (keys.length > 0) await redis.del(...keys);
  } finally {
    redis.disconnect();
  }
}

export async function dropInstallDatabase(): Promise<void> {
  await installSql(`DROP DATABASE IF EXISTS "${DATABASE}" WITH (FORCE)`, "postgres");
}

/** O bază nouă, migrată și cu datele de bază ale pachetului, FĂRĂ cont Owner: ce lasă `install.sh`. */
export async function createInstallDatabase(root: string): Promise<void> {
  await dropInstallDatabase();
  await clearInstallRedis();
  await prepareTestDatabase(installDatabaseUrl(), installRedisUrl(), resolve(root, "packages/db"));
  const seeded = spawnSync(
    process.execPath,
    ["--import", "tsx", resolve(root, "packages/core/scripts/seed.ts")],
    {
      cwd: resolve(root, "packages/core"),
      env: {
        ...process.env,
        DATABASE_URL: installDatabaseUrl(),
        REDIS_URL: installRedisUrl(),
      },
      encoding: "utf8",
    },
  );
  if (seeded.status !== 0) throw new Error(`seed-ul bazei de instalare a eșuat: ${seeded.stderr}`);
}
