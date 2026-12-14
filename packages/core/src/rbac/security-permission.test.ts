import { describe, expect, it } from "vitest";
import { isSecuritySettingKey, listSettingKeys } from "../settings/registry";
import {
  canGrantRole,
  isCustomRolePermission,
  ownerOnlyPermissions,
  roleChangeRefusal,
} from "../staff/rules";
import { can, type PermissionSubject } from "./can";
import { DEFAULT_ROLES, PERMISSION_KEYS, type PermissionKey } from "./catalog";

/** Permisiunea separată pentru setările de securitate (Faza 18a, C-41). */
const PERMISSION = "settings.security.write";

const person = (
  id: string,
  role: string,
  permissions: readonly string[] = DEFAULT_ROLES.find((r) => r.key === role)?.permissions ?? [],
): PermissionSubject => ({
  userId: id,
  email: `${id}@exemplu.test`,
  roles: [role],
  permissions: new Set(permissions),
});

describe("settings.security.write", () => {
  it("există în catalog și, dintre rolurile de sistem, o are implicit doar Owner", () => {
    expect(PERMISSION_KEYS).toContain(PERMISSION);
    expect(
      DEFAULT_ROLES.filter((role) => (role.permissions as readonly string[]).includes(PERMISSION))
        .map((role) => role.key)
        .sort(),
    ).toEqual(["owner"]);
    expect(can(person("a", "admin"), PERMISSION as PermissionKey)).toBe(false);
  });

  it("un rol personalizat o poate primi, dar numai Owner o poate acorda", () => {
    expect(isCustomRolePermission(PERMISSION)).toBe(true);
    expect(ownerOnlyPermissions().has(PERMISSION)).toBe(false);
    const custom = { key: "custom-x", permissions: ["admin.access", PERMISSION] };
    expect(canGrantRole(person("o", "owner"), custom)).toBe(true);
    // Admin are users.manage, dar nu permisiunea: nu o poate da nimănui (nici lui)
    expect(canGrantRole(person("a", "admin"), custom)).toBe(false);
    expect(roleChangeRefusal(person("a", "admin"), { userId: "u", roles: [] }, [custom])).toBe(
      "STAFF_ROLE_NOT_GRANTABLE",
    );
    expect(roleChangeRefusal(person("a", "admin"), { userId: "u", roles: [custom] }, [])).toBe(
      "STAFF_ROLE_NOT_GRANTABLE",
    );
  });

  it("celelalte permisiuni doar-Owner rămân de neacordat în roluri personalizate", () => {
    for (const permission of [
      "system.update",
      "integrations.write",
      "payments.configure",
      "legal.publish",
    ]) {
      expect(isCustomRolePermission(permission), permission).toBe(false);
    }
  });
});

describe("cheile de securitate din registru", () => {
  const keys = listSettingKeys().map(({ key }) => key);

  it("sunt toate cheile auth.*, import.*, imageImport.* și monitoring.*", () => {
    const expected = keys.filter((key) => /^(auth|import|imageImport|monitoring)\./.test(key));
    expect(expected.length).toBeGreaterThan(50);
    expect(keys.filter(isSecuritySettingKey)).toEqual(expected);
  });

  it("cheile cerute de prompt intră; setările obișnuite nu", () => {
    for (const key of [
      "auth.trustedProxyHops",
      "auth.loginRatePerMinutePerIp",
      "import.stepMaxAttempts",
      "imageImport.allowedHosts",
      "monitoring.sentryDsn",
    ]) {
      expect(isSecuritySettingKey(key), key).toBe(true);
    }
    for (const key of ["general.storeName", "tax.standardRate", "authx.a", "auth"]) {
      expect(isSecuritySettingKey(key), key).toBe(false);
    }
  });
});
