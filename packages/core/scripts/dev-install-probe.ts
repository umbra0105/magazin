/**
 * DOAR PENTRU DEZVOLTARE (Faza 18c): pregătește o instalare de probă și pornește pe ea build-ul de producție, ca asistentul
 * `/install` să poată fi verificat fără imagini Docker. Numele `dev-*` îl ține în afara imaginilor.
 *
 *   npm.cmd run dev:install-probe            creează baza de probă, afișează codul o dată, pornește pe portul 3100
 *   npm.cmd run dev:install-probe -- --drop  șterge DOAR baza și fișierele de probă
 *
 * Cere înainte build-ul: `NEXT_DIST_DIR=.next-verificare` și `build:web`. Nu atinge dev serverul (3000) și nici bazele
 * `ecom` / `ecom_test`: baza se numește mereu `ecom_install_probe`, iar Redis folosește un index separat.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { Redis } from "ioredis";
import { Client } from "pg";
import { createDbClient } from "@ecom/db";
import { runBaseSeed } from "../src/seed/base-seed";
import { loadRootEnv } from "./_runtime";

const DATABASE = "ecom_install_probe";
const PORT = 3100;
const REDIS_INDEX = 5;
const DIST_DIR = ".next-verificare";

const path = (relative: string): string =>
  fileURLToPath(new URL(`../../../${relative}`, import.meta.url));
const PROBE_DIR = path("local-data/install-probe");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function withName(databaseUrl: string, name: string): string {
  const url = new URL(databaseUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

function probeRedisUrl(redisUrl: string): string {
  const url = new URL(redisUrl);
  if (Number(url.pathname.replace("/", "") || 0) === REDIS_INDEX) {
    fail(`Dezvoltarea folosește deja Redis ${REDIS_INDEX}; proba are nevoie de un index separat.`);
  }
  url.pathname = `/${REDIS_INDEX}`;
  return url.toString();
}

async function maintenance<T>(databaseUrl: string, work: (client: Client) => Promise<T>) {
  const client = new Client({ connectionString: withName(databaseUrl, "postgres") });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Șterge cheile aplicației din indexul de probă (setări în cache, limite, sesiuni). */
async function clearRedis(redisUrl: string): Promise<void> {
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
  redis.on("error", () => undefined);
  try {
    const keys = await redis.keys("ecom:*");
    if (keys.length > 0) await redis.del(...keys);
  } finally {
    redis.disconnect();
  }
}

const portIsFree = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const server = createServer()
      .once("error", () => resolve(false))
      .once("listening", () => server.close(() => resolve(true)));
    server.listen(port);
  });

async function main(): Promise<void> {
  loadRootEnv();
  const databaseUrl = process.env["DATABASE_URL"];
  const redisUrl = process.env["REDIS_URL"];
  if (!databaseUrl || !redisUrl) fail("Lipsesc DATABASE_URL sau REDIS_URL în .env.");
  const redisProbe = probeRedisUrl(redisUrl);

  if (process.argv.includes("--drop")) {
    await maintenance(databaseUrl, (client) =>
      client.query(`DROP DATABASE IF EXISTS "${DATABASE}" WITH (FORCE)`),
    );
    await clearRedis(redisProbe);
    rmSync(PROBE_DIR, { recursive: true, force: true });
    console.log(`Am șters baza «${DATABASE}» și fișierele de probă.`);
    return;
  }

  if (!existsSync(path(`apps/web/${DIST_DIR}/BUILD_ID`))) {
    fail(
      `Lipsește build-ul de probă (apps/web/${DIST_DIR}). Întâi:\n` +
        `  $env:NEXT_DIST_DIR = "${DIST_DIR}"\n  npm.cmd run build:web`,
    );
  }
  if (!(await portIsFree(PORT))) fail(`Portul ${PORT} e ocupat; oprește ce ascultă pe el.`);

  const exists = await maintenance(databaseUrl, async (client) => {
    const found = await client.query("select 1 from pg_database where datname = $1", [DATABASE]);
    if (found.rowCount) return true;
    await client.query(`CREATE DATABASE "${DATABASE}"`);
    return false;
  });
  if (exists) {
    fail(`Baza «${DATABASE}» există deja. Șterge-o întâi: npm.cmd run dev:install-probe -- --drop`);
  }
  const probeUrl = withName(databaseUrl, DATABASE);

  console.log("Aplic migrațiile pe baza de probă...");
  const migrated = spawnSync(
    process.execPath,
    [path("packages/db/node_modules/prisma/build/index.js"), "migrate", "deploy"],
    {
      cwd: path("packages/db"),
      env: { ...process.env, DATABASE_URL: probeUrl },
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  if (migrated.status !== 0) fail("Migrațiile au eșuat.");

  // datele de bază, FĂRĂ cont Owner: altfel asistentul ar fi închis
  process.env["DATABASE_URL"] = probeUrl;
  const db = createDbClient();
  try {
    await runBaseSeed(db);
  } finally {
    await db.$disconnect();
  }
  await clearRedis(redisProbe);

  const code = randomBytes(24).toString("hex");
  const probeEnv: Record<string, string> = {
    APP_URL: `http://localhost:${PORT}`,
    APP_KEY: randomBytes(32).toString("base64"),
    DATABASE_URL: probeUrl,
    REDIS_URL: redisProbe,
    STORAGE_DRIVER: "local",
    STORAGE_LOCAL_PATH: `${PROBE_DIR.replaceAll("\\", "/")}/storage`,
    INTERNAL_APP_ORIGIN: `http://127.0.0.1:${PORT}`,
    INSTALL_CODE: code,
  };
  mkdirSync(PROBE_DIR, { recursive: true });
  writeFileSync(
    `${PROBE_DIR}/probe.env`,
    `${Object.entries(probeEnv)
      .map(([key, value]) => `${key}=${value}`)
      .join("\n")}\n`,
  );

  console.log(
    `\nBaza de probă «${DATABASE}» e pregătită. Mediul: local-data/install-probe/probe.env`,
  );
  console.log(`Codul de instalare (îl vezi o singură dată aici):\n\n  ${code}\n`);
  console.log(`Deschide http://localhost:${PORT}/install  (Ctrl+C oprește serverul de probă)\n`);

  const server = spawn(
    process.execPath,
    [path("apps/web/node_modules/next/dist/bin/next"), "start", "--port", String(PORT)],
    {
      cwd: path("apps/web"),
      env: { ...process.env, ...probeEnv, NODE_ENV: "production", NEXT_DIST_DIR: DIST_DIR },
      stdio: "inherit",
    },
  );
  server.on("exit", (status) => process.exit(status ?? 0));
  process.on("SIGINT", () => server.kill("SIGINT"));
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
