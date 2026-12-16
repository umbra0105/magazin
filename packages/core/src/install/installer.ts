import type { PermissionSubject } from "../rbac/can";

/** Actorul din jurnal cât nu există niciun cont. */
export const INSTALLER_ACTOR = { id: null, label: "installer" } as const;

/**
 * Subiectul cu care asistentul cheamă serviciile care cer o permisiune (catalog, pagini legale). Rolul `installer` nu există
 * în bază: subiectul trăiește doar în memorie, după poartă și codul de instalare.
 */
export const INSTALLER_SUBJECT: PermissionSubject = {
  userId: "installer",
  email: "installer",
  roles: ["installer"],
  permissions: new Set(["admin.access", "products.write", "legal.write"]),
};
