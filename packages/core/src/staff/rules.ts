import { DEFAULT_ROLES, PERMISSION_KEYS, type PermissionKey } from "../rbac/catalog";
import { OWNER_ROLE_KEY, can, type PermissionSubject } from "../rbac/can";

/**
 * Regulile anti-escaladare, ca funcții pure: nimeni nu dă mai mult decât are. Serviciile le aplică pe drepturile
 * recitite din bază; interfața le folosește doar ca să nu arate ce ar fi refuzat.
 */
export interface RoleGrant {
  key: string;
  permissions: readonly string[];
}

export type RoleChangeRefusal =
  "STAFF_SELF_CHANGE" | "STAFF_OWNER_PROTECTED" | "STAFF_ROLE_NOT_GRANTABLE";

/**
 * Permisiuni pe care, dintre rolurile de sistem, le are doar Owner, dar pe care Owner le poate da unui rol personalizat
 * (Faza 18a, decizia utilizatorului). Cine nu le are tot nu le poate acorda (`canGrantRole`).
 */
const OWNER_MAY_DELEGATE: ReadonlySet<string> = new Set(["settings.security.write"]);

/**
 * Permisiunile «doar Owner»: niciun alt rol de sistem nu le are și nu pot intra într-un rol personalizat. Se derivă din
 * catalog (mai puțin cele delegabile), nu se scriu de mână.
 */
export function ownerOnlyPermissions(
  roles: readonly RoleGrant[] = DEFAULT_ROLES,
  catalog: readonly string[] = PERMISSION_KEYS,
): ReadonlySet<string> {
  const others = new Set(
    roles.filter((role) => role.key !== OWNER_ROLE_KEY).flatMap((role) => role.permissions),
  );
  return new Set(
    catalog.filter((permission) => !others.has(permission) && !OWNER_MAY_DELEGATE.has(permission)),
  );
}

/** Ce poate conține un rol personalizat: din catalog, fără `users.manage` și fără permisiunile doar-Owner. */
export function isCustomRolePermission(permission: string): boolean {
  return (
    (PERMISSION_KEYS as readonly string[]).includes(permission) &&
    permission !== "users.manage" &&
    !ownerOnlyPermissions().has(permission)
  );
}

export function customRolePermissions(): string[] {
  return PERMISSION_KEYS.filter(isCustomRolePermission);
}

/** Actorul are permisiunea (Owner le are pe toate; contează și cele obținute printr-una mai largă). */
export function holdsPermission(actor: PermissionSubject, permission: string): boolean {
  return can(actor, permission as PermissionKey);
}

/**
 * Regulile 1 și 2. Rolul Owner dă totul prin cheia lui, nu prin rânduri, deci se verifică separat: doar un Owner îl
 * acordă. Orice alt rol cere ca actorul să aibă TOATE permisiunile lui.
 */
export function canGrantRole(actor: PermissionSubject, role: RoleGrant): boolean {
  if (role.key === OWNER_ROLE_KEY) return actor.roles.includes(OWNER_ROLE_KEY);
  return role.permissions.every((permission) => holdsPermission(actor, permission));
}

/**
 * Regulile 2 și 3, pentru trecerea unui cont de la rolurile lui la `next` (gol = retragerea accesului): nimeni nu își
 * modifică propriile roluri; un cont Owner îl atinge doar un Owner; nu se adaugă și nu se scoate un rol pe care actorul
 * nu l-ar putea acorda.
 */
export function roleChangeRefusal(
  actor: PermissionSubject,
  target: { userId: string; roles: readonly RoleGrant[] },
  next: readonly RoleGrant[],
): RoleChangeRefusal | null {
  if (actor.userId === target.userId) return "STAFF_SELF_CHANGE";
  const held = new Set(target.roles.map((role) => role.key));
  const wanted = new Set(next.map((role) => role.key));
  const added = next.filter((role) => !held.has(role.key));
  const removed = target.roles.filter((role) => !wanted.has(role.key));

  const touchesOwner =
    held.has(OWNER_ROLE_KEY) || added.some((role) => role.key === OWNER_ROLE_KEY);
  if (touchesOwner && !actor.roles.includes(OWNER_ROLE_KEY)) return "STAFF_OWNER_PROTECTED";

  return [...added, ...removed].every((role) => canGrantRole(actor, role))
    ? null
    : "STAFF_ROLE_NOT_GRANTABLE";
}
