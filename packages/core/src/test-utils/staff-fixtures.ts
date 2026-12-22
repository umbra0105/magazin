import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@ecom/db";
import type { AuthSecondaryStorage } from "../auth/redis-storage";
import type { PermissionSubject } from "../rbac/can";
import { PermissionService } from "../rbac/permission-service";

type Db = Pick<PrismaClient, "user" | "userRole" | "role" | "permission" | "session">;

/** 2FA activă pe un cont, direct în bază (secretul nu e folosit de testele care o cer). */
export async function giveTwoFactor(
  db: Pick<PrismaClient, "user" | "twoFactor">,
  userId: string,
): Promise<void> {
  await db.twoFactor.create({
    data: { id: `tf_${uid()}`, userId, secret: "criptat", backupCodes: "criptate" },
  });
  await db.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
}

const uid = () => randomBytes(5).toString("hex");

/** Cheile Better Auth din Redis, în memorie (sesiunile și lista `active-sessions-<user>`). */
export class MemorySessionCache implements Pick<AuthSecondaryStorage, "get" | "delete"> {
  readonly entries = new Map<string, string>();
  failDeletes = false;
  async get(key: string): Promise<string | null> {
    return this.entries.get(key) ?? null;
  }
  async delete(key: string): Promise<void> {
    if (this.failDeletes) throw new Error("Redis indisponibil");
    this.entries.delete(key);
  }
}

/** Un cont cu rolurile date (chei). Rolurile trebuie să existe (seed de bază sau create în test). */
export async function createStaff(db: Db, ...roleKeys: string[]): Promise<PermissionSubject> {
  const id = `staff_${uid()}`;
  await db.user.create({
    data: { id, name: `Nume ${id}`, email: `${id}@exemplu.test`, emailVerified: true },
  });
  for (const key of roleKeys) {
    const role = await db.role.findUniqueOrThrow({ where: { key } });
    await db.userRole.create({ data: { userId: id, roleId: role.id } });
  }
  const subject = await new PermissionService(db).loadSubject(id);
  if (!subject) throw new Error("contul de test nu s-a creat");
  return subject;
}

/** Un rol personalizat scris DIRECT în bază (și cu permisiuni pe care serviciul le-ar refuza). */
export async function createRawRole(
  db: Db,
  permissionKeys: readonly string[],
  key = `custom-${uid()}`,
): Promise<{ id: string; key: string }> {
  const permissions = await db.permission.findMany({
    where: { key: { in: [...permissionKeys] } },
    select: { id: true },
  });
  const role = await db.role.create({
    data: {
      key,
      name: `Rol ${key}`,
      permissions: { create: permissions.map((p) => ({ permissionId: p.id })) },
    },
    select: { id: true, key: true },
  });
  return role;
}

export const roleIdOf = async (db: Db, key: string): Promise<string> =>
  (await db.role.findUniqueOrThrow({ where: { key }, select: { id: true } })).id;

export const roleKeysOf = async (db: Db, userId: string): Promise<string[]> =>
  (await db.userRole.findMany({ where: { userId }, select: { role: { select: { key: true } } } }))
    .map((link) => link.role.key)
    .sort();

/** O sesiune în bază și în cache, ca după o conectare. */
export async function openSession(
  db: Db,
  cache: MemorySessionCache,
  userId: string,
): Promise<string> {
  const token = randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + 3_600_000);
  await db.session.create({ data: { id: `s_${uid()}`, token, userId, expiresAt } });
  cache.entries.set(token, JSON.stringify({ session: { token, userId } }));
  const list = JSON.parse(cache.entries.get(`active-sessions-${userId}`) ?? "[]") as unknown[];
  list.push({ token, expiresAt: expiresAt.getTime() });
  cache.entries.set(`active-sessions-${userId}`, JSON.stringify(list));
  return token;
}
