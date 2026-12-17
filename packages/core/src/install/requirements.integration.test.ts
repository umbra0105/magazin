import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { databaseProbes } from "./requirements";

const db = getDb();

afterAll(async () => {
  await db.$disconnect();
});

describe("cerințele pe Postgres real", () => {
  it("versiunea, extensiile și migrațiile aplicate din cele existente", async () => {
    const probes = databaseProbes(db, resolve("packages/db/prisma/migrations"));
    expect((await probes.database()).version).toMatch(/^\d+(\.\d+)?$/);
    expect(await probes.missingExtensions()).toEqual([]);
    const { applied, available } = await probes.migrations();
    expect(available).toBeGreaterThan(50);
    expect(applied).toBe(available);
  });
});
