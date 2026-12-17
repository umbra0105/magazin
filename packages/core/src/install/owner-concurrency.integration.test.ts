/**
 * Doi Owneri simultani nu pot apărea (Faza 18c). Cere COMMIT-uri reale, deci rulează într-o bază proprie, creată aici și
 * ștearsă la sfârșit: în `ecom_test` nu rămân rânduri de audit.
 */
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDbClient, type PrismaClient } from "@ecom/db";
import { prepareTestDatabase } from "../../../db/test/prepare-test-database";
import { MemoryCounterStore } from "../auth/counter-store";
import { createOwnerAccount } from "../auth/create-admin";
import { runBaseSeed } from "../seed/base-seed";
import { createFakeCache } from "../test-utils/fake-cache";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { writeInstallValue } from "./state";
import { INSTALL_STEPS } from "./steps";
import { createInstallWizard, type InstallWizardDeps } from "./wizard";

const DATABASE = "ecom_install_race_test";
const devUrl = process.env["DATABASE_URL"] ?? "";
const urlOf = (name: string): string => {
  const url = new URL(devUrl);
  url.pathname = `/${name}`;
  return url.toString();
};

async function maintenance(sql: string): Promise<void> {
  const client = new Client({ connectionString: urlOf("postgres") });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

let db: PrismaClient;

beforeAll(async () => {
  await maintenance(`DROP DATABASE IF EXISTS "${DATABASE}" WITH (FORCE)`);
  await prepareTestDatabase(urlOf(DATABASE), process.env["REDIS_URL"], resolve("packages/db"));
  process.env["DATABASE_URL"] = urlOf(DATABASE);
  db = createDbClient({ max: 12 });
  process.env["DATABASE_URL"] = devUrl;
  await runBaseSeed(db);
}, 120_000);

afterAll(async () => {
  await db?.$disconnect();
  await maintenance(`DROP DATABASE IF EXISTS "${DATABASE}" WITH (FORCE)`);
}, 60_000);

beforeEach(async () => {
  await db.userRole.deleteMany();
  await db.setting.deleteMany({ where: { key: { startsWith: "install." } } });
});

const password = () => randomBytes(18).toString("base64url");
const input = (n: number) => ({
  name: `Om ${n}`,
  email: `om-${n}-${randomBytes(4).toString("hex")}@test.invalid`,
  password: password(),
});
const owners = () => db.userRole.count({ where: { role: { key: "owner" } } });

describe("un singur Owner sub concurență (Postgres real)", () => {
  it("cinci creări simultane ale contului Owner: una reușește", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, (_, n) =>
        db.$transaction((tx) => createOwnerAccount(tx, input(n)), { timeout: 60_000 }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await owners()).toBe(1);
  });

  it("cinci finalizări simultane: un Owner, un singur «instalare încheiată»", async () => {
    const settings = new SettingsService(createPrismaSettingsStore(db), createFakeCache().cache);
    const wizard = createInstallWizard({
      db,
      transaction: (fn) => db.$transaction((tx) => fn(tx as PrismaClient), { timeout: 60_000 }),
      writes: {} as InstallWizardDeps["writes"],
      settings,
      branding: {} as InstallWizardDeps["branding"],
      counters: new MemoryCounterStore(),
      appKey: randomBytes(32).toString("base64"),
      code: { status: "absent" },
      production: false,
      requirements: async () => [],
      appUrl: "http://localhost:3100",
      media: {} as InstallWizardDeps["media"],
      audit: {} as InstallWizardDeps["audit"],
      content: {} as InstallWizardDeps["content"],
    });
    await writeInstallValue(db, "steps", [...INSTALL_STEPS]);
    const before = await db.auditLog.count({ where: { action: "install.completed" } });

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, (_, n) => {
        const data = input(n);
        return wizard.finalize(undefined, { ...data, passwordConfirm: data.password });
      }),
    );

    const succeeded = results.filter((r) => r.status === "fulfilled" && r.value.ok);
    expect(succeeded).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected")
        expect(result.reason).toMatchObject({ code: "INSTALL_CLOSED" });
    }
    expect(await owners()).toBe(1);
    expect(await db.auditLog.count({ where: { action: "install.completed" } })).toBe(before + 1);
  });
});
