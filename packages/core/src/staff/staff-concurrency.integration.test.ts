import { getDb } from "@ecom/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { MemoryCounterStore } from "../auth/counter-store";
import { MemoryAudit } from "../test-utils/memory-audit";
import { MemorySessionCache, createStaff, roleIdOf } from "../test-utils/staff-fixtures";
import { InvitationService } from "./invitation-service";
import { StaffService } from "./staff-service";

/**
 * Cereri simultane, cu date COMISE și conexiuni separate: doi Owneri care își retrag unul altuia rolul nu pot lăsa
 * magazinul fără Owner, iar un link de invitație acceptat de două ori deodată face un singur cont. Jurnalul e în memorie, deci nu rămâne nimic în `audit_log`; conturile se șterg la final.
 */
const db = getDb();
const created: string[] = [];
const staff = new StaffService({
  db,
  sessions: new MemorySessionCache(),
  audit: () => new AuditService(new MemoryAudit()),
});

/** Rolurile pe care le-a adăugat testul (baza poate fi doar migrată); Owner nu are nevoie de rândurile de permisiuni. */
const addedRoles: string[] = [];

beforeAll(async () => {
  for (const key of ["owner", "admin", "support"]) {
    if (await db.role.findUnique({ where: { key } })) continue;
    await db.role.create({ data: { key, name: key, isSystem: true } });
    addedRoles.push(key);
  }
});

afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: created } } });
  await db.role.deleteMany({ where: { key: { in: addedRoles } } });
  await db.$disconnect();
});

async function owner() {
  const subject = await createStaff(db, "owner");
  created.push(subject.userId);
  return subject;
}

const ownersAmong = (ids: string[]) =>
  db.userRole.count({ where: { userId: { in: ids }, role: { key: "owner" } } });

describe("ultimul Owner sub cereri simultane", () => {
  it("doi Owneri își retrag simultan accesul: exact unul reușește, de fiecare dată", async () => {
    for (let round = 0; round < 6; round += 1) {
      const [first, second] = [await owner(), await owner()];
      const results = await Promise.allSettled([
        staff.revokeAccess(first, second.userId),
        staff.revokeAccess(second, first.userId),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await ownersAmong([first.userId, second.userId])).toBe(1);
    }
  });

  it("doi Owneri își schimbă simultan unul altuia rolul în Admin: rămâne exact un Owner", async () => {
    const adminRole = await roleIdOf(db, "admin");
    for (let round = 0; round < 6; round += 1) {
      const [first, second] = [await owner(), await owner()];
      const results = await Promise.allSettled([
        staff.setRoles(first, second.userId, [adminRole]),
        staff.setRoles(second, first.userId, [adminRole]),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await ownersAmong([first.userId, second.userId])).toBe(1);
    }
  });
});

describe("același link acceptat de mai multe ori deodată", () => {
  it("iese un singur cont, o singură dată marcat; celelalte primesc răspunsul generic", async () => {
    const sent: string[] = [];
    const invites = new InvitationService({
      db,
      audit: () => new AuditService(new MemoryAudit()),
      counters: new MemoryCounterStore(),
      limits: async () => ({
        inviteHours: 1,
        minPasswordLength: 12,
        createMaxPerHour: 100,
        acceptMaxPerHour: 100,
      }),
      mailReady: async () => true,
      enqueue: async ({ token }) => {
        sent.push(token);
        return true;
      },
    });
    const inviter = await owner();
    const email = `concurent-${inviter.userId}@exemplu.test`;
    const { id } = await invites.create(
      inviter,
      { email, roleId: await roleIdOf(db, "support") },
      { ip: null },
    );
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        invites.accept(
          sent[0] as string,
          { name: "Ana Probă", password: "parolă de probă, destul de lungă" },
          { ip: null },
        ),
      ),
    );
    const accounts = await db.user.findMany({ where: { email }, select: { id: true } });
    created.push(...accounts.map((account) => account.id));

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      results.flatMap((r) =>
        r.status === "rejected" ? [(r.reason as { code: string }).code] : [],
      ),
    ).toEqual(["INVITE_INVALID", "INVITE_INVALID", "INVITE_INVALID"]);
    expect(accounts).toHaveLength(1);
    expect(await db.adminInvitation.findUniqueOrThrow({ where: { id } })).toMatchObject({
      acceptedUserId: accounts[0]?.id,
    });
  });
});
