import { PERMISSION_KEYS, holdsPermission, type PermissionSubject } from "@ecom/core";
import type { SelectorGroup } from "@/components/admin/staff/role-editor";
import { getMessages } from "@/messages";
import { permissionGroups, permissionState } from "./permission-groups";

const areaName = (area: string): string =>
  (getMessages().admin.roles.areas as Record<string, string>)[area] ?? area;

/** Grupele cu numele lor în română, pentru lista doar de citit. */
export const namedPermissionGroups = (keys: readonly string[]) =>
  permissionGroups(keys).map((group) => ({ ...group, label: areaName(group.area) }));

/** Toate permisiunile din catalog, cu starea fiecăreia pentru cel care editează. */
export function selectorGroups(actor: PermissionSubject): SelectorGroup[] {
  return namedPermissionGroups(PERMISSION_KEYS).map((group) => ({
    area: group.area,
    label: group.label,
    permissions: group.permissions.map((permission) => ({
      ...permission,
      state: permissionState(permission.key, (key) => holdsPermission(actor, key)),
    })),
  }));
}
