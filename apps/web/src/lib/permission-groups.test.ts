import { PERMISSIONS, PERMISSION_KEYS, ownerOnlyPermissions } from "@ecom/core";
import { describe, expect, it } from "vitest";
import { getMessages } from "@/messages";
import { permissionGroups, permissionState } from "./permission-groups";

const areas = getMessages().admin.roles.areas as Record<string, string>;

describe("permisiunile grupate pe zone", () => {
  it("fiecare permisiune din catalog apare o singură dată, cu descrierea ei", () => {
    const groups = permissionGroups(PERMISSION_KEYS);
    const listed = groups.flatMap((group) => group.permissions);
    expect(listed.map((item) => item.key).sort()).toEqual([...PERMISSION_KEYS].sort());
    for (const item of listed) expect(item.description).toBe(PERMISSIONS[item.key]);
  });

  it("fiecare zonă are un nume în română", () => {
    for (const group of permissionGroups(PERMISSION_KEYS)) {
      expect(areas[group.area], group.area).toBeTruthy();
    }
  });

  it("starea unei permisiuni în selector: mereu inclusă, doar Owner, doar roluri de sistem, nedeținută sau liberă", () => {
    const held = new Set(["admin.access", "orders.read", "users.manage"]);
    const has = (permission: string) => held.has(permission);
    expect(permissionState("admin.access", has)).toBe("always");
    for (const permission of ownerOnlyPermissions()) {
      expect(permissionState(permission, has), permission).toBe("owner");
    }
    expect(permissionState("users.manage", has)).toBe("system");
    expect(permissionState("orders.write", has)).toBe("missing");
    expect(permissionState("orders.read", has)).toBe("free");
  });
});
