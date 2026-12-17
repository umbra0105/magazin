/**
 * Starea sistemului în `Setting`, în cheile `system.*` (Faza 19, fără migrație de schemă): versiunea aplicației, modul sigur
 * al extensiilor, cursorul evenimentelor, istoricul actualizărilor, versiunea disponibilă și rezultatul integrității. Cheile
 * sunt de SISTEM: nu apar în ecrane, nu se scriu prin `AdminWrites`; le scriu doar modulele din acest folder (cu audit) și
 * jobul de extensii (cursorul).
 */
import type { z } from "zod";
import type { Prisma, PrismaClient } from "@ecom/db";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { settingGroups } from "../settings/registry";

export type SystemName = keyof typeof settingGroups.system;
export type SystemValue<N extends SystemName> = z.output<(typeof settingGroups.system)[N]>;

/** Ce îi trebuie scrierilor: setări, audit și blocarea de tranzacție. */
export type SystemDb = Pick<PrismaClient, "setting" | "auditLog" | "$executeRaw">;

/** O valoare ilizibilă (rând editat de mână) cade pe valoarea implicită: starea de sistem nu trebuie să oprească pornirea. */
function parseValue<N extends SystemName>(name: N, raw: unknown): SystemValue<N> {
  const schema = settingGroups.system[name] as z.ZodType;
  const parsed = schema.safeParse(raw ?? undefined);
  return (parsed.success ? parsed.data : schema.parse(undefined)) as SystemValue<N>;
}

export async function readSystemValue<N extends SystemName>(
  db: Pick<PrismaClient, "setting">,
  name: N,
): Promise<SystemValue<N>> {
  const row = await db.setting.findUnique({ where: { key: `system.${name}` } });
  return parseValue(name, row?.value);
}

/** Toate valorile, într-o singură interogare. */
export async function readSystemState(db: Pick<PrismaClient, "setting">): Promise<{
  [N in SystemName]: SystemValue<N>;
}> {
  const names = Object.keys(settingGroups.system) as SystemName[];
  const rows = await db.setting.findMany({
    where: { key: { in: names.map((name) => `system.${name}`) } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const entries = names.map((name) => [name, parseValue(name, byKey.get(`system.${name}`))]);
  return Object.fromEntries(entries) as { [N in SystemName]: SystemValue<N> };
}

export async function writeSystemValue(
  db: Pick<PrismaClient, "setting">,
  name: SystemName,
  value: unknown,
): Promise<void> {
  const key = `system.${name}`;
  const json = value as Prisma.InputJsonValue;
  await db.setting.upsert({
    where: { key },
    create: { key, group: "system", value: json },
    update: { value: json },
  });
}

/** O singură blocare pentru tot ce scrie starea de sistem; ține până la sfârșitul tranzacției. */
export async function lockSystem(db: Pick<PrismaClient, "$executeRaw">): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ecom:system'))`;
}

/** Audit al unei acțiuni a sistemului (actor «sistem») sau a unui utilizator. */
export async function recordSystemAudit(
  db: Pick<PrismaClient, "auditLog">,
  input: {
    subject?: PermissionSubject | undefined;
    action: string;
    entityId: string;
    before?: unknown;
    after?: unknown;
  },
): Promise<void> {
  await new AuditService(createPrismaAuditStore(db)).record({
    actorId: input.subject?.userId ?? null,
    actorLabel: input.subject?.email ?? "sistem",
    action: input.action,
    entity: "setting",
    entityId: input.entityId,
    before: input.before,
    after: input.after,
  });
}

/**
 * Modul sigur al extensiilor: la următoarea pornire magazinul rulează fără nicio extensie. Doar cine are
 * `settings.security.write` (Owner, sau un rol căruia i-a delegat-o); idempotent; starea și auditul în aceeași tranzacție.
 */
export async function setExtensionsSafeMode(
  db: SystemDb,
  subject: PermissionSubject,
  enabled: boolean,
): Promise<{ changed: boolean }> {
  assertCan(subject, "settings.security.write");
  await lockSystem(db);
  const current = await readSystemValue(db, "extensionsSafeMode");
  if (current === enabled) return { changed: false };
  await writeSystemValue(db, "extensionsSafeMode", enabled);
  await recordSystemAudit(db, {
    subject,
    action: "system.extensions_safe_mode",
    entityId: "system.extensionsSafeMode",
    before: { enabled: current },
    after: { enabled },
  });
  return { changed: true };
}
