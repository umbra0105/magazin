import { createDbClient, getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { createWithPermission, type DeniedAttempt, type PermissionSubject } from "../rbac/can";
import { PERMISSIONS, PERMISSION_KEYS, type PermissionKey } from "../rbac/catalog";
import { SENSITIVE_WRITE_PERMISSIONS } from "../rbac/sensitive";
import { MemoryAudit } from "../test-utils/memory-audit";
import { MemorySessionCache, createRawRole, createStaff } from "../test-utils/staff-fixtures";
import { createRightsHold } from "./rights-hold";
import { StaffService } from "./staff-service";

/**
 * Drepturile recitite din bază, în tranzacție, la scrierile sensibile (Faza 22, A2). Date COMISE și conexiuni separate:
 * retragerea și acțiunea trebuie să se vadă una pe alta exact ca în producție. Jurnalul e în memorie; conturile se șterg.
 */
const db = getDb();
const guardDb = createDbClient({ max: 6 });
const created: string[] = [];
const addedRoles: string[] = [];
const createdRoleIds: string[] = [];
const addedPermissions: string[] = [];

const staff = new StaffService({
  db,
  sessions: new MemorySessionCache(),
  audit: () => new AuditService(new MemoryAudit()),
});

beforeAll(async () => {
  for (const key of ["owner"]) {
    if (await db.role.findUnique({ where: { key } })) continue;
    await db.role.create({ data: { key, name: key, isSystem: true } });
    addedRoles.push(key);
  }
  for (const key of ["admin.access", "payments.refund", "products.write"] as const) {
    if (await db.permission.findUnique({ where: { key } })) continue;
    await db.permission.create({ data: { key, description: PERMISSIONS[key] } });
    addedPermissions.push(key);
  }
});

afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: created } } });
  await db.role.deleteMany({ where: { id: { in: createdRoleIds } } });
  await db.role.deleteMany({ where: { key: { in: addedRoles } } });
  await db.permission.deleteMany({ where: { key: { in: addedPermissions } } });
  await guardDb.$disconnect();
  await db.$disconnect();
});

async function owner(): Promise<PermissionSubject> {
  const subject = await createStaff(db, "owner");
  created.push(subject.userId);
  return subject;
}

async function staffWith(...keys: PermissionKey[]): Promise<PermissionSubject> {
  const role = await createRawRole(db, keys);
  createdRoleIds.push(role.id);
  const subject = await createStaff(db, role.key);
  created.push(subject.userId);
  return subject;
}

function setup(subject: PermissionSubject, options: { holdMs?: number } = {}) {
  const denied: DeniedAttempt[] = [];
  const withPermission = createWithPermission({
    // `subject` e cel citit la verificarea de la începutul cererii: rămâne același, chiar dacă baza s-a schimbat.
    getSubject: async () => subject,
    onDenied: (attempt) => void denied.push(attempt),
    holdRights: createRightsHold({
      db: guardDb,
      ...(options.holdMs !== undefined && { timeoutMs: options.holdMs }),
    }),
  });
  return { withPermission, denied };
}

/** O poartă pe care testul o deschide când vrea. */
function gate() {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { wait, open };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const settledWithin = async (promise: Promise<unknown>, ms: number): Promise<boolean> =>
  Promise.race([
    promise.then(
      () => true,
      () => true,
    ),
    pause(ms).then(() => false),
  ]);

const rolesOf = (userId: string) => db.userRole.count({ where: { userId } });

describe("permisiunile sensibile", () => {
  it("cuprind banii, plățile și prețurile; nu cuprind administrarea conturilor (are blocarea ei)", () => {
    for (const key of [
      "payments.refund",
      "payments.configure",
      "orders.refund",
      "orders.mark_paid",
      "orders.cancel",
      "orders.offers",
      "returns.manage",
      "invoices.write",
      "invoices.configure",
      "products.write",
      "products.cost.edit",
      "products.cost.import",
      "discounts.write",
      "customers.write",
      "customers.groups.manage",
      "vouchers.adjust",
      "vouchers.cancel",
      "vouchers.configure",
      "loyalty.adjust",
      "loyalty.configure",
      "settings.write",
      "integrations.write",
    ] as const) {
      expect(SENSITIVE_WRITE_PERMISSIONS.has(key)).toBe(true);
    }
    expect(SENSITIVE_WRITE_PERMISSIONS.has("users.manage")).toBe(false);
    for (const key of SENSITIVE_WRITE_PERMISSIONS) expect(PERMISSION_KEYS).toContain(key);
  });
});

describe("retragerea accesului și scrierile sensibile", () => {
  it("acces retras după verificarea de la începutul cererii: refuz, nimic nu se execută, refuzul se notează", async () => {
    const [actor, other] = [await owner(), await owner()];
    const { withPermission, denied } = setup(actor);
    let ran = false;
    const refund = withPermission(
      "payments.refund",
      async () => {
        ran = true;
      },
      { action: "payment.refund.request", entity: "payment" },
    );

    await staff.revokeAccess(other, actor.userId);

    await expect(refund(undefined)).rejects.toBeInstanceOf(ForbiddenError);
    expect(ran).toBe(false);
    expect(denied).toEqual([
      expect.objectContaining({ reason: "forbidden", permission: "payments.refund" }),
    ]);
  });

  it("cont șters între timp: tratat ca neautentificat", async () => {
    const actor = await owner();
    const { withPermission, denied } = setup(actor);
    let ran = false;
    const action = withPermission("products.write", async () => {
      ran = true;
    });
    await db.user.delete({ where: { id: actor.userId } });

    await expect(action(undefined)).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(ran).toBe(false);
    expect(denied.map((d) => d.reason)).toEqual(["unauthenticated"]);
  });

  it("acțiunea primește drepturile RECITITE, nu pe cele de la începutul cererii", async () => {
    const actor = await staffWith("admin.access", "products.write");
    const stale: PermissionSubject = {
      ...actor,
      permissions: new Set(["admin.access", "products.write", "payments.refund"]),
    };
    const { withPermission } = setup(stale);
    const action = withPermission("products.write", async (_input: void, subject) => [
      ...subject.permissions,
    ]);

    await expect(action()).resolves.not.toContain("payments.refund");
  });

  it("o retragere pornită în timpul acțiunii așteaptă sfârșitul ei; următoarea acțiune e refuzată", async () => {
    const [actor, other] = [await owner(), await owner()];
    const { withPermission } = setup(actor);
    const inside = gate();
    const finish = gate();
    let rolesAtEnd = -1;
    const slow = withPermission("payments.refund", async () => {
      inside.open();
      await finish.wait;
      rolesAtEnd = await rolesOf(actor.userId);
    });

    const running = slow(undefined);
    await inside.wait;
    const revoking = staff.revokeAccess(other, actor.userId);

    expect(await settledWithin(revoking, 500)).toBe(false);
    expect(await rolesOf(actor.userId)).toBe(1);
    finish.open();
    await running;
    await revoking;

    expect(rolesAtEnd).toBe(1);
    expect(await rolesOf(actor.userId)).toBe(0);
    await expect(slow(undefined)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("acțiunile sensibile nu se blochează între ele", async () => {
    const [first, second] = [await owner(), await owner()];
    const inside = [gate(), gate()];
    const finish = gate();
    const runs = [first, second].map((actor, index) =>
      setup(actor).withPermission("products.write", async () => {
        inside[index]!.open();
        await finish.wait;
      })(undefined),
    );

    // Ambele sunt înăuntru în același timp.
    await Promise.all(inside.map((g) => g.wait));
    finish.open();
    await Promise.all(runs);
  });

  it("o acțiune sensibilă chemată din alta, cu o retragere în așteptare, nu se blochează", async () => {
    const [actor, other] = [await owner(), await owner()];
    const { withPermission } = setup(actor);
    const inside = gate();
    const proceed = gate();
    const inner = withPermission("products.write", async () => "interior");
    const outer = withPermission("payments.refund", async () => {
      inside.open();
      await proceed.wait;
      return inner(undefined);
    });

    const running = outer(undefined);
    await inside.wait;
    const revoking = staff.revokeAccess(other, actor.userId);
    expect(await settledWithin(revoking, 300)).toBe(false);
    proceed.open();

    await expect(running).resolves.toBe("interior");
    await revoking;
  });

  it("o acțiune mai lungă decât blocarea își întoarce rezultatul (scrierile s-au făcut, nu se raportează eșec)", async () => {
    const actor = await owner();
    const { withPermission } = setup(actor, { holdMs: 300 });
    const action = withPermission("products.write", async () => {
      await pause(900);
      return "gata";
    });

    await expect(action(undefined)).resolves.toBe("gata");
  });

  it("eroarea acțiunii iese neschimbată și nu se notează ca refuz", async () => {
    const actor = await owner();
    const { withPermission, denied } = setup(actor);
    const boom = new ForbiddenError("altceva");
    const action = withPermission("products.write", async () => {
      throw boom;
    });

    await expect(action(undefined)).rejects.toBe(boom);
    expect(denied).toEqual([]);
  });

  it("o permisiune care nu e sensibilă nu ține blocarea: retragerea nu așteaptă", async () => {
    const [actor, other] = [await owner(), await owner()];
    const { withPermission } = setup(actor);
    const inside = gate();
    const finish = gate();
    const running = withPermission("content.write", async () => {
      inside.open();
      await finish.wait;
    })(undefined);

    await inside.wait;
    await staff.revokeAccess(other, actor.userId);
    finish.open();
    await running;
  });
});
