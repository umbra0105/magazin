import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, PERMISSION_KEYS } from "../rbac/catalog";

/** Decizia utilizatorului (Faza 16d): ciornele sunt ale lui Owner și Admin; «revizuit juridic» și publicarea doar ale lui Owner. */
const rolesWith = (permission: string): string[] =>
  DEFAULT_ROLES.filter((role) => (role.permissions as readonly string[]).includes(permission))
    .map((role) => role.key)
    .sort();

describe("permisiunile paginilor legale", () => {
  it("există cele trei", () => {
    for (const key of ["legal.read", "legal.write", "legal.publish"]) {
      expect(PERMISSION_KEYS, key).toContain(key);
    }
  });

  it("citirea și ciornele: doar Owner și Admin", () => {
    expect(rolesWith("legal.read")).toEqual(["admin", "owner"]);
    expect(rolesWith("legal.write")).toEqual(["admin", "owner"]);
  });

  it("«revizuit juridic» și publicarea: DOAR Owner", () => {
    expect(rolesWith("legal.publish")).toEqual(["owner"]);
  });
});
