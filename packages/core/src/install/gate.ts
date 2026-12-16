/**
 * Poarta asistentului de instalare (Faza 18c). Se citește DIRECT din bază, fără cache, la fiecare cerere: o instalare
 * încheiată nu are voie să mai expună `/install` nicio secundă.
 *
 *  - `installed`: există indicatorul de finalizare, un Owner sau personal de administrare → asistentul nu există (404);
 *  - `open`: bază migrată și goală de conturi cu rol, sau încă nemigrată;
 *  - `unknown`: baza nu răspunde: se arată doar cerințele, nimic nu se poate scrie.
 */
import type { PrismaClient } from "@ecom/db";
import { ownerExists } from "../auth/create-admin";
import { OWNER_ROLE_KEY } from "../rbac/can";

export type InstallState = "installed" | "open" | "unknown";

export type InstallDb = Pick<PrismaClient, "setting" | "userRole" | "$queryRaw" | "$executeRaw">;

/** Există tabelele de care depinde poarta? (o bază nemigrată e o instalare nouă, nu o defecțiune). */
async function migrated(db: InstallDb): Promise<boolean> {
  const rows = await db.$queryRaw<{ ready: boolean }[]>`
    SELECT to_regclass('setting') IS NOT NULL AND to_regclass('user_role') IS NOT NULL AS ready`;
  return rows[0]?.ready === true;
}

/** Cineva cu un rol de administrare, altul decât Owner (clienții nu au roluri). */
async function staffExists(db: InstallDb): Promise<boolean> {
  return (await db.userRole.count({ where: { role: { key: { not: OWNER_ROLE_KEY } } } })) > 0;
}

export async function isInstalled(db: InstallDb): Promise<boolean> {
  const completed = await db.setting.findUnique({ where: { key: "install.completedAt" } });
  if (typeof completed?.value === "string" && completed.value !== "") return true;
  return (await ownerExists(db)) || (await staffExists(db));
}

export async function readInstallState(db: InstallDb): Promise<InstallState> {
  try {
    if (!(await migrated(db))) return "open";
    return (await isInstalled(db)) ? "installed" : "open";
  } catch {
    return "unknown";
  }
}
