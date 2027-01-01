import { describe, expect, it } from "vitest";
import { getSettingSchema, isSystemSettingKey, listSettingKeys, settingGroups } from "./registry";

describe("cheile de sistem", () => {
  it("install.* și onboarding.* sunt chei de sistem; restul nu", () => {
    for (const key of [
      "install.completedAt",
      "install.demoData",
      "onboarding.hidden",
      "onboarding.appKeySavedAt",
    ]) {
      expect(isSystemSettingKey(key), key).toBe(true);
    }
    for (const key of ["general.storeName", "auth.trustedProxyHops", "onboardingx.hidden"]) {
      expect(isSystemSettingKey(key), key).toBe(false);
    }
  });

  it("system.* sunt chei de sistem (Faza 19): versiune, istoric, actualizare disponibilă, integritate", () => {
    const names = [
      "appVersion",
      "availableUpdate",
      "backup",
      "backupAlert",
      "driveAlert",
      "driveCopy",
      "integrity",
      "updateHistory",
    ];
    expect(Object.keys(settingGroups.system).sort()).toEqual(names);
    for (const name of names) expect(isSystemSettingKey(`system.${name}`), name).toBe(true);
    expect(isSystemSettingKey("systemx.appVersion")).toBe(false);
    expect(settingGroups.system.appVersion.parse(undefined)).toBe("");
    expect(settingGroups.system.updateHistory.parse(undefined)).toEqual([]);
    expect(settingGroups.system.availableUpdate.parse(undefined)).toBeNull();
    expect(settingGroups.system.integrity.parse(undefined)).toBeNull();
    expect(settingGroups.system.backup.parse(undefined)).toBeNull();
    expect(settingGroups.system.backupAlert.parse(undefined)).toBeNull();
    expect(settingGroups.system.driveCopy.parse(undefined)).toBeNull();
    expect(settingGroups.system.driveAlert.parse(undefined)).toBeNull();
  });

  it("checklistul «Primii pași» are exact cele două chei, cu valori implicite «nimic făcut»", () => {
    expect(Object.keys(settingGroups.onboarding).sort()).toEqual(["appKeySavedAt", "hidden"]);
    expect(settingGroups.onboarding.hidden.parse(undefined)).toBe(false);
    expect(settingGroups.onboarding.appKeySavedAt.parse(undefined)).toBe("");
  });
});

describe("registrul de setări", () => {
  it("fiecare cheie are o valoare implicită validă (parse(undefined) reușește)", () => {
    const keys = listSettingKeys();
    expect(keys.length).toBeGreaterThan(25);
    for (const { key } of keys) {
      const schema = getSettingSchema(key);
      expect(schema, key).toBeDefined();
      expect(schema?.safeParse(undefined).success, key).toBe(true);
    }
  });

  it("cheile sunt unice și au forma grup.nume", () => {
    const keys = listSettingKeys().map((k) => k.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const { key, group } of listSettingKeys()) {
      expect(key.startsWith(`${group}.`), key).toBe(true);
      expect(key.split(".")).toHaveLength(2);
    }
  });

  it("nu recunoaște chei inexistente sau prototipuri", () => {
    for (const key of [
      "nu.exista",
      "tax.nu_exista",
      "tax",
      "",
      "__proto__.x",
      "constructor.name",
    ]) {
      expect(getSettingSchema(key), key).toBeUndefined();
    }
  });

  it("valorile implicite fiscale și regionale ale pachetului", () => {
    expect(settingGroups.tax.standardRate.parse(undefined)).toBe(21);
    expect(settingGroups.regional.allowedCountries.parse(undefined)).toEqual(["RO"]);
    expect(settingGroups.regional.currency.parse(undefined)).toBe("RON");
    expect(settingGroups.regional.locale.parse(undefined)).toBe("ro-RO");
    expect(settingGroups.regional.timezone.parse(undefined)).toBe("Europe/Bucharest");
    expect(settingGroups.inventory.manageStock.parse(undefined)).toBe(true);
    expect(settingGroups.inventory.reservationMinutes.parse(undefined)).toBe(15);
    expect(settingGroups.monitoring.sentryDsn.parse(undefined)).toBe("");
  });

  describe("importul de imagini din adrese (securitate)", () => {
    const hosts = settingGroups.imageImport.allowedHosts;

    it("implicit lista de domenii permise e goală (nimic nu se descarcă)", () => {
      expect(hosts.parse(undefined)).toEqual([]);
    });

    it("numele se normalizează (litere mici, fără punct final, punycode)", () => {
      expect(hosts.parse(["PiscineShop.RO", "cdn.piscineshop.ro."])).toEqual([
        "piscineshop.ro",
        "cdn.piscineshop.ro",
      ]);
      expect(hosts.parse(["piscine.ro", "picină.ro"])[1]).toBe("xn--picin-vwa.ro");
    });

    it.each([
      ["IP v4", "10.0.0.5"],
      ["IP v6", "[::1]"],
      ["cu port", "piscineshop.ro:8443"],
      ["cu schemă", "https://piscineshop.ro"],
      ["cu cale", "piscineshop.ro/poze"],
      ["wildcard", "*.piscineshop.ro"],
      ["cu utilizator", "user@piscineshop.ro"],
      ["o singură etichetă", "localhost"],
      ["cu spații", "piscine shop.ro"],
      ["gol", ""],
    ])("refuză %s", (_name, value) => {
      expect(hosts.safeParse([value]).success).toBe(false);
    });

    it("cel mult 50 de domenii; limitele numerice au plafoane", () => {
      expect(hosts.safeParse(Array.from({ length: 51 }, (_, i) => `d${i}.ro`)).success).toBe(false);
      const g = settingGroups.imageImport;
      expect(g.maxRedirects.safeParse(4).success).toBe(false);
      expect(g.maxImagesPerProduct.safeParse(31).success).toBe(false);
      expect(g.concurrency.safeParse(11).success).toBe(false);
      expect(g.maxDownloadBytes.safeParse(51 * 1024 * 1024).success).toBe(false);
      expect(g.totalTimeoutSeconds.safeParse(121).success).toBe(false);
    });
  });

  describe("validări", () => {
    const ok = (key: string, value: unknown) => getSettingSchema(key)?.safeParse(value).success;

    it("TVA: 0, zecimale și 100 sunt valide; negativ, peste 100, text și NaN nu", () => {
      for (const value of [0, 5.5, 19, 21, 100])
        expect(ok("tax.standardRate", value), String(value)).toBe(true);
      for (const value of [-1, 100.01, "21", Number.NaN, null]) {
        expect(ok("tax.standardRate", value), String(value)).toBe(false);
      }
    });

    it("țări: coduri de 2 litere, cel puțin una; monedă de 3 litere", () => {
      expect(ok("regional.allowedCountries", ["RO", "HU"])).toBe(true);
      expect(ok("regional.allowedCountries", [])).toBe(false);
      expect(ok("regional.allowedCountries", ["ROU"])).toBe(false);
      expect(ok("regional.currency", "EUR")).toBe(true);
      expect(ok("regional.currency", "LEI")).toBe(true);
      expect(ok("regional.currency", "RO")).toBe(false);
    });

    it("rezervare stoc: minute întregi ≥ 1", () => {
      expect(ok("inventory.reservationMinutes", 30)).toBe(true);
      for (const value of [0, -5, 1.5, "15"]) {
        expect(ok("inventory.reservationMinutes", value), String(value)).toBe(false);
      }
    });

    it("stoc (Faza 5): valorile implicite din decizii", () => {
      const inv = settingGroups.inventory;
      expect(inv.transferReservationWorkdays.parse(undefined)).toBe(3);
      expect(inv.defaultLeadTimeDays.parse(undefined)).toBe(14);
      expect(inv.lowStockSteps.parse(undefined)).toBe(2);
      expect(inv.snapshotSafetyWindowMinutes.parse(undefined)).toBe(30);
      // mini-faza Oblio: alerta după 2 ore fără citire, citire la 15 minute
      expect(inv.snapshotStaleHours.parse(undefined)).toBe(2);
      expect(inv.oblioSyncMinutes.parse(undefined)).toBe(15);
      expect(inv.oblioReadManagements.parse(undefined)).toEqual([]);
      expect(inv.oblioDischargeManagement.parse(undefined)).toEqual([]);
      expect(inv.backInStockRetentionDays.parse(undefined)).toBe(90);
      expect(inv.backInStockMaxPerEmail.parse(undefined)).toBe(10);
      expect(inv.backInStockMaxPerVariant.parse(undefined)).toBe(1000);
    });

    it("stoc (Faza 5): întregi în limite", () => {
      const cases: Array<[string, number[], unknown[]]> = [
        ["inventory.transferReservationWorkdays", [1, 3, 30], [0, 31, 2.5, "3"]],
        ["inventory.defaultLeadTimeDays", [0, 14, 365], [-1, 366, 1.5, "14"]],
        ["inventory.lowStockSteps", [0, 2, 1000], [-1, 1001, 0.5, "2"]],
        ["inventory.snapshotSafetyWindowMinutes", [0, 30, 1440], [-1, 1441, 1.5]],
        ["inventory.snapshotStaleHours", [1, 24, 720], [0, 721, 1.5]],
        ["inventory.oblioSyncMinutes", [5, 15, 1440], [4, 1441, 7.5, "15"]],
        ["inventory.backInStockRetentionDays", [1, 90, 365], [0, 366, 1.5]],
        ["inventory.backInStockMaxPerEmail", [1, 10, 100], [0, 101, 1.5, "10"]],
        ["inventory.backInStockMaxPerVariant", [1, 1000, 100000], [0, 100001, 1.5, "1000"]],
      ];
      for (const [key, good, bad] of cases) {
        for (const value of good) expect(ok(key, value), `${key}=${value}`).toBe(true);
        for (const value of bad) expect(ok(key, value), `${key}=${String(value)}`).toBe(false);
      }
    });

    it("gestiunile Oblio citite: perechi cu nume nevid, cel mult 20; descărcarea, una", () => {
      const one = { workStation: "Sediu", management: "Magazin" };
      const many = (n: number) =>
        Array.from({ length: n }, (_, i) => ({ workStation: "", management: `G${i}` }));
      for (const value of [[], [one], many(20)]) {
        expect(ok("inventory.oblioReadManagements", value), JSON.stringify(value)).toBe(true);
      }
      const bad: unknown[] = [[{ workStation: "", management: " " }], ["Magazin"], many(21)];
      for (const value of bad) {
        expect(ok("inventory.oblioReadManagements", value), JSON.stringify(value)).toBe(false);
      }
      expect(ok("inventory.oblioDischargeManagement", [one])).toBe(true);
      expect(ok("inventory.oblioDischargeManagement", [one, one])).toBe(false);
    });

    it("DSN Sentry: gol sau URL http(s); nimic altceva", () => {
      for (const value of [
        "",
        "https://key@o1.ingest.sentry.io/1",
        "http://abc@localhost:9999/1",
      ]) {
        expect(ok("monitoring.sentryDsn", value), value).toBe(true);
      }
      for (const value of [
        "javascript:alert(1)",
        "ftp://x",
        "nu e url",
        "https://a b",
        "data:text/html,x",
      ]) {
        expect(ok("monitoring.sentryDsn", value), value).toBe(false);
      }
    });

    it("adresa firmei cere toate câmpurile și o țară de 2 litere", () => {
      const address = {
        street: "Str. X 1",
        city: "București",
        county: "B",
        postalCode: "010101",
        country: "RO",
      };
      expect(ok("company.address", address)).toBe(true);
      expect(ok("company.address", { ...address, country: "ROM" })).toBe(false);
      expect(ok("company.address", { street: "x" })).toBe(false);
    });
  });

  describe("newsletter și coș abandonat (Faza 17c)", () => {
    it("valorile implicite ale newsletterului", () => {
      expect(settingGroups.newsletter.confirmationDays.parse(undefined)).toBe(7);
      expect(settingGroups.newsletter.confirmationResendHours.parse(undefined)).toBe(24);
      expect(settingGroups.newsletter.welcomeEnabled.parse(undefined)).toBe(true);
      expect(settingGroups.newsletter.welcomePercentBps.parse(undefined)).toBe(1000);
      expect(settingGroups.newsletter.welcomeValidityDays.parse(undefined)).toBe(30);
      expect(settingGroups.newsletter.welcomeMinSubtotalMinor.parse(undefined)).toBeNull();
    });

    it("limitele newsletterului au margini", () => {
      const days = settingGroups.newsletter.confirmationDays;
      expect(days.safeParse(0).success).toBe(false);
      expect(days.safeParse(31).success).toBe(false);
      expect(days.safeParse(1.5).success).toBe(false);
      const percent = settingGroups.newsletter.welcomePercentBps;
      expect(percent.safeParse(0).success).toBe(false);
      expect(percent.safeParse(10_001).success).toBe(false);
      expect(percent.safeParse(500).success).toBe(true);
      expect(settingGroups.newsletter.welcomeMinSubtotalMinor.safeParse(-1).success).toBe(false);
      expect(settingGroups.newsletter.welcomeMinSubtotalMinor.safeParse(25_000).success).toBe(true);
      expect(settingGroups.newsletter.signupPerIpPerHour.safeParse(0).success).toBe(false);
      expect(settingGroups.newsletter.signupPerEmailPerDay.safeParse(0).success).toBe(false);
    });

    it("coșul abandonat: pașii implicit 60, 1440 și 4320 de minute; exact trei, strict crescători", () => {
      const steps = settingGroups.abandonedCart.stepsMinutes;
      expect(steps.parse(undefined)).toEqual([60, 1440, 4320]);
      expect(steps.safeParse([1, 2, 3]).success).toBe(true);
      expect(steps.safeParse([60, 1440]).success).toBe(false);
      expect(steps.safeParse([60, 1440, 4320, 9000]).success).toBe(false);
      expect(steps.safeParse([60, 60, 4320]).success).toBe(false);
      expect(steps.safeParse([1440, 60, 4320]).success).toBe(false);
      expect(steps.safeParse([0, 60, 120]).success).toBe(false);
      expect(steps.safeParse([60.5, 120, 180]).success).toBe(false);
    });

    it("coșul abandonat: vechimea maximă și pauza dintre serii au margini", () => {
      expect(settingGroups.abandonedCart.maxCartAgeDays.parse(undefined)).toBe(14);
      expect(settingGroups.abandonedCart.minDaysBetweenSeries.parse(undefined)).toBe(7);
      expect(settingGroups.abandonedCart.maxCartAgeDays.safeParse(0).success).toBe(false);
      expect(settingGroups.abandonedCart.minDaysBetweenSeries.safeParse(0).success).toBe(false);
      expect(settingGroups.abandonedCart.minDaysBetweenSeries.safeParse(366).success).toBe(false);
    });
  });

  describe("feed Merchant și analytics (Faza 17d)", () => {
    it("valorile implicite ale feed-ului: plafon prudent, cache scurt, fără produse digitale", () => {
      expect(settingGroups.feed.maxPriceMinor.parse(undefined)).toBe(5_000_000);
      expect(settingGroups.feed.cacheMinutes.parse(undefined)).toBe(15);
      expect(settingGroups.feed.includeDigital.parse(undefined)).toBe(false);
    });

    it("plafonul și cache-ul au margini; sumele sunt numere întregi în bani", () => {
      const cap = settingGroups.feed.maxPriceMinor;
      expect(cap.safeParse(0).success).toBe(false);
      expect(cap.safeParse(-1).success).toBe(false);
      expect(cap.safeParse(100.5).success).toBe(false);
      expect(cap.safeParse(1_000_000_001).success).toBe(false);
      expect(cap.safeParse(100).success).toBe(true);
      expect(cap.safeParse(1_000_000_000).success).toBe(true);
      const ttl = settingGroups.feed.cacheMinutes;
      expect(ttl.safeParse(0).success).toBe(false);
      expect(ttl.safeParse(1_441).success).toBe(false);
      expect(ttl.safeParse(1.5).success).toBe(false);
      expect(ttl.safeParse(1).success).toBe(true);
      expect(ttl.safeParse(1_440).success).toBe(true);
    });

    it("ID-ul de măsurare GA4: gol implicit; doar forma G-XXXXXXXXXX (intră într-un script, deci nimic altceva)", () => {
      const id = settingGroups.analytics.measurementId;
      expect(id.parse(undefined)).toBeNull();
      expect(id.safeParse("G-ABC123DEF4").success).toBe(true);
      expect(id.safeParse(null).success).toBe(true);
      for (const bad of [
        "",
        "G-",
        "g-abc123def4",
        "UA-12345-1",
        "G-ABC 123",
        'G-ABC123DEF4"><script>',
        "G-ABC123DEF4&x=1",
        " G-ABC123DEF4",
        "G-ABCDEFGHIJKLMNOPQ",
        "GTM-ABC123",
      ]) {
        expect(id.safeParse(bad).success, bad).toBe(false);
      }
    });
  });
});
