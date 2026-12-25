import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createDbClient, getDb, type PrismaClient } from "@ecom/db";
import { ForbiddenError, ValidationError } from "@ecom/shared";
import { createAdminWrites } from "../admin/admin-writes";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { MemoryCounterStore } from "../auth/counter-store";
import { BrandingService } from "../branding/branding-service";
import { createPrismaBrandingStore } from "../branding/prisma-store";
import { FeatureFlagService } from "../features/feature-flag-service";
import { createPrismaFeatureFlagStore } from "../features/prisma-store";
import { IntegrationService } from "../integrations/integration-service";
import { createPrismaIntegrationStore } from "../integrations/prisma-store";
import { runBaseSeed } from "../seed/base-seed";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { createFakeCache } from "../test-utils/fake-cache";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { LegalService } from "../legal/legal-service";
import { emptyLegalFacts } from "../test-utils/legal-facts";
import { createDefaultMenus, generateLegalDrafts } from "./content";
import { INSTALL_SESSION_TTL_SECONDS, type InstallCodeConfig } from "./code";
import { readInstallState } from "./gate";
import type { Requirement } from "./requirements";
import { INSTALL_STEPS } from "./steps";
import {
  InstallClosedError,
  InstallSessionError,
  InstallStepError,
  createInstallWizard,
} from "./wizard";

const db = getDb();
const APP_KEY = randomBytes(32).toString("base64");
const CODE = "cod-de-instalare-de-proba-0123456789";
const APP_URL = "http://localhost:3100";
const PASSWORD = randomBytes(18).toString("base64url");

interface Options {
  code?: InstallCodeConfig;
  production?: boolean;
  requirements?: Requirement[];
}

function wizardOn(tx: TestTx, options: Options = {}) {
  const client = tx as unknown as PrismaClient;
  const { cache } = createFakeCache();
  const settings = new SettingsService(createPrismaSettingsStore(client), cache);
  const audit = new AuditService(createPrismaAuditStore(client));
  const branding = new BrandingService(createPrismaBrandingStore(client), cache);
  const writes = createAdminWrites({
    audit,
    settings,
    branding,
    flags: new FeatureFlagService(createPrismaFeatureFlagStore(client), cache),
    integrations: new IntegrationService(createPrismaIntegrationStore(client), APP_KEY),
  });
  const clock = { now: Date.now() };
  const uploads: string[] = [];
  const demoRuns: number[] = [];
  const kitRuns: unknown[] = [];
  const legal = new LegalService({ db: client, audit, facts: async () => emptyLegalFacts() });
  const wizard = createInstallWizard({
    audit,
    media: {
      upload: async (command) => {
        uploads.push(command.originalName);
        // stocarea locală dă adresa completă: pe http (probe, dezvoltare) tema o acceptă doar ca o cale
        return { id: "m1", url: `${APP_URL}/storage/public/media/x/original.png` } as never;
      },
    },
    content: {
      legalDrafts: () => generateLegalDrafts(legal),
      menus: () => createDefaultMenus(client, audit),
      demo: async () => demoRuns.push(1),
      kit: async (choice) => void kitRuns.push(choice),
    },
    db: client,
    transaction: (fn) => fn(client),
    writes,
    settings,
    branding,
    counters: new MemoryCounterStore(() => clock.now),
    appKey: APP_KEY,
    appUrl: APP_URL,
    code: options.code ?? { status: "ok", code: CODE },
    production: options.production ?? true,
    now: () => clock.now,
    requirements: async () => options.requirements ?? [{ id: "database", level: "ok" }],
  });
  return { wizard, writes, settings, branding, clock, uploads, demoRuns, kitRuns };
}

/** O instalare nouă: datele de bază, fără niciun utilizator cu rol și fără chei de instalare. */
async function fresh<T>(fn: (tx: TestTx) => Promise<T>): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    await tx.userRole.deleteMany();
    await tx.setting.deleteMany({ where: { key: { startsWith: "install." } } });
    return fn(tx);
  });
}

async function staffMember(tx: TestTx, roleKey: string): Promise<void> {
  const id = randomBytes(16).toString("hex");
  const role = await tx.role.findUniqueOrThrow({ where: { key: roleKey } });
  await tx.user.create({ data: { id, name: "Om", email: `${id}@test.invalid` } });
  await tx.userRole.create({ data: { userId: id, roleId: role.id } });
}

const COMPANY = {
  legalName: "Firma de Probă SRL",
  vatId: "RO123",
  tradeRegisterNo: "J1/2/2000",
  isVatPayer: true,
  phone: "0700000000",
  email: "Firma@Test.invalid",
  street: "Strada 1",
  city: "Alba Iulia",
  county: "Alba",
  postalCode: "510000",
  country: "ro",
  iban: "RO49AAAA1B31007593840000",
  bankName: "Banca",
};

const STORE = {
  storeName: "Magazinul Nou",
  timezone: "Europe/Bucharest",
  taxRate: "21",
  countries: "RO",
};

async function tokenOf(wizard: ReturnType<typeof wizardOn>["wizard"]): Promise<string> {
  const result = await wizard.enterCode(CODE, "203.0.113.5");
  if (!result.ok) throw new Error("codul de probă a fost refuzat");
  return result.token;
}

/** Parcurge toți pașii de dinaintea finalizării. */
async function walk(wizard: ReturnType<typeof wizardOn>["wizard"], token: string): Promise<void> {
  await wizard.confirmRequirements(token);
  await wizard.saveStore(token, STORE);
  await wizard.saveCompany(token, COMPANY);
  await wizard.saveAppearance(token, { preset: "bold", accent: "#0f766e" });
  await wizard.runStep(token, "email", async () => undefined);
  await wizard.saveContent(token, { legalDrafts: false, menus: false, demo: false });
}

const owner = (suffix = "a") => ({
  name: "Administrator",
  email: `owner-${suffix}@test.invalid`,
  password: PASSWORD,
  passwordConfirm: PASSWORD,
});

const auditText = async (tx: TestTx, since: Date): Promise<string> =>
  JSON.stringify(await tx.auditLog.findMany({ where: { createdAt: { gte: since } } }));

/** Toate acțiunile asistentului, ca să verificăm că fiecare în parte e închisă. */
const actions = (wizard: ReturnType<typeof wizardOn>["wizard"], token: string) => ({
  view: () => wizard.view(token),
  enterCode: () => wizard.enterCode(CODE, "203.0.113.5"),
  confirmRequirements: () => wizard.confirmRequirements(token),
  saveStore: () => wizard.saveStore(token, STORE),
  saveCompany: () => wizard.saveCompany(token, COMPANY),
  saveAppearance: () => wizard.saveAppearance(token, { preset: "bold", accent: "#0f766e" }),
  runStep: () => wizard.runStep(token, "email", async () => undefined),
  assertStep: () => wizard.assertStep(token, "email"),
  previewAppearance: () => wizard.previewAppearance(token, { preset: "bold", accent: "#0f766e" }),
  uploadImage: () => wizard.uploadImage(token, Buffer.from("x"), "a.png"),
  saveContent: () => wizard.saveContent(token, { legalDrafts: true, menus: true, demo: true }),
  finalize: () => wizard.finalize(token, owner()),
});

afterAll(async () => {
  await db.$disconnect();
});

describe("poarta instalării (404 după instalare)", () => {
  it("o bază migrată, fără conturi cu rol și fără indicator, e o instalare nouă; un client obișnuit nu o închide", async () => {
    await fresh(async (tx) => {
      await tx.user.create({ data: { id: "client-x", name: "C", email: "c@test.invalid" } });
      expect(await readInstallState(tx as unknown as PrismaClient)).toBe("open");
    });
  });

  it.each([
    [
      "indicatorul «instalare încheiată»",
      (tx: TestTx) =>
        tx.setting.create({
          data: { key: "install.completedAt", group: "install", value: new Date().toISOString() },
        }),
    ],
    ["un Owner", (tx: TestTx) => staffMember(tx, "owner")],
    ["un om de administrare fără rolul Owner", (tx: TestTx) => staffMember(tx, "admin")],
  ])("%s închide pagina și FIECARE acțiune", async (_label, close) => {
    await fresh(async (tx) => {
      const { wizard } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await close(tx);
      expect(await readInstallState(tx as unknown as PrismaClient)).toBe("installed");
      for (const [name, action] of Object.entries(actions(wizard, token))) {
        await expect(action(), name).rejects.toBeInstanceOf(InstallClosedError);
      }
    });
  });

  it("o bază la care nu se ajunge dă «necunoscut», fără eroare de bază spre afară", async () => {
    const url = process.env["DATABASE_URL"];
    process.env["DATABASE_URL"] = "postgresql://x:y@127.0.0.1:1/nimic";
    const dead = createDbClient();
    process.env["DATABASE_URL"] = url;
    expect(await readInstallState(dead)).toBe("unknown");
    await dead.$disconnect();
  });
});

describe("codul de instalare în asistent", () => {
  it("un cod greșit nu dă token; fără token nicio acțiune nu trece", async () => {
    await fresh(async (tx) => {
      const { wizard } = wizardOn(tx);
      expect(await wizard.enterCode("gresit-gresit-gresit-gresit", "203.0.113.5")).toEqual({
        ok: false,
      });
      for (const [name, action] of Object.entries(actions(wizard, "1.2.fals"))) {
        if (name === "view" || name === "enterCode") continue;
        await expect(action(), name).rejects.toBeInstanceOf(InstallSessionError);
      }
      expect(await tx.userRole.count()).toBe(0);
      expect((await wizard.view(undefined)).stage).toBe("code");
    });
  });

  it("tokenul expiră", async () => {
    await fresh(async (tx) => {
      const { wizard, clock } = wizardOn(tx);
      const token = await tokenOf(wizard);
      clock.now += INSTALL_SESSION_TTL_SECONDS * 1000;
      await expect(wizard.confirmRequirements(token)).rejects.toBeInstanceOf(InstallSessionError);
    });
  });

  it.each([{ status: "absent" } as const, { status: "invalid" } as const])(
    "în producție, cu codul $status, asistentul nu se deschide",
    async (code) => {
      await fresh(async (tx) => {
        const { wizard } = wizardOn(tx, { code });
        expect((await wizard.view(undefined)).stage).toBe("missing-code");
        await expect(wizard.enterCode("", null)).rejects.toBeInstanceOf(InstallClosedError);
        await expect(wizard.confirmRequirements("")).rejects.toBeInstanceOf(InstallClosedError);
      });
    },
  );

  it("în dezvoltare, fără cod, pasul se sare", async () => {
    await fresh(async (tx) => {
      const { wizard } = wizardOn(tx, { code: { status: "absent" }, production: false });
      expect((await wizard.view(undefined)).stage).toBe("steps");
      await expect(wizard.confirmRequirements(undefined)).resolves.toMatchObject({ ok: true });
    });
  });

  it("codul nu apare în răspunsuri, în erori, în audit sau în setări", async () => {
    await fresh(async (tx) => {
      const since = new Date(Date.now() - 1000);
      const { wizard } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await walk(wizard, token);
      const seen = [JSON.stringify(await wizard.view(token)), token];
      seen.push(JSON.stringify(await wizard.finalize(token, owner())));
      seen.push(await auditText(tx, since));
      seen.push(JSON.stringify(await tx.setting.findMany()));
      for (const text of seen) expect(text).not.toContain(CODE);
    });
  });
});

describe("pașii asistentului", () => {
  it("cerințele în roșu blochează; galbenul lasă să continui", async () => {
    await fresh(async (tx) => {
      const red = wizardOn(tx, { requirements: [{ id: "database", level: "fail" }] });
      const token = await tokenOf(red.wizard);
      expect(await red.wizard.confirmRequirements(token)).toMatchObject({ ok: false });
      await expect(red.wizard.saveStore(token, STORE)).rejects.toBeInstanceOf(InstallStepError);

      const yellow = wizardOn(tx, { requirements: [{ id: "appUrl", level: "warn" }] });
      const other = await tokenOf(yellow.wizard);
      expect(await yellow.wizard.confirmRequirements(other)).toEqual({ ok: true });
    });
  });

  it("nu se poate sări un pas; reluarea spune primul pas nefăcut", async () => {
    await fresh(async (tx) => {
      const { wizard } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await expect(wizard.saveStore(token, STORE)).rejects.toBeInstanceOf(InstallStepError);
      await expect(wizard.finalize(token, owner())).rejects.toBeInstanceOf(InstallStepError);
      await wizard.confirmRequirements(token);
      await expect(wizard.saveCompany(token, COMPANY)).rejects.toBeInstanceOf(InstallStepError);
      await wizard.saveStore(token, STORE);
      expect(await wizard.view(token)).toMatchObject({
        stage: "steps",
        done: ["requirements", "store"],
        current: "company",
      });
      // trimiterea dublă și revenirea la un pas făcut sunt sigure
      await wizard.saveStore(token, { ...STORE, storeName: "Alt nume" });
      expect(await wizard.view(token)).toMatchObject({ done: ["requirements", "store"] });
    });
  });

  it("magazinul și firma se scriu prin serviciile din administrare, cu audit «installer»", async () => {
    await fresh(async (tx) => {
      const since = new Date(Date.now() - 1000);
      const { wizard, settings } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await wizard.confirmRequirements(token);
      expect(
        await wizard.saveStore(token, { ...STORE, taxRate: "19", countries: "ro, md" }),
      ).toEqual({ ok: true });
      await wizard.saveCompany(token, COMPANY);
      expect(await settings.get("general.storeName")).toBe("Magazinul Nou");
      expect(await settings.get("tax.standardRate")).toBe(19);
      expect(await settings.get("regional.allowedCountries")).toEqual(["RO", "MD"]);
      expect(await settings.getCompanyInfo()).toMatchObject({
        legalName: "Firma de Probă SRL",
        email: "firma@test.invalid",
      });
      const rows = await tx.auditLog.findMany({ where: { createdAt: { gte: since } } });
      expect(rows.length).toBeGreaterThan(0);
      expect(new Set(rows.map((row) => row.actorLabel))).toEqual(new Set(["installer"]));
    });
  });

  it("valorile greșite se întorc pe câmp și nu scriu nimic", async () => {
    await fresh(async (tx) => {
      const { wizard, settings } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await wizard.confirmRequirements(token);
      const result = await wizard.saveStore(token, {
        storeName: " ",
        timezone: "Marte/Olimp",
        taxRate: "121",
        countries: "Romania",
      });
      expect(result).toEqual({
        ok: false,
        errors: {
          storeName: "storeName",
          timezone: "timezone",
          taxRate: "taxRate",
          countries: "countries",
        },
      });
      expect(await settings.get("tax.standardRate")).toBe(21);
      await wizard.saveStore(token, STORE);
      expect(await wizard.saveCompany(token, { ...COMPANY, email: "nu", iban: "x" })).toEqual({
        ok: false,
        errors: { email: "email", iban: "iban" },
      });
    });
  });

  it("aspectul pune presetul și culoarea de accent", async () => {
    await fresh(async (tx) => {
      const { wizard, branding } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await wizard.confirmRequirements(token);
      await wizard.saveStore(token, STORE);
      await wizard.saveCompany(token, COMPANY);
      expect(await wizard.saveAppearance(token, { preset: "bold", accent: "rosu" })).toMatchObject({
        ok: false,
      });
      expect(await wizard.saveAppearance(token, { preset: "bold", accent: "#112233" })).toEqual({
        ok: true,
      });
      const config = await branding.getConfig();
      expect(config.preset).toBe("bold");
      expect(config.colors.light.accent).toBe("#112233");
    });
  });
});

describe("conținutul de pornire și imaginile", () => {
  const upToContent = async (wizard: ReturnType<typeof wizardOn>["wizard"], token: string) => {
    await wizard.confirmRequirements(token);
    await wizard.saveStore(token, STORE);
    await wizard.saveCompany(token, COMPANY);
    await wizard.saveAppearance(token, { preset: "minimal", accent: "#0f766e" });
    await wizard.runStep(token, "email", async () => undefined);
  };

  it("ciornele legale rămân nepublicate; meniurile lipsă se creează; demo doar dacă e bifat", async () => {
    await fresh(async (tx) => {
      await tx.menu.deleteMany();
      await tx.legalDocumentVersion.deleteMany();
      const { wizard, demoRuns } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await upToContent(wizard, token);
      expect(
        await wizard.saveContent(token, { legalDrafts: true, menus: true, demo: false }),
      ).toEqual({ ok: true });
      const versions = await tx.legalDocumentVersion.findMany();
      expect(versions).toHaveLength(6);
      expect(new Set(versions.map((version) => version.status))).toEqual(new Set(["draft"]));
      expect(await tx.menu.count()).toBeGreaterThan(0);
      expect(demoRuns).toHaveLength(0);
      // trimiterea dublă nu dublează nimic
      await wizard.saveContent(token, { legalDrafts: true, menus: true, demo: true });
      expect(await tx.legalDocumentVersion.count()).toBe(6);
      expect(demoRuns).toHaveLength(1);
    });
  });

  it("kitul ales la «Aspect» se aplică după pasul de conținut, cu textele alese", async () => {
    await fresh(async (tx) => {
      const { wizard, branding, kitRuns } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await wizard.confirmRequirements(token);
      await wizard.saveStore(token, STORE);
      await wizard.saveCompany(token, COMPANY);
      const choice = { preset: "minimal", accent: "#a8865a" };
      // un kit fără texte sau o cheie necunoscută se refuză
      expect(await wizard.saveAppearance(token, { ...choice, kit: "services-shop" })).toMatchObject(
        { ok: false },
      );
      expect(await wizard.saveAppearance(token, { ...choice, kit: "altul" })).toMatchObject({
        ok: false,
      });
      expect(
        await wizard.saveAppearance(token, {
          ...choice,
          kit: "services-shop",
          kitTexts: "neutral",
        }),
      ).toEqual({ ok: true });
      // tema e a kitului de la început; conținutul vine după meniurile implicite
      expect((await branding.getConfig()).preset).toBe("atelier");
      expect(kitRuns).toEqual([]);
      await wizard.runStep(token, "email", async () => undefined);
      await wizard.saveContent(token, { legalDrafts: false, menus: true, demo: false });
      expect(kitRuns).toEqual([{ kitId: "services-shop", textsId: "neutral" }]);
      // răzgândit: aspectul standard scoate kitul
      await wizard.saveAppearance(token, { ...choice, kit: "" });
      expect(kitRuns.at(-1)).toBeNull();
      expect((await branding.getConfig()).preset).toBe("minimal");
    });
  });

  it("fără kit ales, pasul de conținut nu cheamă nimic din kituri", async () => {
    await fresh(async (tx) => {
      const { wizard, kitRuns } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await walk(wizard, token);
      expect(kitRuns).toEqual([]);
    });
  });

  it("previzualizarea dă CSS-ul temei alese fără să scrie; sigla trece prin conducta media, cu limită", async () => {
    await fresh(async (tx) => {
      const { wizard, branding, uploads } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await wizard.confirmRequirements(token);
      await wizard.saveStore(token, STORE);
      await wizard.saveCompany(token, COMPANY);
      const before = await branding.getConfig();
      const preview = await wizard.previewAppearance(token, { preset: "bold", accent: "#112233" });
      expect(preview).toMatchObject({ ok: true });
      expect(preview.ok && preview.css).toContain("#112233");
      expect(await branding.getConfig()).toEqual(before);

      const uploaded = await wizard.uploadImage(token, Buffer.from("png"), "../logo.png");
      expect(uploaded).toEqual({ url: "/storage/public/media/x/original.png" });
      // ce se încarcă se poate și salva în temă
      expect(
        await wizard.saveAppearance(token, {
          preset: "bold",
          accent: "#112233",
          logoUrl: uploaded.url,
          faviconUrl: uploaded.url,
        }),
      ).toEqual({ ok: true });
      expect((await branding.getConfig()).logoUrl).toBe(uploaded.url);
      expect(uploads).toEqual(["logo.png"]);
      await expect(
        wizard.uploadImage(token, Buffer.alloc(5 * 1024 * 1024 + 1), "mare.png"),
      ).rejects.toMatchObject({ code: "MEDIA_TOO_LARGE" });
      expect(uploads).toHaveLength(1);
    });
  });
});

describe("finalizarea", () => {
  it("creează Owner-ul, marchează instalarea, închide asistentul și revocă sesiunile", async () => {
    await fresh(async (tx) => {
      const since = new Date(Date.now() - 1000);
      const { wizard, settings } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await walk(wizard, token);
      expect(await wizard.finalize(token, owner())).toEqual({ ok: true });

      expect(await tx.userRole.count({ where: { role: { key: "owner" } } })).toBe(1);
      expect(await settings.get("install.completedAt")).not.toBe("");
      await expect(wizard.finalize(token, owner("b"))).rejects.toBeInstanceOf(InstallClosedError);

      // revocarea nu depinde de indicator: chiar dacă baza ar pierde Owner-ul și indicatorul, tokenul vechi rămâne mort
      await tx.userRole.deleteMany();
      await tx.setting.delete({ where: { key: "install.completedAt" } });
      await expect(wizard.confirmRequirements(token)).rejects.toBeInstanceOf(InstallSessionError);

      const text = await auditText(tx, since);
      expect(text).not.toContain(PASSWORD);
      expect(text).toContain("install.completed");
      const created = await tx.auditLog.findFirst({
        where: { action: "admin.account_created", createdAt: { gte: since } },
      });
      expect(created?.actorLabel).toBe("installer");
    });
  });

  it("parolele diferite, parola scurtă sau emailul greșit nu creează nimic", async () => {
    await fresh(async (tx) => {
      const { wizard, settings } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await walk(wizard, token);
      const cases = [
        [{ ...owner(), passwordConfirm: `${PASSWORD}x` }, "passwordConfirm"],
        [{ ...owner(), password: "scurta", passwordConfirm: "scurta" }, "password"],
        [{ ...owner(), email: "fara-arond" }, "email"],
        [{ ...owner(), name: "  " }, "name"],
      ] as const;
      for (const [input, field] of cases) {
        const result = await wizard.finalize(token, input);
        expect(result.ok, field).toBe(false);
        expect(Object.keys(result.ok ? {} : result.errors), field).toEqual([field]);
        expect(JSON.stringify(result)).not.toContain(input.password);
      }
      expect(await tx.userRole.count()).toBe(0);
      expect(await settings.get("install.completedAt")).toBe("");
    });
  });

  it("un email deja folosit dă un mesaj general, fără să spună că există", async () => {
    await fresh(async (tx) => {
      const { wizard } = wizardOn(tx);
      const token = await tokenOf(wizard);
      await walk(wizard, token);
      await tx.user.create({
        data: { id: "client-y", name: "C", email: "owner-a@test.invalid" },
      });
      expect(await wizard.finalize(token, owner())).toEqual({
        ok: false,
        errors: { form: "account" },
      });
    });
  });
});

describe("cheile de sistem", () => {
  it("nu se pot scrie prin scrierile din admin, nici cu toate permisiunile", async () => {
    await fresh(async (tx) => {
      const { writes } = wizardOn(tx);
      for (const key of ["install.completedAt", "install.steps", "install.demoData"]) {
        await expect(
          writes.updateSetting({ key, value: "" }, { id: "u", label: "u", can: () => true }),
          key,
        ).rejects.toSatisfy(
          (error) => error instanceof ValidationError || error instanceof ForbiddenError,
        );
      }
      expect(await tx.setting.count({ where: { key: { startsWith: "install." } } })).toBe(0);
    });
  });

  it("seed-ul de bază nu le creează", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const before = await tx.setting.count({ where: { key: { startsWith: "install." } } });
      await runBaseSeed(tx);
      expect(await tx.setting.count({ where: { key: { startsWith: "install." } } })).toBe(before);
    });
    expect(INSTALL_STEPS).toHaveLength(6);
  });
});
