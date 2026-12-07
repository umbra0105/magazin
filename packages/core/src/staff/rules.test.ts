import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, PERMISSION_KEYS, type PermissionKey } from "../rbac/catalog";
import type { PermissionSubject } from "../rbac/can";
import {
  canGrantRole,
  customRolePermissions,
  isCustomRolePermission,
  ownerOnlyPermissions,
  roleChangeRefusal,
  type RoleGrant,
} from "./rules";

const system = (key: string): RoleGrant => ({
  key,
  permissions: DEFAULT_ROLES.find((role) => role.key === key)?.permissions ?? [],
});

const person = (userId: string, ...roles: string[]): PermissionSubject => ({
  userId,
  email: `${userId}@exemplu.test`,
  roles,
  permissions: new Set(roles.flatMap((key) => [...system(key).permissions])),
});

const owner = person("o", "owner");
const admin = person("a", "admin");

describe("permisiunile «doar Owner», derivate din catalog", () => {
  it("sunt exact cele pe care niciun alt rol de sistem nu le are", () => {
    expect([...ownerOnlyPermissions()].sort()).toEqual(
      [
        "digital.configure",
        "email.configure",
        "integrations.write",
        "invoices.configure",
        "legal.publish",
        "payments.configure",
        "system.update",
      ].sort(),
    );
  });

  it("se calculează din rolurile primite, nu dintr-o listă scrisă de mână", () => {
    const reduced = [
      { key: "owner", permissions: ["admin.access", "orders.read", "audit.read"] },
      { key: "admin", permissions: ["admin.access", "orders.read"] },
    ] as const;
    expect([
      ...ownerOnlyPermissions(reduced, ["admin.access", "orders.read", "audit.read"]),
    ]).toEqual(["audit.read"]);
  });

  it("un rol personalizat nu poate avea users.manage, nicio permisiune doar-Owner și nimic din afara catalogului", () => {
    expect(isCustomRolePermission("users.manage")).toBe(false);
    for (const permission of ownerOnlyPermissions()) {
      expect(isCustomRolePermission(permission), permission).toBe(false);
    }
    expect(isCustomRolePermission("inexistenta.permisiune")).toBe(false);
    expect(isCustomRolePermission("orders.read")).toBe(true);
    expect(customRolePermissions()).toHaveLength(
      PERMISSION_KEYS.length - ownerOnlyPermissions().size - 1,
    );
  });
});

describe("regulile 1 și 2: ce rol se poate acorda", () => {
  it("doar un Owner acordă rolul Owner, chiar dacă rândurile de permisiuni ale rolului ar lipsi", () => {
    const emptyOwner: RoleGrant = { key: "owner", permissions: [] };
    expect(canGrantRole(owner, emptyOwner)).toBe(true);
    expect(canGrantRole(admin, emptyOwner)).toBe(false);
  });

  it("un rol se acordă doar dacă actorul are TOATE permisiunile lui", () => {
    expect(canGrantRole(admin, system("manager"))).toBe(true);
    expect(
      canGrantRole(admin, { key: "custom-x", permissions: ["orders.read", "legal.publish"] }),
    ).toBe(false);
    const limited: PermissionSubject = {
      ...admin,
      permissions: new Set([...admin.permissions].filter((p) => p !== "reports.financial")),
    };
    expect(canGrantRole(limited, system("accountant"))).toBe(false);
    expect(canGrantRole(limited, system("warehouse"))).toBe(true);
  });

  it("o permisiune obținută prin una mai largă contează ca deținută", () => {
    const writer: PermissionSubject = {
      userId: "w",
      email: "w@exemplu.test",
      roles: ["custom-w"],
      permissions: new Set<PermissionKey>(["admin.access", "products.write"]),
    };
    expect(canGrantRole(writer, { key: "c", permissions: ["products.content.write"] })).toBe(true);
  });
});

describe("regulile 2 și 3: ce cont se poate modifica", () => {
  const target = (userId: string, ...roles: string[]) => ({ userId, roles: roles.map(system) });

  it("nimeni nu își modifică propriile roluri, nici Owner-ul", () => {
    expect(roleChangeRefusal(owner, target("o", "owner"), [system("admin")])).toBe(
      "STAFF_SELF_CHANGE",
    );
    expect(roleChangeRefusal(admin, target("a", "admin"), [system("manager")])).toBe(
      "STAFF_SELF_CHANGE",
    );
  });

  it("un Admin nu atinge un cont Owner (nici măcar fără nicio schimbare)", () => {
    expect(roleChangeRefusal(admin, target("t", "owner"), [system("owner")])).toBe(
      "STAFF_OWNER_PROTECTED",
    );
    expect(roleChangeRefusal(admin, target("t", "owner"), [])).toBe("STAFF_OWNER_PROTECTED");
  });

  it("un Admin nu dă rolul Owner nimănui", () => {
    expect(roleChangeRefusal(admin, target("t", "manager"), [system("owner")])).toBe(
      "STAFF_OWNER_PROTECTED",
    );
    expect(
      roleChangeRefusal(admin, target("t", "manager"), [system("manager"), system("owner")]),
    ).toBe("STAFF_OWNER_PROTECTED");
  });

  it("nu se adaugă și nu se scoate un rol pe care actorul nu l-ar putea acorda", () => {
    const strong: RoleGrant = { key: "custom-s", permissions: ["system.update"] };
    expect(roleChangeRefusal(admin, target("t", "manager"), [strong])).toBe(
      "STAFF_ROLE_NOT_GRANTABLE",
    );
    expect(roleChangeRefusal(admin, { userId: "t", roles: [strong] }, [system("manager")])).toBe(
      "STAFF_ROLE_NOT_GRANTABLE",
    );
  });

  it("Owner poate orice asupra altcuiva; Admin asupra celorlalte roluri", () => {
    expect(roleChangeRefusal(owner, target("t", "owner"), [system("admin")])).toBeNull();
    expect(roleChangeRefusal(admin, target("t", "admin"), [])).toBeNull();
    expect(roleChangeRefusal(admin, target("t", "support"), [system("editor")])).toBeNull();
  });
});
