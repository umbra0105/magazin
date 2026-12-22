import { isAdminSessionExpired } from "../auth/session-policy";
import { hasAdminAccess, type PermissionSubject } from "./can";
import type { PermissionService } from "./permission-service";

export type SubjectResolution =
  | { status: "ok"; subject: PermissionSubject }
  | { status: "no-session" }
  | { status: "admin-session-expired" }
  /** 2FA e obligatorie și contul de admin nu o are: poate doar să o configureze (nu e «ok», deci nimic nu se execută). */
  | { status: "two-factor-setup-required"; subject: PermissionSubject };

export interface ResolveSubjectDeps {
  permissions: Pick<PermissionService, "loadSubject">;
  adminSessionHours: number;
  now?: Date;
  /** Întrebat doar pentru conturile de administrare: comutatorul e pornit și contul nu are 2FA activă? */
  twoFactorSetupPending?: (userId: string) => Promise<boolean>;
}

/**
 * Din sesiune în utilizator cu permisiuni. O sesiune a unui cont cu acces în admin, mai veche decât
 * `adminSessionHours`, e refuzată (`admin-session-expired`): layout-ul face redirect la
 * autentificare, iar `withPermission` o tratează ca neautentificat. Clienții nu sunt afectați.
 */
export async function resolveSubject(
  deps: ResolveSubjectDeps,
  session: { userId: string; createdAt: Date } | null,
): Promise<SubjectResolution> {
  if (!session) return { status: "no-session" };
  const subject = await deps.permissions.loadSubject(session.userId);
  if (!subject) return { status: "no-session" };
  if (!hasAdminAccess(subject)) return { status: "ok", subject };
  if (isAdminSessionExpired(session.createdAt, deps.adminSessionHours, deps.now)) {
    return { status: "admin-session-expired" };
  }
  if (await deps.twoFactorSetupPending?.(session.userId)) {
    return { status: "two-factor-setup-required", subject };
  }
  return { status: "ok", subject };
}
