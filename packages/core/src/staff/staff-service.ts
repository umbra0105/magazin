import type { Prisma } from "@ecom/db";
import { ValidationError } from "@ecom/shared";
import { z } from "zod";
import type { AuthSecondaryStorage } from "../auth/redis-storage";
import { removeTwoFactor } from "../auth/two-factor-reset";
import { OWNER_ROLE_KEY, assertCan, type PermissionSubject } from "../rbac/can";
import { DEFAULT_ROLES } from "../rbac/catalog";
import { asUserManager, auditOf, type StaffAccessDeps } from "./access";
import { StaffError } from "./errors";
import { roleChangeRefusal, type RoleGrant } from "./rules";

export interface StaffDeps extends StaffAccessDeps {
  /** Cache-ul sesiunilor (Redis): o sesiune rămasă acolo ar fi încă acceptată la autentificare. */
  sessions: Pick<AuthSecondaryStorage, "get" | "delete">;
}

export interface StaffRole {
  id: string;
  key: string;
  name: string;
}

export interface StaffMember {
  userId: string;
  name: string;
  email: string;
  roles: StaffRole[];
  isSelf: boolean;
  canChangeRoles: boolean;
  canRevoke: boolean;
  /** Are autentificarea în doi pași activă. */
  twoFactor: boolean;
  canResetTwoFactor: boolean;
}

const roleIdsSchema = z.array(z.string().min(1).max(64)).min(1).max(20);

const WITH_PERMISSIONS = {
  id: true,
  key: true,
  name: true,
  permissions: { select: { permission: { select: { key: true } } } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof WITH_PERMISSIONS }>;
type Grant = RoleGrant & StaffRole;

const grantOf = (row: RoleRow): Grant => ({
  id: row.id,
  key: row.key,
  name: DEFAULT_ROLES.find((role) => role.key === row.key)?.name ?? row.name,
  permissions: row.permissions.map((link) => link.permission.key),
});

const keysOf = (roles: readonly Grant[]): string[] => roles.map((role) => role.key).sort();

/**
 * Conturile cu acces la administrare. Permisiunea și regulile anti-escaladare se verifică AICI, nu în interfață; orice
 * schimbare intră în audit cu id-uri și chei de rol, fără nume sau emailuri.
 */
export class StaffService {
  constructor(private readonly deps: StaffDeps) {}

  /** Doar conturile care au cel puțin un rol. */
  async listStaff(subject: PermissionSubject | null): Promise<StaffMember[]> {
    assertCan(subject, "users.manage");
    const users = await this.deps.db.user.findMany({
      where: { roles: { some: {} } },
      orderBy: [{ name: "asc" }, { email: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        twoFactorEnabled: true,
        roles: { select: { role: { select: WITH_PERMISSIONS } } },
      },
    });
    return users.map((user) => {
      const roles = user.roles.map((link) => grantOf(link.role));
      const target = { userId: user.id, roles };
      return {
        userId: user.id,
        name: user.name,
        email: user.email,
        roles: roles
          .map(({ id, key, name }) => ({ id, key, name }))
          .sort((a, b) => a.name.localeCompare(b.name, "ro")),
        isSelf: user.id === subject.userId,
        canChangeRoles: roleChangeRefusal(subject, target, roles) === null,
        canRevoke: roleChangeRefusal(subject, target, []) === null,
        twoFactor: user.twoFactorEnabled,
        canResetTwoFactor:
          user.twoFactorEnabled && twoFactorResetRefusal(subject, user.id, roles) === null,
      };
    });
  }

  /** Înlocuiește rolurile unui cont care are deja acces. Un client obișnuit nu devine administrator pe această cale. */
  async setRoles(
    subject: PermissionSubject | null,
    userId: string,
    roleIds: readonly string[],
  ): Promise<void> {
    await asUserManager(this.deps, subject, async (tx, actor) => {
      const parsed = roleIdsSchema.safeParse(roleIds);
      if (!parsed.success) {
        throw new ValidationError("Alege cel puțin un rol. Pentru zero roluri, retrage accesul.");
      }
      const wanted = [...new Set(parsed.data)];
      const current = await this.rolesOf(tx, userId);
      const rows = await tx.role.findMany({
        where: { id: { in: wanted } },
        select: WITH_PERMISSIONS,
      });
      if (rows.length !== wanted.length) throw new StaffError("ROLE_NOT_FOUND");
      const next = rows.map(grantOf);

      const refusal = roleChangeRefusal(actor, { userId, roles: current }, next);
      if (refusal) throw new StaffError(refusal);

      const added = next.filter((role) => !current.some((held) => held.id === role.id));
      const removed = current.filter((held) => !next.some((role) => role.id === held.id));
      if (removed.length > 0) {
        await tx.userRole.deleteMany({
          where: { userId, roleId: { in: removed.map((role) => role.id) } },
        });
        await this.assertAnOwnerRemains(tx, removed);
      }
      if (added.length > 0) {
        await tx.userRole.createMany({ data: added.map((role) => ({ userId, roleId: role.id })) });
      }

      const audit = auditOf(this.deps, tx);
      const entry = { actorId: actor.userId, actorLabel: actor.email, entity: "user" };
      for (const [action, roles] of [
        ["user.role.assign", added],
        ["user.role.remove", removed],
      ] as const) {
        if (roles.length === 0) continue;
        await audit.record({ ...entry, action, entityId: userId, after: { roles: keysOf(roles) } });
      }
    });
  }

  /**
   * Resetează 2FA a ALTUI cont (telefon pierdut): un cont Owner îl resetează doar un Owner, restul cine are `users.manage`.
   * Închide toate sesiunile contului; dacă cele din cache nu se pot șterge, nu se schimbă nimic.
   */
  async resetTwoFactor(subject: PermissionSubject | null, userId: string): Promise<void> {
    const tokens = await asUserManager(this.deps, subject, async (tx, actor) => {
      const current = await this.rolesOf(tx, userId);
      const refusal = twoFactorResetRefusal(actor, userId, current);
      if (refusal) throw new StaffError(refusal);
      if (!(await removeTwoFactor(tx, userId))) {
        throw new StaffError("STAFF_TWO_FACTOR_NOT_ACTIVE");
      }
      const open = await this.closeSessions(tx, userId);
      await auditOf(this.deps, tx).record({
        actorId: actor.userId,
        actorLabel: actor.email,
        action: "auth.two_factor.reset",
        entity: "user",
        entityId: userId,
        after: { sessions: open.length },
      });
      await this.closeCached(userId, open);
      return open;
    });
    await this.closeLateSessions(userId, tokens);
  }

  /**
   * Retrage tot: rolurile și sesiunile, în aceeași tranzacție. Contul rămâne, fără drepturi. Dacă sesiunile din cache nu
   * se pot șterge, nu se schimbă nimic.
   */
  async revokeAccess(subject: PermissionSubject | null, userId: string): Promise<void> {
    const tokens = await asUserManager(this.deps, subject, async (tx, actor) => {
      const current = await this.rolesOf(tx, userId);
      const refusal = roleChangeRefusal(actor, { userId, roles: current }, []);
      if (refusal) throw new StaffError(refusal);

      await tx.userRole.deleteMany({ where: { userId } });
      await this.assertAnOwnerRemains(tx, current);
      const open = await this.closeSessions(tx, userId);
      const audit = auditOf(this.deps, tx);
      const entry = {
        actorId: actor.userId,
        actorLabel: actor.email,
        entity: "user",
        entityId: userId,
      };
      await audit.record({
        ...entry,
        action: "user.access.revoke",
        after: { roles: keysOf(current), sessions: open.length },
      });
      // un cont fără acces nu mai are ecran de unde să-și administreze 2FA; la o nouă invitație o configurează din nou
      if (await removeTwoFactor(tx, userId)) {
        await audit.record({ ...entry, action: "auth.two_factor.reset" });
      }
      await this.closeCached(userId, open);
      return open;
    });
    // O conectare strecurată între timp: fără roluri nu mai are drepturi, dar sesiunea tot se închide.
    await this.closeLateSessions(userId, tokens);
  }

  private async closeSessions(tx: Prisma.TransactionClient, userId: string): Promise<string[]> {
    const sessions = await tx.session.findMany({ where: { userId }, select: { token: true } });
    await tx.session.deleteMany({ where: { userId } });
    return sessions.map((session) => session.token);
  }

  private async closeLateSessions(userId: string, tokens: readonly string[]): Promise<void> {
    const late = await this.deps.db.session.findMany({
      where: { userId },
      select: { token: true },
    });
    if (late.length > 0) await this.deps.db.session.deleteMany({ where: { userId } });
    await this.closeCached(userId, [...tokens, ...late.map((session) => session.token)]);
  }

  private async rolesOf(tx: Prisma.TransactionClient, userId: string): Promise<Grant[]> {
    const links = await tx.userRole.findMany({
      where: { userId },
      select: { role: { select: WITH_PERMISSIONS } },
    });
    if (links.length === 0) throw new StaffError("STAFF_NOT_FOUND");
    return links.map((link) => grantOf(link.role));
  }

  /** Ultima barieră, după ștergere și în aceeași tranzacție: dacă n-a rămas niciun Owner, totul se anulează. */
  private async assertAnOwnerRemains(
    tx: Prisma.TransactionClient,
    removed: readonly RoleGrant[],
  ): Promise<void> {
    if (!removed.some((role) => role.key === OWNER_ROLE_KEY)) return;
    const owners = await tx.userRole.count({ where: { role: { key: OWNER_ROLE_KEY } } });
    if (owners === 0) throw new StaffError("STAFF_LAST_OWNER");
  }

  private async closeCached(userId: string, tokens: readonly string[]): Promise<void> {
    try {
      const list = `active-sessions-${userId}`;
      const all = new Set([...tokens, ...cachedTokens(await this.deps.sessions.get(list))]);
      for (const token of all) await this.deps.sessions.delete(token);
      await this.deps.sessions.delete(list);
    } catch {
      throw new StaffError("STAFF_SESSIONS_UNAVAILABLE");
    }
  }
}

/** De ce nu poate actorul reseta 2FA a contului (după `users.manage`); `null` = poate. */
function twoFactorResetRefusal(
  actor: PermissionSubject,
  userId: string,
  roles: readonly RoleGrant[],
): "STAFF_TWO_FACTOR_SELF" | "STAFF_OWNER_PROTECTED" | null {
  if (actor.userId === userId) return "STAFF_TWO_FACTOR_SELF";
  const owner = roles.some((role) => role.key === OWNER_ROLE_KEY);
  return owner && !actor.roles.includes(OWNER_ROLE_KEY) ? "STAFF_OWNER_PROTECTED" : null;
}

/** Tokenurile din lista pe care autentificarea o ține în cache pentru un cont. */
function cachedTokens(raw: string | null): string[] {
  if (!raw) return [];
  const parsed = z.array(z.object({ token: z.string() })).safeParse(safeJson(raw));
  return parsed.success ? parsed.data.map((entry) => entry.token) : [];
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
