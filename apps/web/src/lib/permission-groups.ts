import {
  PERMISSIONS,
  isCustomRolePermission,
  ownerOnlyPermissions,
  type PermissionKey,
} from "@ecom/core";

export interface PermissionItem {
  key: PermissionKey;
  description: string;
}

export interface PermissionGroup {
  /** Prefixul cheii (`orders`, `media` …); numele lui în română vine din mesaje. */
  area: string;
  permissions: PermissionItem[];
}

/**
 * De ce se poate sau nu pune o permisiune într-un rol personalizat: `always` e inclusă mereu, `owner` doar la Owner,
 * `system` doar în rolurile de sistem, `missing` o permisiune pe care actorul nu o are.
 */
export type PermissionState = "free" | "always" | "owner" | "system" | "missing";

/** Permisiunile date, grupate pe zone, în ordinea din catalog, cu descrierile din catalog. */
export function permissionGroups(keys: readonly string[]): PermissionGroup[] {
  const wanted = new Set(keys);
  const groups = new Map<string, PermissionItem[]>();
  for (const key of Object.keys(PERMISSIONS) as PermissionKey[]) {
    if (!wanted.has(key)) continue;
    const area = key.slice(0, key.indexOf("."));
    const items = groups.get(area) ?? [];
    items.push({ key, description: PERMISSIONS[key] });
    groups.set(area, items);
  }
  return [...groups].map(([area, permissions]) => ({ area, permissions }));
}

export function permissionState(
  permission: string,
  held: (permission: string) => boolean,
): PermissionState {
  if (permission === "admin.access") return "always";
  if (ownerOnlyPermissions().has(permission)) return "owner";
  if (!isCustomRolePermission(permission)) return "system";
  return held(permission) ? "free" : "missing";
}
