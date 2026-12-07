import { getDb, type PrismaClient } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { PERMISSION_KEYS } from "../rbac/catalog";
import { PermissionService } from "../rbac/permission-service";
import { runBaseSeed } from "../seed/base-seed";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { createRawRole, createStaff, roleIdOf } from "../test-utils/staff-fixtures";
import { ownerOnlyPermissions } from "./rules";
import { RoleService } from "./role-service";

/** Rolurile: cele de sistem sunt doar de citit, cele personalizate au regulile anti-escaladare. */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

interface World {
  tx: TestTx;
  roles: RoleService;
  audit: MemoryAudit;
}

async function inWorld(fn: (world: World) => Promise<void>): Promise<void> {
  await inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const audit = new MemoryAudit();
    const roles = new RoleService({
      db: tx as unknown as PrismaClient,
      audit: () => new AuditService(audit),
    });
    await fn({ tx, roles, audit });
  });
}

const permissionsOf = async (tx: TestTx, roleId: string): Promise<string[]> =>
  (
    await tx.rolePermission.findMany({
      where: { roleId },
      select: { permission: { select: { key: true } } },
    })
  )
    .map((link) => link.permission.key)
    .sort();

const draft = (name: string, permissions: readonly string[]) => ({
  name,
  description: "Rol de probă",
  permissions: [...permissions],
});

describe("lista rolurilor", () => {
  it("rolurile de sistem sunt doar de citit; Owner are toate permisiunile", async () => {
    await inWorld(async ({ tx, roles }) => {
      const admin = await createStaff(tx, "admin");
      const list = await roles.listRoles(admin);
      const of = (key: string) => list.find((role) => role.key === key);
      expect(of("owner")).toMatchObject({
        isSystem: true,
        editable: false,
        deletable: false,
        grantable: false,
      });
      expect(of("owner")?.permissions).toHaveLength(PERMISSION_KEYS.length);
      expect(of("manager")).toMatchObject({
        isSystem: true,
        editable: false,
        deletable: false,
        grantable: true,
        userCount: expect.any(Number),
      });
    });
  });

  it("un Manager nu vede și nu scrie nimic", async () => {
    await inWorld(async ({ tx, roles }) => {
      const manager = await createStaff(tx, "manager");
      const custom = await createRawRole(tx, ["admin.access"]);
      await expect(roles.listRoles(manager)).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
      await expect(roles.createRole(manager, draft("Nou", []))).rejects.toMatchObject({
        code: "AUTH_FORBIDDEN",
      });
      await expect(
        roles.updateRole(manager, custom.id, draft("Alt", ["orders.read"])),
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
      await expect(roles.deleteRole(manager, custom.id)).rejects.toMatchObject({
        code: "AUTH_FORBIDDEN",
      });
    });
  });
});

describe("rolurile de sistem", () => {
  it("nu se editează și nu se șterg, nici de către Owner", async () => {
    await inWorld(async ({ tx, roles }) => {
      const owner = await createStaff(tx, "owner");
      const id = await roleIdOf(tx, "support");
      const before = await permissionsOf(tx, id);
      await expect(
        roles.updateRole(owner, id, draft("Suport", ["orders.read"])),
      ).rejects.toMatchObject({ code: "ROLE_SYSTEM" });
      await expect(roles.deleteRole(owner, id)).rejects.toMatchObject({ code: "ROLE_SYSTEM" });
      expect(await permissionsOf(tx, id)).toEqual(before);
    });
  });
});

describe("roluri personalizate", () => {
  it("se creează cu «admin.access» inclus și cu o cheie care nu spune nimic despre nume", async () => {
    await inWorld(async ({ tx, roles, audit }) => {
      const admin = await createStaff(tx, "admin");
      const { id } = await roles.createRole(
        admin,
        draft("Depozit Popescu", ["orders.read", "inventory.read"]),
      );
      const row = await tx.role.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ name: "Depozit Popescu", isSystem: false });
      expect(row.key).toMatch(/^custom-[0-9a-f]{12}$/);
      expect(await permissionsOf(tx, id)).toEqual([
        "admin.access",
        "inventory.read",
        "orders.read",
      ]);
      const written = audit.for(id, "role.create");
      expect(written[0]).toMatchObject({ actorId: admin.userId, entity: "role" });
      expect(written[0]?.after).toEqual({
        key: row.key,
        permissions: ["admin.access", "inventory.read", "orders.read"],
      });
      expect(JSON.stringify(written)).not.toContain("Popescu");
    });
  });

  it("nu poate avea users.manage și nicio permisiune doar-Owner, nici pentru Owner", async () => {
    await inWorld(async ({ tx, roles }) => {
      const owner = await createStaff(tx, "owner");
      const before = await tx.role.count();
      for (const forbidden of ["users.manage", ...ownerOnlyPermissions()]) {
        await expect(
          roles.createRole(owner, draft(`Cu ${forbidden}`, ["orders.read", forbidden])),
        ).rejects.toMatchObject({ code: "ROLE_PERMISSION_NOT_ALLOWED" });
      }
      const { id } = await roles.createRole(owner, draft("Curat", ["orders.read"]));
      await expect(
        roles.updateRole(owner, id, draft("Curat", ["users.manage"])),
      ).rejects.toMatchObject({ code: "ROLE_PERMISSION_NOT_ALLOWED" });
      expect(await tx.role.count()).toBe(before + 1);
      expect(await permissionsOf(tx, id)).toEqual(["admin.access", "orders.read"]);
    });
  });

  it("un Admin nu pune într-un rol o permisiune pe care nu o are (nici la editare)", async () => {
    await inWorld(async ({ tx, roles }) => {
      await tx.rolePermission.deleteMany({
        where: { role: { key: "admin" }, permission: { key: "reports.financial" } },
      });
      const admin = await createStaff(tx, "admin");
      await expect(
        roles.createRole(admin, draft("Cifre", ["reports.financial"])),
      ).rejects.toMatchObject({ code: "ROLE_PERMISSION_NOT_HELD" });
      const { id } = await roles.createRole(admin, draft("Simplu", ["orders.read"]));
      await expect(
        roles.updateRole(admin, id, draft("Simplu", ["orders.read", "reports.financial"])),
      ).rejects.toMatchObject({ code: "ROLE_PERMISSION_NOT_HELD" });
      expect(await permissionsOf(tx, id)).toEqual(["admin.access", "orders.read"]);
    });
  });

  it("un rol care are deja o permisiune pe care actorul nu o are nu se editează și nu se șterge de el", async () => {
    await inWorld(async ({ tx, roles }) => {
      const admin = await createStaff(tx, "admin");
      const hostile = await createRawRole(tx, ["admin.access", "system.update"]);
      await expect(
        roles.updateRole(admin, hostile.id, draft("Golit", ["orders.read"])),
      ).rejects.toMatchObject({ code: "ROLE_PERMISSION_NOT_HELD" });
      await expect(roles.deleteRole(admin, hostile.id)).rejects.toMatchObject({
        code: "ROLE_PERMISSION_NOT_HELD",
      });
    });
  });

  it("nimeni nu își modifică un rol pe care îl are", async () => {
    await inWorld(async ({ tx, roles }) => {
      const custom = await createRawRole(tx, ["admin.access", "orders.read"]);
      const admin = await createStaff(tx, "admin", custom.key);
      await expect(
        roles.updateRole(admin, custom.id, draft("Al meu", ["orders.write"])),
      ).rejects.toMatchObject({ code: "ROLE_HELD_BY_ACTOR" });
      expect(await permissionsOf(tx, custom.id)).toEqual(["admin.access", "orders.read"]);
    });
  });

  it("editarea schimbă permisiunile celor care au rolul, imediat, și intră în audit", async () => {
    await inWorld(async ({ tx, roles, audit }) => {
      const owner = await createStaff(tx, "owner");
      const { id } = await roles.createRole(owner, draft("Ajutor", ["orders.read"]));
      const key = (await tx.role.findUniqueOrThrow({ where: { id } })).key;
      const member = await createStaff(tx, key);

      await roles.updateRole(owner, id, draft("Ajutor 2", ["products.read"]));

      const subject = await new PermissionService(tx).loadSubject(member.userId);
      expect([...(subject?.permissions ?? [])].sort()).toEqual(["admin.access", "products.read"]);
      expect((await tx.role.findUniqueOrThrow({ where: { id } })).name).toBe("Ajutor 2");
      expect(audit.for(id, "role.update")[0]).toMatchObject({
        before: { permissions: ["admin.access", "orders.read"] },
        after: { permissions: ["admin.access", "products.read"] },
      });
    });
  });

  it("un rol atribuit nu se șterge; unul neatribuit da, cu audit", async () => {
    await inWorld(async ({ tx, roles, audit }) => {
      const owner = await createStaff(tx, "owner");
      const used = await createRawRole(tx, ["admin.access"]);
      await createStaff(tx, used.key);
      await expect(roles.deleteRole(owner, used.id)).rejects.toMatchObject({
        code: "ROLE_IN_USE",
      });
      expect(await tx.role.count({ where: { id: used.id } })).toBe(1);

      const { id } = await roles.createRole(owner, draft("De unică folosință", ["orders.read"]));
      await roles.deleteRole(owner, id);
      expect(await tx.role.count({ where: { id } })).toBe(0);
      expect(audit.for(id, "role.delete")).toHaveLength(1);
    });
  });

  it("numele e unic fără majuscule, inclusiv față de rolurile de sistem; permisiuni necunoscute sau nume gol se refuză", async () => {
    await inWorld(async ({ tx, roles }) => {
      const owner = await createStaff(tx, "owner");
      await roles.createRole(owner, draft("Casierie", []));
      await expect(roles.createRole(owner, draft("  casierie ", []))).rejects.toMatchObject({
        code: "ROLE_NAME_TAKEN",
      });
      await expect(roles.createRole(owner, draft("OWNER", []))).rejects.toMatchObject({
        code: "ROLE_NAME_TAKEN",
      });
      await expect(roles.createRole(owner, draft("   ", []))).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
      });
      await expect(
        roles.createRole(owner, draft("Ciudat", ["ceva.inventat"])),
      ).rejects.toMatchObject({ code: "ROLE_PERMISSION_NOT_ALLOWED" });
    });
  });
});
