/**
 * Două apăsări simultane pe «Ascunde lista» sau «Am salvat-o» dau o singură scriere și un singur rând de audit (Faza 18d).
 * Cere COMMIT-uri reale, deci rulează într-o bază proprie, creată aici și ștearsă la sfârșit: în `ecom_test` nu rămân
 * rânduri de audit.
 */
import { resolve } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDbClient, type PrismaClient } from "@ecom/db";
import { prepareTestDatabase } from "../../../db/test/prepare-test-database";
import { runBaseSeed } from "../seed/base-seed";
import { createStaff } from "../test-utils/staff-fixtures";
import { createOnboardingActions, type OnboardingTx } from "./actions";
import { readOnboardingState } from "./state";

const DATABASE = "ecom_onboarding_race_test";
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

const actions = () =>
  createOnboardingActions({
    transaction: (fn) =>
      db.$transaction((tx) => fn(tx as unknown as OnboardingTx), { timeout: 60_000 }),
  });

describe("sub concurență (Postgres real)", () => {
  it("cinci apăsări simultane pe «Ascunde lista»: o scriere, un rând de audit", async () => {
    const owner = await createStaff(db, "owner");
    const results = await Promise.all(Array.from({ length: 5 }, () => actions().hide(owner)));
    expect(results.filter((result) => result.changed)).toHaveLength(1);
    expect((await readOnboardingState(db)).hidden).toBe(true);
    expect(await db.auditLog.count({ where: { action: "onboarding.hide" } })).toBe(1);
  });

  it("cinci confirmări simultane ale memento-ului: o scriere, un rând de audit", async () => {
    const owner = await createStaff(db, "owner");
    const results = await Promise.all(
      Array.from({ length: 5 }, () => actions().confirmAppKeySaved(owner)),
    );
    expect(results.filter((result) => result.changed)).toHaveLength(1);
    expect((await readOnboardingState(db)).appKeySavedAt).not.toBe("");
    expect(await db.auditLog.count({ where: { action: "onboarding.appkey_saved" } })).toBe(1);
  });
});
