import { createHash } from "node:crypto";
import { getDb, type PrismaClient } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { MemoryCounterStore } from "../auth/counter-store";
import { verifyPassword } from "../auth/password";
import { runBaseSeed } from "../seed/base-seed";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { createRawRole, createStaff, roleIdOf, roleKeysOf } from "../test-utils/staff-fixtures";
import { InvitationService, type InvitationLimits } from "./invitation-service";
import { RoleService } from "./role-service";

/** Invitația pe email: tokenul doar ca hash, o singură folosință, fără preluarea unui cont existent. */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const HOUR = 3_600_000;
const START = Date.now();
const PASSWORD = "parolă de probă, destul de lungă";

interface World {
  tx: TestTx;
  invites: InvitationService;
  audit: MemoryAudit;
  sent: string[];
  clock: { value: number };
  mail: { ready: boolean; queue: boolean };
  limits: InvitationLimits;
  roles: RoleService;
}

async function inWorld(fn: (world: World) => Promise<void>): Promise<void> {
  await inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const audit = new MemoryAudit();
    const sent: string[] = [];
    const clock = { value: START };
    const mail = { ready: true, queue: true };
    const limits: InvitationLimits = {
      inviteHours: 72,
      minPasswordLength: 12,
      createMaxPerHour: 20,
      acceptMaxPerHour: 20,
    };
    const shared = { db: tx as unknown as PrismaClient, audit: () => new AuditService(audit) };
    const invites = new InvitationService({
      ...shared,
      now: () => new Date(clock.value),
      counters: new MemoryCounterStore(() => clock.value),
      limits: async () => limits,
      mailReady: async () => mail.ready,
      enqueue: async ({ token }) => {
        if (mail.queue) sent.push(token);
        return mail.queue;
      },
    });
    await fn({ tx, invites, audit, sent, clock, mail, limits, roles: new RoleService(shared) });
  });
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const address = () => `invitat-${Math.random().toString(36).slice(2, 10)}@exemplu.test`;
const FROM = { ip: "203.0.113.7" };

const codeOf = async (attempt: Promise<unknown>): Promise<string> => {
  try {
    await attempt;
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
};

async function invite(world: World, roleKey = "support", email = address()) {
  const owner = await createStaff(world.tx, "owner");
  const { id } = await world.invites.create(
    owner,
    { email, roleId: await roleIdOf(world.tx, roleKey) },
    FROM,
  );
  return { id, email, owner, token: world.sent.at(-1) as string };
}

const accept = (world: World, token: string, name = "Ana Probă", password = PASSWORD) =>
  world.invites.accept(token, { name, password }, FROM);

describe("crearea invitației", () => {
  it("păstrează doar hash-ul tokenului; tokenul ajunge numai în emailul pus în coadă", async () => {
    await inWorld(async (world) => {
      const { id, email, token } = await invite(world);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43,}$/);
      const row = await world.tx.adminInvitation.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({
        emailNormalized: email,
        tokenHash: sha256(token),
        acceptedAt: null,
        revokedAt: null,
      });
      expect(row.expiresAt.getTime()).toBe(START + 72 * HOUR);
      expect(JSON.stringify(row)).not.toContain(token);
      const written = JSON.stringify(world.audit.rows.map((r) => ({ ...r, actorLabel: null })));
      expect(written).not.toContain(token);
      expect(written).not.toContain(sha256(token));
      expect(written).not.toContain(email);
      expect(world.audit.for(id, "user.invite.create")[0]?.after).toEqual({ role: "support" });
    });
  });

  it("două invitații au tokenuri diferite", async () => {
    await inWorld(async (world) => {
      const first = await invite(world);
      const second = await invite(world);
      expect(first.token).not.toBe(second.token);
    });
  });

  it("emailul se normalizează; un email care are deja cont (client sau administrator) e refuzat", async () => {
    await inWorld(async (world) => {
      const owner = await createStaff(world.tx, "owner");
      const client = await createStaff(world.tx);
      const staff = await createStaff(world.tx, "editor");
      const role = await roleIdOf(world.tx, "admin");
      for (const email of [client.email, `  ${client.email.toUpperCase()} `, staff.email]) {
        expect(await codeOf(world.invites.create(owner, { email, roleId: role }, FROM))).toBe(
          "INVITE_EMAIL_EXISTS",
        );
      }
      expect(await world.tx.adminInvitation.count()).toBe(0);
      expect(world.sent).toEqual([]);
      expect(await roleKeysOf(world.tx, client.userId)).toEqual([]);
    });
  });

  it("fără server de email configurat nu se creează nimic; dacă emailul nu intră în coadă, invitația se anulează", async () => {
    await inWorld(async (world) => {
      const owner = await createStaff(world.tx, "owner");
      const roleId = await roleIdOf(world.tx, "support");
      world.mail.ready = false;
      expect(await codeOf(world.invites.create(owner, { email: address(), roleId }, FROM))).toBe(
        "INVITE_MAIL_NOT_CONFIGURED",
      );
      expect(await world.tx.adminInvitation.count()).toBe(0);

      world.mail.ready = true;
      world.mail.queue = false;
      const email = address();
      expect(await codeOf(world.invites.create(owner, { email, roleId }, FROM))).toBe(
        "INVITE_EMAIL_NOT_QUEUED",
      );
      expect(
        await world.tx.adminInvitation.count({
          where: { emailNormalized: email, revokedAt: null },
        }),
      ).toBe(0);
    });
  });

  it("rolul trebuie să poată fi acordat de cel care invită", async () => {
    await inWorld(async (world) => {
      const admin = await createStaff(world.tx, "admin");
      const hostile = await createRawRole(world.tx, ["admin.access", "system.update"]);
      const to = async (roleId: string) =>
        codeOf(world.invites.create(admin, { email: address(), roleId }, FROM));
      expect(await to(await roleIdOf(world.tx, "owner"))).toBe("STAFF_OWNER_PROTECTED");
      expect(await to(hostile.id)).toBe("STAFF_ROLE_NOT_GRANTABLE");
      expect(await to("nu-exista")).toBe("ROLE_NOT_FOUND");
      expect(await world.tx.adminInvitation.count()).toBe(0);
    });
  });

  it("o singură invitație activă pe email; una expirată se înlocuiește", async () => {
    await inWorld(async (world) => {
      const { email, owner, id } = await invite(world);
      const roleId = await roleIdOf(world.tx, "support");
      expect(await codeOf(world.invites.create(owner, { email, roleId }, FROM))).toBe(
        "INVITE_ALREADY_PENDING",
      );
      world.clock.value = START + 73 * HOUR;
      await world.invites.create(owner, { email, roleId }, FROM);
      expect(
        (await world.tx.adminInvitation.findUniqueOrThrow({ where: { id } })).revokedAt,
      ).not.toBeNull();
    });
  });

  it("limita de cereri pe cel care invită și pe adresă IP", async () => {
    await inWorld(async (world) => {
      world.limits.createMaxPerHour = 2;
      const first = await createStaff(world.tx, "owner");
      const second = await createStaff(world.tx, "owner");
      const roleId = await roleIdOf(world.tx, "support");
      const send = (actor: typeof first, ip: string) =>
        codeOf(world.invites.create(actor, { email: address(), roleId }, { ip }));
      expect(await send(first, "203.0.113.1")).toBe("ok");
      expect(await send(first, "203.0.113.2")).toBe("ok");
      expect(await send(first, "203.0.113.3")).toBe("INVITE_RATE_LIMITED");
      expect(await send(second, "203.0.113.1")).toBe("ok");
      expect(await send(second, "203.0.113.1")).toBe("INVITE_RATE_LIMITED");
    });
  });
});

describe("acceptarea", () => {
  it("creează contul pe emailul invitației, cu email verificat, parola argon2 și rolul; fără sesiune", async () => {
    await inWorld(async (world) => {
      const { id, email, token } = await invite(world, "editor");
      await accept(world, token);
      const user = await world.tx.user.findUniqueOrThrow({
        where: { email },
        include: { accounts: true, sessions: true },
      });
      expect(user).toMatchObject({ name: "Ana Probă", emailVerified: true, sessions: [] });
      expect(user.accounts).toHaveLength(1);
      expect(user.accounts[0]).toMatchObject({ providerId: "credential" });
      expect(await verifyPassword({ hash: user.accounts[0]!.password!, password: PASSWORD })).toBe(
        true,
      );
      expect(await roleKeysOf(world.tx, user.id)).toEqual(["editor"]);
      expect(await world.tx.adminInvitation.findUniqueOrThrow({ where: { id } })).toMatchObject({
        acceptedUserId: user.id,
        acceptedAt: new Date(START),
      });

      const rows = world.audit.for(id, "user.invite.accept");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ actorId: user.id });
      const written = JSON.stringify(rows);
      for (const secret of [email, "Ana Probă", PASSWORD, token, sha256(token)]) {
        expect(written).not.toContain(secret);
      }
    });
  });

  it("folosit, revocat, expirat sau inventat: același răspuns, fără cont nou", async () => {
    await inWorld(async (world) => {
      const expired = await invite(world);
      world.clock.value = START + 72 * HOUR + 1000;
      // celelalte sunt în termen: doar folosirea, respectiv revocarea, le pot opri
      const used = await invite(world);
      await accept(world, used.token);
      const revoked = await invite(world);
      await world.invites.revoke(revoked.owner, revoked.id);
      const users = await world.tx.user.count();

      const answers = [];
      for (const token of [used.token, revoked.token, expired.token, "x".repeat(43), ""]) {
        expect(await world.invites.preview(token)).toBeNull();
        answers.push(
          await accept(world, token).then(
            () => "ok",
            (error: Error & { code?: string }) => `${error.code}: ${error.message}`,
          ),
        );
      }
      expect(new Set(answers).size).toBe(1);
      expect(answers[0]).toMatch(/^INVITE_INVALID: /);
      expect(await world.tx.user.count()).toBe(users);
    });
  });

  it("un link folosit rămâne folosit și dacă contul creat dispare", async () => {
    await inWorld(async (world) => {
      const { token, email } = await invite(world);
      await accept(world, token);
      await world.tx.user.deleteMany({ where: { email } });
      expect(await world.invites.preview(token)).toBeNull();
      expect(await codeOf(accept(world, token))).toBe("INVITE_INVALID");
      expect(await world.tx.user.count({ where: { email } })).toBe(0);
    });
  });

  it("expiră exact la termen, nu înainte", async () => {
    await inWorld(async (world) => {
      const { token } = await invite(world);
      world.clock.value = START + 72 * HOUR - 1000;
      expect(await world.invites.preview(token)).not.toBeNull();
      world.clock.value = START + 72 * HOUR;
      expect(await world.invites.preview(token)).toBeNull();
      expect(await codeOf(accept(world, token))).toBe("INVITE_INVALID");
    });
  });

  it("previzualizarea arată emailul, rolul și lungimea minimă a parolei", async () => {
    await inWorld(async (world) => {
      const { token, email } = await invite(world, "warehouse");
      expect(await world.invites.preview(token)).toEqual({
        email,
        roleName: "Depozit",
        minPasswordLength: 12,
      });
    });
  });

  it("nume sau parolă greșite: mesaj propriu, fără parola în el, iar invitația rămâne bună", async () => {
    await inWorld(async (world) => {
      const { token } = await invite(world);
      await expect(accept(world, token, "Ana", "scurtă")).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        message: expect.not.stringContaining("scurtă"),
      });
      expect(await codeOf(accept(world, token, "  "))).toBe("VALIDATION_ERROR");
      expect(await codeOf(accept(world, token))).toBe("ok");
    });
  });

  it("dacă între timp s-a deschis un cont pe acel email, invitația nu mai merge și contul rămâne neatins", async () => {
    await inWorld(async (world) => {
      const { token, email } = await invite(world, "admin");
      await world.tx.user.create({ data: { id: "client-tarziu", name: "Client", email } });
      expect(await codeOf(accept(world, token))).toBe("INVITE_INVALID");
      expect(await roleKeysOf(world.tx, "client-tarziu")).toEqual([]);
      expect(await world.tx.account.count({ where: { userId: "client-tarziu" } })).toBe(0);
    });
  });

  it("cel care a invitat își pierde dreptul: invitația nu se mai poate accepta", async () => {
    await inWorld(async (world) => {
      const gone = await invite(world);
      await world.tx.userRole.deleteMany({ where: { userId: gone.owner.userId } });
      expect(await codeOf(accept(world, gone.token))).toBe("INVITE_INVALID");

      const demoted = await invite(world, "owner");
      await world.tx.userRole.updateMany({
        where: { userId: demoted.owner.userId },
        data: { roleId: await roleIdOf(world.tx, "admin") },
      });
      expect(await codeOf(accept(world, demoted.token))).toBe("INVITE_INVALID");
      expect(
        await world.tx.user.count({ where: { email: { in: [gone.email, demoted.email] } } }),
      ).toBe(0);
    });
  });

  it("rolul primește între timp un drept pe care invitatorul nu îl are: invitația nu mai merge", async () => {
    await inWorld(async (world) => {
      const admin = await createStaff(world.tx, "admin");
      const custom = await createRawRole(world.tx, ["admin.access", "orders.read"]);
      await world.invites.create(admin, { email: address(), roleId: custom.id }, FROM);
      const permission = await world.tx.permission.findUniqueOrThrow({
        where: { key: "system.update" },
      });
      await world.tx.rolePermission.create({
        data: { roleId: custom.id, permissionId: permission.id },
      });
      expect(await codeOf(accept(world, world.sent.at(-1) as string))).toBe("INVITE_INVALID");
    });
  });

  it("limita de încercări de acceptare pe adresă IP", async () => {
    await inWorld(async (world) => {
      world.limits.acceptMaxPerHour = 3;
      const { token } = await invite(world);
      for (let i = 0; i < 3; i += 1) {
        expect(await codeOf(accept(world, "y".repeat(43)))).toBe("INVITE_INVALID");
      }
      expect(await codeOf(accept(world, token))).toBe("INVITE_RATE_LIMITED");
      expect(
        await codeOf(
          world.invites.accept(token, { name: "Ana", password: PASSWORD }, { ip: "203.0.113.99" }),
        ),
      ).toBe("ok");
    });
  });
});

describe("gestionarea invitațiilor", () => {
  it("retrimiterea anulează tokenul vechi și emite altul", async () => {
    await inWorld(async (world) => {
      const { id, token, owner, email } = await invite(world);
      const next = await world.invites.resend(owner, id, FROM);
      const fresh = world.sent.at(-1) as string;
      expect(fresh).not.toBe(token);
      expect(await codeOf(accept(world, token))).toBe("INVITE_INVALID");
      expect(await codeOf(accept(world, fresh))).toBe("ok");
      expect(await world.tx.user.count({ where: { email } })).toBe(1);
      expect(world.audit.for(next.id, "user.invite.resend")[0]?.after).toEqual({
        role: "support",
        previous: id,
      });
    });
  });

  it("lista arată invitațiile neacceptate și nerevocate, cu cine a invitat", async () => {
    await inWorld(async (world) => {
      const pending = await invite(world, "editor");
      const used = await invite(world);
      await accept(world, used.token);
      const list = await world.invites.list(pending.owner);
      expect(list.map((entry) => entry.id)).toEqual([pending.id]);
      expect(list[0]).toMatchObject({
        email: pending.email,
        roleName: "Editor conținut",
        invitedByName: `Nume ${pending.owner.userId}`,
        expired: false,
        canManage: true,
      });
      expect(JSON.stringify(list)).not.toContain(sha256(pending.token));
    });
  });

  it("un Admin nu revocă și nu retrimite o invitație de Owner; un Manager nu face nimic", async () => {
    await inWorld(async (world) => {
      const { id } = await invite(world, "owner");
      const admin = await createStaff(world.tx, "admin");
      const manager = await createStaff(world.tx, "manager");
      expect(await codeOf(world.invites.revoke(admin, id))).toBe("STAFF_OWNER_PROTECTED");
      expect(await codeOf(world.invites.resend(admin, id, FROM))).toBe("STAFF_OWNER_PROTECTED");
      expect((await world.invites.list(admin))[0]).toMatchObject({ canManage: false });
      for (const attempt of [
        world.invites.list(manager),
        world.invites.create(manager, { email: address(), roleId: "x" }, FROM),
        world.invites.revoke(manager, id),
        world.invites.resend(manager, id, FROM),
      ]) {
        expect(await codeOf(attempt)).toBe("AUTH_FORBIDDEN");
      }
      expect(
        (await world.tx.adminInvitation.findUniqueOrThrow({ where: { id } })).revokedAt,
      ).toBeNull();
    });
  });

  it("modificarea unui rol anulează invitațiile lui; un rol cu invitație activă nu se șterge", async () => {
    await inWorld(async (world) => {
      const owner = await createStaff(world.tx, "owner");
      const { id: roleId } = await world.roles.createRole(owner, {
        name: "Sezonier",
        permissions: ["orders.read"],
      });
      await world.invites.create(owner, { email: address(), roleId }, FROM);
      const token = world.sent.at(-1) as string;
      expect(await codeOf(world.roles.deleteRole(owner, roleId))).toBe("ROLE_IN_USE");
      await world.roles.updateRole(owner, roleId, {
        name: "Sezonier",
        permissions: ["orders.read", "orders.write"],
      });
      expect(await codeOf(accept(world, token))).toBe("INVITE_INVALID");
      await world.roles.deleteRole(owner, roleId);
    });
  });
});
