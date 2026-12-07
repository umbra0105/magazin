import { getDb, type PrismaClient } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { PermissionService } from "../rbac/permission-service";
import { runBaseSeed } from "../seed/base-seed";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  MemorySessionCache,
  createRawRole,
  createStaff,
  openSession,
  roleIdOf,
  roleKeysOf,
} from "../test-utils/staff-fixtures";
import { StaffService, type StaffDeps } from "./staff-service";

/**
 * Conturile cu acces la administrare: matricea de escaladare (fiecare actor de sistem pe fiecare țintă), cazurile numite și
 * retragerea accesului. Totul în tranzacții anulate.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const SYSTEM = ["owner", "admin", "manager", "editor", "support", "warehouse", "accountant"];
/** Rol personalizat inofensiv și unul scris direct în bază cu o permisiune doar-Owner (stare ostilă). */
const SAFE = "custom-sigur";
const HOSTILE = "custom-ostil";

interface World {
  tx: TestTx;
  staff: StaffService;
  cache: MemorySessionCache;
  audit: MemoryAudit;
  build: (overrides?: Partial<StaffDeps>) => StaffService;
}

async function inWorld(fn: (world: World) => Promise<void>): Promise<void> {
  await inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const cache = new MemorySessionCache();
    const audit = new MemoryAudit();
    const build = (overrides: Partial<StaffDeps> = {}) =>
      new StaffService({
        db: tx as unknown as PrismaClient,
        sessions: cache,
        audit: () => new AuditService(audit),
        ...overrides,
      });
    await createRawRole(tx, ["admin.access", "orders.read"], SAFE);
    await createRawRole(tx, ["admin.access", "system.update"], HOSTILE);
    await fn({ tx, staff: build(), cache, audit, build });
  });
}

const codeOf = async (attempt: Promise<unknown>): Promise<string> => {
  try {
    await attempt;
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
};

/** Oracolul matricei, scris separat de reguli: `op` = rolul cerut sau «retragere». */
function expected(actor: string, target: string, op: string): string {
  if (actor !== "owner" && actor !== "admin") return "AUTH_FORBIDDEN";
  if (actor === "owner") return "ok";
  if (target === "owner" || op === "owner") return "STAFF_OWNER_PROTECTED";
  if (op === "retragere") return target === HOSTILE ? "STAFF_ROLE_NOT_GRANTABLE" : "ok";
  if (op === target) return "ok";
  return target === HOSTILE || op === HOSTILE ? "STAFF_ROLE_NOT_GRANTABLE" : "ok";
}

describe("matricea de escaladare: actor de sistem × țintă de sistem sau personalizată", () => {
  it.each(SYSTEM)(
    "actor %s: fiecare schimbare de rol și retragerea sunt permise sau refuzate conform regulilor",
    async (actorRole) => {
      await inWorld(async ({ tx, staff }) => {
        const actor = await createStaff(tx, actorRole);
        const wrong: string[] = [];
        for (const targetRole of [...SYSTEM, SAFE, HOSTILE]) {
          const target = await createStaff(tx, targetRole);
          for (const op of [...SYSTEM, SAFE, HOSTILE, "retragere"]) {
            await tx.$executeRawUnsafe("SAVEPOINT caz");
            const attempt =
              op === "retragere"
                ? staff.revokeAccess(actor, target.userId)
                : staff.setRoles(actor, target.userId, [await roleIdOf(tx, op)]);
            const got = await codeOf(attempt);
            const want = expected(actorRole, targetRole, op);
            const roles = await roleKeysOf(tx, target.userId);
            const after = want === "ok" ? (op === "retragere" ? [] : [op]) : [targetRole];
            if (got !== want || roles.join() !== after.join()) {
              wrong.push(`${targetRole} → ${op}: ${got} (aștept ${want}), roluri ${roles.join()}`);
            }
            await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT caz");
          }
        }
        expect(wrong).toEqual([]);
      });
    },
    60_000,
  );
});

describe("cazurile de escaladare numite", () => {
  it("un Admin încearcă să-și dea rolul Owner", async () => {
    await inWorld(async ({ tx, staff }) => {
      const admin = await createStaff(tx, "admin");
      const roles = [await roleIdOf(tx, "admin"), await roleIdOf(tx, "owner")];
      await expect(staff.setRoles(admin, admin.userId, roles)).rejects.toMatchObject({
        code: "STAFF_SELF_CHANGE",
      });
      expect(await roleKeysOf(tx, admin.userId)).toEqual(["admin"]);
    });
  });

  it("nimeni nu își atribuie un rol și nu își retrage singur accesul, nici Owner-ul", async () => {
    await inWorld(async ({ tx, staff }) => {
      const owner = await createStaff(tx, "owner");
      const roles = [await roleIdOf(tx, "owner"), await roleIdOf(tx, "manager")];
      await expect(staff.setRoles(owner, owner.userId, roles)).rejects.toMatchObject({
        code: "STAFF_SELF_CHANGE",
      });
      await expect(staff.revokeAccess(owner, owner.userId)).rejects.toMatchObject({
        code: "STAFF_SELF_CHANGE",
      });
      expect(await roleKeysOf(tx, owner.userId)).toEqual(["owner"]);
    });
  });

  it("Adminul nu dă rolul Owner nici dacă rândurile de permisiuni ale rolului lipsesc din bază", async () => {
    await inWorld(async ({ tx, staff }) => {
      await tx.rolePermission.deleteMany({ where: { role: { key: "owner" } } });
      const admin = await createStaff(tx, "admin");
      const target = await createStaff(tx, "manager");
      await expect(
        staff.setRoles(admin, target.userId, [await roleIdOf(tx, "owner")]),
      ).rejects.toMatchObject({ code: "STAFF_OWNER_PROTECTED" });
      expect(await roleKeysOf(tx, target.userId)).toEqual(["manager"]);
    });
  });

  it("un Admin căruia i s-a scos o permisiune nu mai poate acorda un rol care o conține", async () => {
    await inWorld(async ({ tx, staff }) => {
      await tx.rolePermission.deleteMany({
        where: { role: { key: "admin" }, permission: { key: "reports.financial" } },
      });
      const admin = await createStaff(tx, "admin");
      const target = await createStaff(tx, "warehouse");
      await expect(
        staff.setRoles(admin, target.userId, [await roleIdOf(tx, "accountant")]),
      ).rejects.toMatchObject({ code: "STAFF_ROLE_NOT_GRANTABLE" });
      expect(await roleKeysOf(tx, target.userId)).toEqual(["warehouse"]);
    });
  });

  it("o cerere pornită înainte de retragere nu mai poate schimba nimic (drepturile se recitesc din bază)", async () => {
    await inWorld(async ({ tx, staff }) => {
      const admin = await createStaff(tx, "admin");
      const target = await createStaff(tx, "support");
      await tx.userRole.deleteMany({ where: { userId: admin.userId } });
      // `admin` e subiectul vechi, încă «cu drepturi»
      await expect(
        staff.setRoles(admin, target.userId, [await roleIdOf(tx, "manager")]),
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
      expect(await roleKeysOf(tx, target.userId)).toEqual(["support"]);
    });
  });

  it("un Manager care apelează direct serviciul e refuzat la orice operație, inclusiv la listă", async () => {
    await inWorld(async ({ tx, staff }) => {
      const manager = await createStaff(tx, "manager");
      const target = await createStaff(tx, "support");
      await expect(staff.listStaff(manager)).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
      await expect(
        staff.setRoles(manager, target.userId, [await roleIdOf(tx, "editor")]),
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
      await expect(staff.revokeAccess(manager, target.userId)).rejects.toMatchObject({
        code: "AUTH_FORBIDDEN",
      });
      await expect(staff.listStaff(null)).rejects.toMatchObject({ code: "AUTH_UNAUTHENTICATED" });
    });
  });

  it("ultimul Owner rămâne chiar dacă un actor pare Owner fără să fie în bază (ultima barieră)", async () => {
    await inWorld(async ({ tx, build }) => {
      await tx.userRole.deleteMany({ where: { role: { key: "owner" } } });
      const only = await createStaff(tx, "owner");
      const impostor = { ...only, userId: "alt-cineva" };
      const staff = build({ loadActor: async () => impostor });
      await expect(staff.revokeAccess(impostor, only.userId)).rejects.toMatchObject({
        code: "STAFF_LAST_OWNER",
      });
      await expect(
        staff.setRoles(impostor, only.userId, [await roleIdOf(tx, "admin")]),
      ).rejects.toMatchObject({ code: "STAFF_LAST_OWNER" });
      expect(await roleKeysOf(tx, only.userId)).toEqual(["owner"]);
    });
  });

  it("un cont de client (fără roluri) nu devine administrator prin schimbarea rolurilor", async () => {
    await inWorld(async ({ tx, staff }) => {
      const owner = await createStaff(tx, "owner");
      const client = await createStaff(tx);
      await expect(
        staff.setRoles(owner, client.userId, [await roleIdOf(tx, "manager")]),
      ).rejects.toMatchObject({ code: "STAFF_NOT_FOUND" });
      await expect(staff.revokeAccess(owner, client.userId)).rejects.toMatchObject({
        code: "STAFF_NOT_FOUND",
      });
      expect(await roleKeysOf(tx, client.userId)).toEqual([]);
    });
  });

  it("fără niciun rol nu se salvează (pentru asta există retragerea); un rol inexistent e refuzat", async () => {
    await inWorld(async ({ tx, staff }) => {
      const owner = await createStaff(tx, "owner");
      const target = await createStaff(tx, "support");
      await expect(staff.setRoles(owner, target.userId, [])).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
      });
      await expect(staff.setRoles(owner, target.userId, ["nu-exista"])).rejects.toMatchObject({
        code: "ROLE_NOT_FOUND",
      });
      expect(await roleKeysOf(tx, target.userId)).toEqual(["support"]);
    });
  });
});

describe("lista și schimbarea rolurilor", () => {
  it("arată doar conturile cu roluri, cu ce se poate face asupra fiecăruia", async () => {
    await inWorld(async ({ tx, staff }) => {
      const admin = await createStaff(tx, "admin");
      const owner = await createStaff(tx, "owner");
      const support = await createStaff(tx, "support");
      const client = await createStaff(tx);
      const rows = await staff.listStaff(admin);
      const of = (id: string) => rows.find((row) => row.userId === id);

      expect(of(client.userId)).toBeUndefined();
      expect(of(admin.userId)).toMatchObject({
        isSelf: true,
        canChangeRoles: false,
        canRevoke: false,
      });
      expect(of(owner.userId)).toMatchObject({ canChangeRoles: false, canRevoke: false });
      expect(of(support.userId)).toMatchObject({
        isSelf: false,
        canChangeRoles: true,
        canRevoke: true,
        email: support.email,
        roles: [expect.objectContaining({ key: "support", name: "Suport clienți" })],
      });
    });
  });

  it("schimbarea scrie în audit rolurile adăugate și scoase, fără nume sau email", async () => {
    await inWorld(async ({ tx, staff, audit }) => {
      const owner = await createStaff(tx, "owner");
      const target = await createStaff(tx, "support");
      await staff.setRoles(owner, target.userId, [
        await roleIdOf(tx, "editor"),
        await roleIdOf(tx, "warehouse"),
      ]);
      expect(await roleKeysOf(tx, target.userId)).toEqual(["editor", "warehouse"]);

      const rows = audit.for(target.userId);
      expect(rows.map((row) => row.action).sort()).toEqual([
        "user.role.assign",
        "user.role.remove",
      ]);
      expect(audit.for(target.userId, "user.role.assign")[0]).toMatchObject({
        actorId: owner.userId,
        entity: "user",
        after: { roles: ["editor", "warehouse"] },
      });
      expect(audit.for(target.userId, "user.role.remove")[0]?.after).toEqual({
        roles: ["support"],
      });
      const written = JSON.stringify(rows);
      expect(written).not.toContain(target.email);
      expect(written).not.toContain(`Nume ${target.userId}`);
    });
  });

  it("dacă jurnalul de audit nu primește rândul, rolurile rămân cum erau", async () => {
    await inWorld(async ({ tx, staff, audit }) => {
      const owner = await createStaff(tx, "owner");
      const target = await createStaff(tx, "support");
      audit.failNext = true;
      await expect(
        staff.setRoles(owner, target.userId, [await roleIdOf(tx, "editor")]),
      ).rejects.toBeDefined();
      expect(await roleKeysOf(tx, target.userId)).toEqual(["support"]);
    });
  });
});

describe("retragerea accesului", () => {
  it("scoate toate rolurile și toate sesiunile (bază și cache); următoarea cerere de admin e refuzată", async () => {
    await inWorld(async ({ tx, staff, cache, audit }) => {
      const owner = await createStaff(tx, "owner");
      const target = await createStaff(tx, "manager", "support");
      const other = await createStaff(tx, "editor");
      const first = await openSession(tx, cache, target.userId);
      const second = await openSession(tx, cache, target.userId);
      const untouched = await openSession(tx, cache, other.userId);

      await staff.revokeAccess(owner, target.userId);

      expect(await roleKeysOf(tx, target.userId)).toEqual([]);
      expect(await tx.session.count({ where: { userId: target.userId } })).toBe(0);
      expect(cache.entries.has(first)).toBe(false);
      expect(cache.entries.has(second)).toBe(false);
      expect(cache.entries.has(`active-sessions-${target.userId}`)).toBe(false);
      expect(cache.entries.has(untouched)).toBe(true);
      expect(await tx.session.count({ where: { userId: other.userId } })).toBe(1);

      const subject = await new PermissionService(tx).loadSubject(target.userId);
      expect(subject).toMatchObject({ roles: [] });
      await expect(staff.listStaff(subject)).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
      // contul rămâne
      expect(await tx.user.count({ where: { id: target.userId } })).toBe(1);

      const rows = audit.for(target.userId, "user.access.revoke");
      expect(rows[0]).toMatchObject({
        actorId: owner.userId,
        after: { roles: ["manager", "support"], sessions: 2 },
      });
      const written = JSON.stringify(rows);
      for (const secret of [target.email, `Nume ${target.userId}`, first, second]) {
        expect(written).not.toContain(secret);
      }
    });
  });

  it("o sesiune care există doar în cache (lista activă) se șterge și ea", async () => {
    await inWorld(async ({ tx, staff, cache }) => {
      const owner = await createStaff(tx, "owner");
      const target = await createStaff(tx, "support");
      const token = await openSession(tx, cache, target.userId);
      await tx.session.deleteMany({ where: { userId: target.userId } });
      await staff.revokeAccess(owner, target.userId);
      expect(cache.entries.has(token)).toBe(false);
    });
  });

  it("dacă sesiunile din cache nu se pot șterge, nu se schimbă nimic", async () => {
    await inWorld(async ({ tx, staff, cache }) => {
      const owner = await createStaff(tx, "owner");
      const target = await createStaff(tx, "support");
      await openSession(tx, cache, target.userId);
      cache.failDeletes = true;
      await expect(staff.revokeAccess(owner, target.userId)).rejects.toMatchObject({
        code: "STAFF_SESSIONS_UNAVAILABLE",
      });
      expect(await roleKeysOf(tx, target.userId)).toEqual(["support"]);
      expect(await tx.session.count({ where: { userId: target.userId } })).toBe(1);
    });
  });
});
