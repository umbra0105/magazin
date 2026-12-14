import { describe, expect, it } from "vitest";
import {
  getSettingSchema,
  listSettingKeys,
  SECURITY_WRITE_MAX,
  type SettingKey,
} from "../settings/registry";
import {
  SECURITY_SCREEN_SECTIONS,
  formatSecurityValue,
  saveSecuritySettings,
  securityField,
  type SecurityScreenDeps,
} from "./security-settings";

const screenKeys: SettingKey[] = SECURITY_SCREEN_SECTIONS.flatMap((section) => [...section.keys]);
const defaults = () =>
  Object.fromEntries(
    screenKeys.map((key) => [key, getSettingSchema(key)!.parse(undefined) as unknown]),
  );

/** Formularul trimis de ecran când nu s-a schimbat nimic. */
const unchanged = (stored: Record<string, unknown>) =>
  Object.fromEntries(
    screenKeys.map((key) => [key, formatSecurityValue(securityField(key), stored[key])]),
  );

function deps(stored: Record<string, unknown> = defaults()) {
  const written: Array<[string, unknown]> = [];
  const service: SecurityScreenDeps = {
    read: async (key) => stored[key],
    write: async (key, value) => {
      written.push([key, value]);
    },
  };
  return { service, written, stored };
}

describe("câmpurile ecranului «Securitate»", () => {
  it("fiecare cheie auth.* și import.* din registru apare exact o dată", () => {
    const expected = listSettingKeys()
      .filter(({ group }) => group === "auth" || group === "import")
      .map(({ key }) => key)
      .sort();
    expect([...screenKeys].sort()).toEqual(expected);
    expect(new Set(screenKeys).size).toBe(screenKeys.length);
  });

  it("limitele vin din schema registrului, cu plafonul de scriere unde există", () => {
    expect(securityField("auth.trustedProxyHops")).toMatchObject({
      kind: "integer",
      min: 0,
      max: 5,
    });
    expect(securityField("auth.minPasswordLength")).toMatchObject({ min: 12, max: 128 });
    expect(securityField("auth.requireEmailVerification").kind).toBe("boolean");
    expect(securityField("auth.loginRatePerMinutePerIp").max).toBe(6000);
    expect(securityField("auth.loginIpMaxAttempts").max).toBe(1000);
    expect(securityField("import.maxUploadBytes")).toMatchObject({ kind: "megabytes", max: 50 });
  });

  it("nicio limită de încercări nu acceptă 0: minimul e cel puțin 1", () => {
    for (const key of screenKeys.filter((key) =>
      /Attempts|PerIp|PerHour|PerMinute|Threshold/.test(key),
    )) {
      expect(securityField(key).min, key).toBeGreaterThanOrEqual(1);
    }
  });

  it("valorile implicite sunt în limite (ecranul nu respinge o instalare nouă)", () => {
    for (const key of screenKeys) {
      const field = securityField(key);
      if (field.kind === "boolean") continue;
      const value = Number(formatSecurityValue(field, getSettingSchema(key)!.parse(undefined)));
      expect(value, key).toBeGreaterThanOrEqual(field.min);
      expect(value, key).toBeLessThanOrEqual(field.max);
    }
    expect(Object.keys(SECURITY_WRITE_MAX).length).toBeGreaterThan(0);
  });
});

describe("salvarea ecranului", () => {
  it("fără modificări nu scrie nimic", async () => {
    const { service, written, stored } = deps();
    expect(await saveSecuritySettings(service, unchanged(stored))).toEqual({
      ok: true,
      changed: 0,
    });
    expect(written).toEqual([]);
  });

  it("scrie doar ce s-a schimbat, cu tipul din registru", async () => {
    const { service, written, stored } = deps();
    const result = await saveSecuritySettings(service, {
      ...unchanged(stored),
      "auth.trustedProxyHops": " 1 ",
      "auth.requireEmailVerification": false,
      "import.maxUploadBytes": "12",
    });
    expect(result).toEqual({ ok: true, changed: 3 });
    expect(Object.fromEntries(written)).toEqual({
      "auth.trustedProxyHops": 1,
      "auth.requireEmailVerification": false,
      "import.maxUploadBytes": 12 * 1024 * 1024,
    });
  });

  it("un singur câmp greșit oprește tot și spune limitele", async () => {
    for (const bad of ["0", "-3", "2,5", "abc", "", "1e3", "101"]) {
      const { service, written, stored } = deps();
      const result = await saveSecuritySettings(service, {
        ...unchanged(stored),
        "auth.trustedProxyHops": "1",
        "auth.loginMaxAttempts": bad,
      });
      expect(result, bad).toEqual({
        ok: false,
        errors: { "auth.loginMaxAttempts": { min: 1, max: 100 } },
      });
      expect(written, bad).toEqual([]);
    }
  });

  it("peste plafonul de scriere e respins", async () => {
    const { service, written, stored } = deps();
    const result = await saveSecuritySettings(service, {
      ...unchanged(stored),
      "auth.loginRatePerMinutePerIp": "100000",
    });
    expect(result.ok).toBe(false);
    expect(written).toEqual([]);
  });

  it("chei necunoscute sau din alte grupuri sunt ignorate, un tip greșit e respins", async () => {
    const { service, written, stored } = deps();
    expect(
      await saveSecuritySettings(service, {
        ...unchanged(stored),
        "general.storeName": "altceva",
        "tax.standardRate": "1",
      }),
    ).toEqual({ ok: true, changed: 0 });
    const wrong = await saveSecuritySettings(service, {
      ...unchanged(stored),
      "auth.requireEmailVerification": "da",
    });
    expect(wrong.ok).toBe(false);
    expect(written).toEqual([]);
  });

  it("o valoare păstrată care nu e MB întreg nu se schimbă la o salvare fără atingere", async () => {
    const { service, written, stored } = deps({
      ...defaults(),
      "import.maxUploadBytes": 1_500_000,
    });
    expect(await saveSecuritySettings(service, unchanged(stored))).toEqual({
      ok: true,
      changed: 0,
    });
    expect(written).toEqual([]);
  });
});
