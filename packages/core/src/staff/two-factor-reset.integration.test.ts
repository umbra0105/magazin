import { getDb, type PrismaClient } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { resetTwoFactorFromCli } from "../auth/two-factor-reset";
import { setAccountPassword } from "../auth/set-password";
import { runBaseSeed } from "../seed/base-seed";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inAuditScope, newAuditRows } from "../test-utils/audit-baseline";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  MemorySessionCache,
  createStaff,
  giveTwoFactor,
  openSession,
} from "../test-utils/staff-fixtures";
import { StaffService } from "./staff-service";

/**
 * Resetarea 2FA a ALTUI cont (Faza 20c): un Owner pe oricine altcineva; cine are `users.manage` doar pe conturi care nu sunt
 * Owner. Plus resetarea la retragerea accesului și comanda de pe server. Totul în tranzacții anulate.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

async function inWorld(
  fn: (world: {
    tx: TestTx;
    staff: StaffService;
    cache: MemorySessionCache;
    audit: MemoryAudit;
  }) => Promise<void>,
): Promise<void> {
  await inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const cache = new MemorySessionCache();
    const audit = new MemoryAudit();
    const staff = new StaffService({
      db: tx as unknown as PrismaClient,
      sessions: cache,
      audit: () => new AuditService(audit),
    });
    await fn({ tx, staff, cache, audit });
  });
}

const stateOf = async (tx: TestTx, userId: string) => ({
  rows: await tx.twoFactor.count({ where: { userId } }),
  enabled: (await tx.user.findUniqueOrThrow({ where: { id: userId } })).twoFactorEnabled,
  sessions: await tx.session.count({ where: { userId } }),
});
const ACTIVE = { rows: 1, enabled: true, sessions: 1 };
const RESET = { rows: 0, enabled: false, sessions: 0 };

describe("resetarea 2FA a altui cont", () => {
  it.each([
    ["owner", "owner", null],
    ["owner", "admin", null],
    ["owner", "support", null],
    ["admin", "admin", null],
    ["admin", "support", null],
    ["admin", "owner", "STAFF_OWNER_PROTECTED"],
    ["manager", "support", "AUTH_FORBIDDEN"],
    ["support", "owner", "AUTH_FORBIDDEN"],
  ] as const)("%s resetează %s: %s", async (actorRole, targetRole, refusal) => {
    await inWorld(async ({ tx, staff, cache, audit }) => {
      const actor = await createStaff(tx, actorRole);
      const target = await createStaff(tx, targetRole);
      await giveTwoFactor(tx, target.userId);
      const token = await openSession(tx, cache, target.userId);

      const attempt = staff.resetTwoFactor(actor, target.userId);
      if (refusal) {
        await expect(attempt).rejects.toMatchObject({ code: refusal });
        expect(await stateOf(tx, target.userId)).toEqual(ACTIVE);
        expect(cache.entries.has(token)).toBe(true);
        expect(audit.rows).toEqual([]);
        return;
      }
      await attempt;
      expect(await stateOf(tx, target.userId)).toEqual(RESET);
      expect(cache.entries.has(token)).toBe(false);
      expect(cache.entries.has(`active-sessions-${target.userId}`)).toBe(false);
      expect(audit.rows).toEqual([
        expect.objectContaining({
          actorId: actor.userId,
          action: "auth.two_factor.reset",
          entity: "user",
          entityId: target.userId,
          after: { sessions: 1 },
        }),
      ]);
    });
  });

  it("propriul cont nu se resetează (se dezactivează din «Contul meu», cu cod)", async () => {
    await inWorld(async ({ tx, staff }) => {
      const owner = await createStaff(tx, "owner");
      await giveTwoFactor(tx, owner.userId);
      await expect(staff.resetTwoFactor(owner, owner.userId)).rejects.toMatchObject({
        code: "STAFF_TWO_FACTOR_SELF",
      });
      expect((await stateOf(tx, owner.userId)).enabled).toBe(true);
    });
  });

  it("un cont fără 2FA sau fără acces nu se resetează", async () => {
    await inWorld(async ({ tx, staff, audit }) => {
      const owner = await createStaff(tx, "owner");
      const plain = await createStaff(tx, "support");
      const customer = await createStaff(tx);
      await expect(staff.resetTwoFactor(owner, plain.userId)).rejects.toMatchObject({
        code: "STAFF_TWO_FACTOR_NOT_ACTIVE",
      });
      await expect(staff.resetTwoFactor(owner, customer.userId)).rejects.toMatchObject({
        code: "STAFF_NOT_FOUND",
      });
      expect(audit.rows).toEqual([]);
    });
  });

  it("fără închiderea sesiunilor din cache nu se schimbă nimic", async () => {
    await inWorld(async ({ tx, staff, cache }) => {
      const owner = await createStaff(tx, "owner");
      const target = await createStaff(tx, "support");
      await giveTwoFactor(tx, target.userId);
      await openSession(tx, cache, target.userId);
      cache.failDeletes = true;
      await expect(staff.resetTwoFactor(owner, target.userId)).rejects.toMatchObject({
        code: "STAFF_SESSIONS_UNAVAILABLE",
      });
      expect(await stateOf(tx, target.userId)).toEqual(ACTIVE);
    });
  });

  it("lista de conturi spune cine are 2FA și pe cine poate reseta actorul", async () => {
    await inWorld(async ({ tx, staff }) => {
      const admin = await createStaff(tx, "admin");
      const owner = await createStaff(tx, "owner");
      const support = await createStaff(tx, "support");
      await giveTwoFactor(tx, owner.userId);
      await giveTwoFactor(tx, admin.userId);
      const byId = new Map((await staff.listStaff(admin)).map((m) => [m.userId, m]));
      expect(byId.get(owner.userId)).toMatchObject({
        twoFactor: true,
        canResetTwoFactor: false,
      });
      expect(byId.get(admin.userId)).toMatchObject({ twoFactor: true, canResetTwoFactor: false });
      expect(byId.get(support.userId)).toMatchObject({
        twoFactor: false,
        canResetTwoFactor: false,
      });
      const forOwner = new Map((await staff.listStaff(owner)).map((m) => [m.userId, m]));
      expect(forOwner.get(admin.userId)).toMatchObject({ canResetTwoFactor: true });
    });
  });

  it("retragerea accesului scoate și 2FA (un client nu are unde s-o administreze)", async () => {
    await inWorld(async ({ tx, staff, cache, audit }) => {
      const owner = await createStaff(tx, "owner");
      const target = await createStaff(tx, "support");
      await giveTwoFactor(tx, target.userId);
      await openSession(tx, cache, target.userId);
      await staff.revokeAccess(owner, target.userId);
      expect(await stateOf(tx, target.userId)).toEqual(RESET);
      expect(audit.for(target.userId).map((row) => row.action)).toContain("auth.two_factor.reset");
    });
  });
});

describe("comanda de pe server (ultimul proprietar blocat)", () => {
  it("scoate 2FA, închide sesiunile și lasă rând în jurnal", async () => {
    await inAuditScope(db, async (tx) => {
      await runBaseSeed(tx);
      const cache = new MemorySessionCache();
      const owner = await createStaff(tx, "owner");
      await giveTwoFactor(tx, owner.userId);
      const token = await openSession(tx, cache, owner.userId);

      const result = await resetTwoFactorFromCli(tx, ` ${owner.email.toUpperCase()} `);
      expect(result).toMatchObject({ userId: owner.userId, hadTwoFactor: true });
      expect(result.sessionTokens).toEqual([token]);
      expect(await stateOf(tx, owner.userId)).toEqual(RESET);
      expect(await newAuditRows(tx, { entityId: owner.userId })).toMatchObject([
        {
          actorId: "cli",
          actorLabel: "cli:admin:reset-2fa",
          action: "auth.two_factor.reset",
          after: { reason: "comandă de pe server", sessions: 1 },
        },
      ]);
    });
  });

  it("pe un cont fără 2FA nu schimbă și nu scrie nimic; email necunoscut = eroare", async () => {
    await inAuditScope(db, async (tx) => {
      await runBaseSeed(tx);
      const cache = new MemorySessionCache();
      const owner = await createStaff(tx, "owner");
      await openSession(tx, cache, owner.userId);
      expect(await resetTwoFactorFromCli(tx, owner.email)).toMatchObject({
        hadTwoFactor: false,
        sessionTokens: [],
      });
      expect(await tx.session.count({ where: { userId: owner.userId } })).toBe(1);
      expect(await newAuditRows(tx, { entityId: owner.userId })).toEqual([]);
      await expect(resetTwoFactorFromCli(tx, "nimeni@exemplu.test")).rejects.toMatchObject({
        code: "ADMIN_USER_NOT_FOUND",
      });
    });
  });
});

describe("parola schimbată din linia de comandă", () => {
  it("anulează dispozitivele de încredere", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const owner = await createStaff(tx, "owner");
      await tx.account.create({
        data: {
          id: `acc_${owner.userId}`,
          accountId: owner.userId,
          providerId: "credential",
          userId: owner.userId,
          password: "vechi",
        },
      });
      await giveTwoFactor(tx, owner.userId);
      const old = new Date(Date.now() - 86_400_000);
      await tx.twoFactor.update({
        where: { userId: owner.userId },
        data: { trustValidFrom: old },
      });
      await setAccountPassword(tx, {
        email: owner.email,
        password: `parola-${owner.userId}-suficient-de-lunga`,
      });
      const row = await tx.twoFactor.findUniqueOrThrow({ where: { userId: owner.userId } });
      expect(row.trustValidFrom.getTime()).toBeGreaterThan(old.getTime() + 3_600_000);
      expect(
        (await tx.user.findUniqueOrThrow({ where: { id: owner.userId } })).twoFactorEnabled,
      ).toBe(true);
    });
  });
});
