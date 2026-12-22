import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { ForbiddenError } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { BrandingService } from "../branding/branding-service";
import { createPrismaBrandingStore } from "../branding/prisma-store";
import { FeatureFlagService } from "../features/feature-flag-service";
import { createPrismaFeatureFlagStore } from "../features/prisma-store";
import { IntegrationService } from "../integrations/integration-service";
import { createPrismaIntegrationStore } from "../integrations/prisma-store";
import { can, type PermissionSubject } from "../rbac/can";
import { DEFAULT_ROLES } from "../rbac/catalog";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { inAuditScope, newAuditRows } from "../test-utils/audit-baseline";
import { createFakeCache } from "../test-utils/fake-cache";
import type { TestTx } from "../test-utils/rollback";
import { createAdminWrites, type SettingActor } from "./admin-writes";

/**
 * Cheile de securitate se scriu doar cu `settings.security.write`, verificat în serviciul de scrieri (nicio cale nu îl
 * ocolește), iar jurnalul păstrează valoarea veche și pe cea nouă (Faza 18a, C-41). Postgres real, în tranzacție anulată.
 */
const db = getDb();
const APP_KEY = Buffer.alloc(32, 22).toString("base64");

function setup(tx: TestTx, twoFactorActive?: (userId: string) => Promise<boolean>) {
  const client = tx as unknown as PrismaClient;
  const cache = createFakeCache().cache;
  const settings = new SettingsService(createPrismaSettingsStore(client), cache);
  const writes = createAdminWrites({
    audit: new AuditService(createPrismaAuditStore(tx)),
    settings,
    flags: new FeatureFlagService(createPrismaFeatureFlagStore(client), cache),
    branding: new BrandingService(createPrismaBrandingStore(client), cache),
    integrations: new IntegrationService(createPrismaIntegrationStore(client), APP_KEY),
    ...(twoFactorActive && { twoFactorActive }),
  });
  return { settings, writes };
}

const actorOf = (roles: string[], permissions: readonly string[]): SettingActor => {
  const subject: PermissionSubject = {
    userId: `u-${roles.join()}`,
    email: `${roles.join()}@magazin.test`,
    roles,
    permissions: new Set(permissions),
  };
  return {
    id: subject.userId,
    label: subject.email,
    can: (permission) => can(subject, permission),
  };
};
const role = (key: string) =>
  actorOf([key], DEFAULT_ROLES.find((r) => r.key === key)?.permissions ?? []);
const custom = actorOf(["custom-sec"], ["admin.access", "settings.security.write"]);

const CASES: ReadonlyArray<readonly [string, unknown, unknown]> = [
  ["auth.trustedProxyHops", 0, 1],
  ["imageImport.allowedHosts", [], ["cdn.exemplu.test"]],
  ["monitoring.sentryDsn", "", "https://cheie@sentry.exemplu.test/1"],
  // numele conțin «password» / «verification»: jurnalul nu le poate masca pe amândouă valorile
  ["auth.passwordResetMaxAttempts", 5, 4],
  ["auth.verificationResendMaxPerIp", 20, 10],
  ["auth.requireEmailVerification", true, false],
];

describe("scrierea cheilor de securitate", () => {
  afterAll(async () => {
    await db.$disconnect();
  });

  it("«2FA obligatorie» se pornește doar de un cont care are deja 2FA activă; de oprit o poate opri oricine are permisiunea", async () => {
    await inAuditScope(db, async (tx) => {
      const key = "auth.requireAdminTwoFactor";
      const owner = role("owner");
      for (const active of [undefined, async () => false]) {
        const { writes, settings } = setup(tx, active);
        await settings.set(key, false);
        await expect(writes.updateSetting({ key, value: true }, owner)).rejects.toMatchObject({
          code: "TWO_FACTOR_NEEDED_FIRST",
        });
        expect(await settings.get(key)).toBe(false);
      }
      const asked: string[] = [];
      const { writes, settings } = setup(tx, async (userId) => {
        asked.push(userId);
        return true;
      });
      await writes.updateSetting({ key, value: true }, owner);
      expect(await settings.get(key)).toBe(true);
      expect(asked).toEqual([owner.id]);
      expect(await newAuditRows(tx, { action: "settings.update", entityId: key })).toMatchObject([
        { before: { value: false }, after: { value: true } },
      ]);
      await expect(
        writes.updateSetting({ key, value: true }, role("admin")),
      ).rejects.toBeInstanceOf(ForbiddenError);
      const without = setup(tx);
      await without.writes.updateSetting({ key, value: false }, owner);
      expect(await without.settings.get(key)).toBe(false);
    });
  });

  it("Admin (cu settings.write, fără permisiunea nouă) e refuzat cu cod stabil; nimic nu se scrie", async () => {
    await inAuditScope(db, async (tx) => {
      const { writes, settings } = setup(tx);
      for (const [key, before, after] of CASES) {
        await settings.set(key as never, before);
        for (const actor of [role("admin"), { id: "a", label: "fără drepturi declarate" }]) {
          const attempt = writes.updateSetting({ key, value: after }, actor);
          await expect(attempt, key).rejects.toBeInstanceOf(ForbiddenError);
          await expect(writes.updateSetting({ key, value: after }, actor)).rejects.toMatchObject({
            code: "AUTH_FORBIDDEN",
          });
        }
        expect(await settings.get(key as never), key).toEqual(before);
      }
      expect(await newAuditRows(tx, { action: "settings.update" })).toHaveLength(0);
    });
  });

  it.each([
    ["Owner", role("owner")],
    ["un rol personalizat cu permisiunea", custom],
  ])("%s reușește, cu rând de audit ce păstrează valorile", async (_name, actor) => {
    await inAuditScope(db, async (tx) => {
      const { writes, settings } = setup(tx);
      for (const [key, before, after] of CASES) {
        await settings.set(key as never, before);
        await writes.updateSetting({ key, value: after }, actor);
        expect(await settings.get(key as never), key).toEqual(after);
      }
      const rows = await newAuditRows(tx, { action: "settings.update" });
      expect(rows).toHaveLength(CASES.length);
      for (const [key, before, after] of CASES) {
        const row = rows.find((entry) => entry.entityId === key);
        expect(row, key).toMatchObject({
          actorId: actor.id,
          outcome: "success",
          before: { value: before },
          after: { value: after },
        });
      }
    });
  });

  it("o valoare care ar opri o apărare e respinsă chiar cu permisiunea (0 sau negativ la o limită)", async () => {
    await inAuditScope(db, async (tx) => {
      const { writes } = setup(tx);
      for (const [key, value] of [
        ["auth.loginMaxAttempts", 0],
        ["auth.loginRatePerMinutePerIp", 0],
        ["auth.registerMaxAttempts", -1],
        ["auth.minPasswordLength", 8],
        ["auth.lockoutMinutes", 0],
        ["auth.trustedProxyHops", -1],
        ["import.stepMaxAttempts", 0],
        // plafonul de scriere: peste el, apărarea e practic oprită
        ["auth.loginRatePerMinutePerIp", 6001],
        ["auth.loginIpMaxAttempts", 1001],
      ] as const) {
        await expect(
          writes.updateSetting({ key, value }, role("owner")),
          key,
        ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      }
      expect(await newAuditRows(tx, { action: "settings.update" })).toHaveLength(0);
    });
  });

  it("o setare obișnuită rămâne cum era: fără permisiunea nouă și cu cheia în jurnal", async () => {
    await inAuditScope(db, async (tx) => {
      const { writes, settings } = setup(tx);
      await settings.set("general.storeName", "Vechi");
      await writes.updateSetting(
        { key: "general.storeName", value: "Nou" },
        { id: "a", label: "a@magazin.test" },
      );
      const [row] = await newAuditRows(tx, { action: "settings.update" });
      expect(row).toMatchObject({
        before: { "general.storeName": "Vechi" },
        after: { "general.storeName": "Nou" },
      });
    });
  });
});
