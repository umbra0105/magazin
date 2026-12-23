import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Redis } from "ioredis";
import { getDb } from "@ecom/db";
import { restoreE2eOblioStock } from "../../test/e2e-support";
import { createPrismaSettingsStore } from "./prisma-store";
import { SETTINGS_CACHE_KEY, SettingsService } from "./settings-service";

const redis = new Redis(process.env["REDIS_URL"] ?? "redis://localhost:6379");
const db = getDb();
const service = new SettingsService(createPrismaSettingsStore(db), redis);

describe("SettingsService (Postgres + Redis reale)", () => {
  beforeEach(async () => {
    await db.setting.deleteMany();
    await redis.del(SETTINGS_CACHE_KEY);
  });

  afterAll(async () => {
    await db.setting.deleteMany();
    await redis.del(SETTINGS_CACHE_KEY);
    redis.disconnect();
    await db.$disconnect();
  });

  it("scrie în DB, cache-uiește în Redis și invalidează la scriere", async () => {
    expect(await service.get("tax.standardRate")).toBe(21);
    expect(await redis.exists(SETTINGS_CACHE_KEY)).toBe(1);

    await service.set("tax.standardRate", 19);
    expect(await redis.exists(SETTINGS_CACHE_KEY)).toBe(0);
    expect(await service.get("tax.standardRate")).toBe(19);

    const row = await db.setting.findUnique({ where: { key: "tax.standardRate" } });
    expect(row?.value).toBe(19);
    expect(row?.group).toBe("tax");
  });

  it("citește din cache chiar dacă DB-ul s-a schimbat pe lângă service", async () => {
    await service.set("general.storeName", "A");
    expect(await service.get("general.storeName")).toBe("A");
    await db.setting.update({ where: { key: "general.storeName" }, data: { value: "B" } });
    expect(await service.get("general.storeName")).toBe("A");
    await service.invalidate();
    expect(await service.get("general.storeName")).toBe("B");
  });

  /**
   * Incidentul CI din 2026-11-06: un ajutor E2E ștergea o setare din SQL, iar serverul E2E continua s-o citească din cache-ul
   * Redis al setărilor (TTL 300 s), deci reîncercarea vedea valoarea încercării anterioare. Ajutorul trebuie să invalideze
   * cache-ul, ca `setE2eFeatureFlag` pentru flag-uri. Stă în acest fișier pentru că folosește aceeași cheie Redis ca testele
   * de mai sus (fișiere paralele ar șterge cheia una altuia).
   */
  it("setarea ștearsă direct din bază de ajutorul E2E nu mai e servită din cache", async () => {
    const chosen = [{ workStation: "Sediu", management: "Dintr-o încercare anterioară" }];
    await service.set("inventory.oblioReadManagements", chosen);
    expect(await service.get("inventory.oblioReadManagements")).toEqual(chosen);
    expect(await redis.exists(SETTINGS_CACHE_KEY)).toBe(1);

    await restoreE2eOblioStock([]);

    expect(await db.setting.count({ where: { key: "inventory.oblioReadManagements" } })).toBe(0);
    expect(await service.get("inventory.oblioReadManagements")).toEqual([]);
  });

  it("setări rămase de la SmartBill în bază nu strică nimic", async () => {
    await db.setting.createMany({
      data: [
        { key: "inventory.smartbillWarehouses", group: "inventory", value: ["Gestiune veche"] },
        { key: "invoicing.provider", group: "invoicing", value: "smartbill" },
      ],
    });
    await service.invalidate();
    expect((await service.getGroup("inventory")).oblioSyncMinutes).toBe(15);
    expect((await service.getGroup("invoicing")).provider).toBe("");
  });
});
