import { randomBytes } from "node:crypto";
import type { Prisma } from "@ecom/db";
import { ValidationError } from "@ecom/shared";
import { z } from "zod";
import { OWNER_ROLE_KEY, assertCan, type PermissionSubject } from "../rbac/can";
import { DEFAULT_ROLES, PERMISSION_KEYS } from "../rbac/catalog";
import { asUserManager, auditOf, type StaffAccessDeps } from "./access";
import { StaffError } from "./errors";
import { canGrantRole, holdsPermission, isCustomRolePermission } from "./rules";

export interface RoleView {
  id: string;
  key: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
  /** Actorul îl poate atribui. */
  grantable: boolean;
  editable: boolean;
  deletable: boolean;
}

export const ROLE_NAME_MAX = 60;
export const ROLE_DESCRIPTION_MAX = 300;

const inputSchema = z.object({
  name: z.string().trim().min(1).max(ROLE_NAME_MAX),
  description: z.string().trim().max(ROLE_DESCRIPTION_MAX).default(""),
  permissions: z.array(z.string().max(80)).max(500),
});

export type RoleInput = z.input<typeof inputSchema>;

const WITH_DETAILS = {
  id: true,
  key: true,
  name: true,
  description: true,
  isSystem: true,
  permissions: { select: { permission: { select: { key: true } } } },
  _count: { select: { users: true } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof WITH_DETAILS }>;

const permissionsOf = (row: RoleRow): string[] =>
  row.permissions.map((link) => link.permission.key).sort();

/**
 * Rolurile. Cele de sistem vin din catalog (seed-ul le ține la zi) și sunt doar de citit. Un rol personalizat conține
 * numai permisiuni pe care cel care îl scrie le are, niciodată `users.manage` sau permisiuni doar-Owner.
 */
export class RoleService {
  constructor(private readonly deps: StaffAccessDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  async listRoles(subject: PermissionSubject | null): Promise<RoleView[]> {
    assertCan(subject, "users.manage");
    const rows = await this.deps.db.role.findMany({ select: WITH_DETAILS });
    const order = DEFAULT_ROLES.map((role) => role.key);
    const rank = (row: RoleRow) => (row.isSystem ? order.indexOf(row.key) : order.length);
    return rows
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "ro"))
      .map((row) => {
        const definition = DEFAULT_ROLES.find((role) => role.key === row.key);
        const permissions =
          row.key === OWNER_ROLE_KEY ? [...PERMISSION_KEYS].sort() : permissionsOf(row);
        const grantable = canGrantRole(subject, { key: row.key, permissions });
        const mine = subject.roles.includes(row.key);
        const editable = !row.isSystem && !mine && grantable;
        return {
          id: row.id,
          key: row.key,
          name: definition?.name ?? row.name,
          description: definition?.description ?? row.description ?? "",
          isSystem: row.isSystem,
          permissions,
          userCount: row._count.users,
          grantable,
          editable,
          deletable: editable && row._count.users === 0,
        };
      });
  }

  async createRole(subject: PermissionSubject | null, input: RoleInput): Promise<{ id: string }> {
    return asUserManager(this.deps, subject, async (tx, actor) => {
      const { name, description, permissions } = await this.check(tx, actor, input, null);
      const key = `custom-${randomBytes(6).toString("hex")}`;
      const role = await tx.role.create({
        data: { key, name, description, isSystem: false },
        select: { id: true },
      });
      await this.grant(tx, role.id, permissions);
      await auditOf(this.deps, tx).record({
        actorId: actor.userId,
        actorLabel: actor.email,
        action: "role.create",
        entity: "role",
        entityId: role.id,
        after: { key, permissions },
      });
      return { id: role.id };
    });
  }

  async updateRole(
    subject: PermissionSubject | null,
    roleId: string,
    input: RoleInput,
  ): Promise<void> {
    await asUserManager(this.deps, subject, async (tx, actor) => {
      const row = await this.customRole(tx, actor, roleId);
      const { name, description, permissions } = await this.check(tx, actor, input, roleId);
      await tx.role.update({ where: { id: roleId }, data: { name, description } });
      // invitațiile trimise pentru forma veche a rolului nu mai dau drepturile noi: se anulează
      await tx.adminInvitation.updateMany({
        where: { roleId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: this.now() },
      });
      await tx.rolePermission.deleteMany({ where: { roleId } });
      await this.grant(tx, roleId, permissions);
      await auditOf(this.deps, tx).record({
        actorId: actor.userId,
        actorLabel: actor.email,
        action: "role.update",
        entity: "role",
        entityId: roleId,
        before: { permissions: permissionsOf(row) },
        after: { key: row.key, permissions },
      });
    });
  }

  async deleteRole(subject: PermissionSubject | null, roleId: string): Promise<void> {
    await asUserManager(this.deps, subject, async (tx, actor) => {
      const row = await this.customRole(tx, actor, roleId);
      if (row._count.users > 0) throw new StaffError("ROLE_IN_USE");
      const invited = await tx.adminInvitation.count({
        where: { roleId, acceptedAt: null, revokedAt: null, expiresAt: { gt: this.now() } },
      });
      if (invited > 0) throw new StaffError("ROLE_IN_USE");
      await tx.role.delete({ where: { id: roleId } });
      await auditOf(this.deps, tx).record({
        actorId: actor.userId,
        actorLabel: actor.email,
        action: "role.delete",
        entity: "role",
        entityId: roleId,
        before: { key: row.key, permissions: permissionsOf(row) },
      });
    });
  }

  /** Un rol pe care actorul are voie să-l modifice: personalizat, nu al lui și fără drepturi peste ale lui. */
  private async customRole(
    tx: Prisma.TransactionClient,
    actor: PermissionSubject,
    roleId: string,
  ): Promise<RoleRow> {
    const row = await tx.role.findUnique({ where: { id: roleId }, select: WITH_DETAILS });
    if (!row) throw new StaffError("ROLE_NOT_FOUND");
    if (row.isSystem) throw new StaffError("ROLE_SYSTEM");
    if (actor.roles.includes(row.key)) throw new StaffError("ROLE_HELD_BY_ACTOR");
    if (!canGrantRole(actor, { key: row.key, permissions: permissionsOf(row) })) {
      throw new StaffError("ROLE_PERMISSION_NOT_HELD");
    }
    return row;
  }

  private async check(
    tx: Prisma.TransactionClient,
    actor: PermissionSubject,
    input: RoleInput,
    roleId: string | null,
  ): Promise<{ name: string; description: string; permissions: string[] }> {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        `Numele are între 1 și ${ROLE_NAME_MAX} de caractere, iar descrierea cel mult ${ROLE_DESCRIPTION_MAX}.`,
      );
    }
    // fără `admin.access` un rol din acest ecran n-ar deschide nimic
    const permissions = [...new Set([...parsed.data.permissions, "admin.access"])].sort();
    for (const permission of permissions) {
      if (!isCustomRolePermission(permission)) {
        throw new StaffError("ROLE_PERMISSION_NOT_ALLOWED");
      }
      if (!holdsPermission(actor, permission)) throw new StaffError("ROLE_PERMISSION_NOT_HELD");
    }
    const wanted = parsed.data.name.toLocaleLowerCase("ro");
    const others = await tx.role.findMany({
      where: roleId ? { id: { not: roleId } } : {},
      select: { key: true, name: true },
    });
    const taken = [...others, ...DEFAULT_ROLES].some(
      (role) => role.name.toLocaleLowerCase("ro") === wanted,
    );
    if (taken) throw new StaffError("ROLE_NAME_TAKEN");
    return { name: parsed.data.name, description: parsed.data.description, permissions };
  }

  private async grant(
    tx: Prisma.TransactionClient,
    roleId: string,
    keys: readonly string[],
  ): Promise<void> {
    const rows = await tx.permission.findMany({
      where: { key: { in: [...keys] } },
      select: { id: true },
    });
    // o permisiune din catalog lipsă în bază înseamnă că seed-ul n-a rulat: mai bine refuz decât rol ciuntit
    if (rows.length !== keys.length) throw new StaffError("ROLE_PERMISSION_NOT_ALLOWED");
    await tx.rolePermission.createMany({
      data: rows.map((permission) => ({ roleId, permissionId: permission.id })),
    });
  }
}
