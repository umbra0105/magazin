/**
 * Checklistul «Primii pași» pe Postgres real (Faza 18d): cititoarele, permisiunile, ascunderea și memento-ul, în tranzacții
 * anulate (nimic nu rămâne în `audit_log`). Nu presupune date de seed: își creează singur ce îi trebuie (`runBaseSeed`,
 * fixture-uri) și compară înainte/după.
 */
import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { ForbiddenError, ValidationError } from "@ecom/shared";
import { createAdminWrites } from "../admin/admin-writes";
import { FeatureFlagService } from "../features/feature-flag-service";
import { createPrismaFeatureFlagStore } from "../features/prisma-store";
import { IntegrationService } from "../integrations/integration-service";
import { createPrismaIntegrationStore } from "../integrations/prisma-store";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { BrandingService } from "../branding/branding-service";
import { configFromPreset } from "../branding/presets";
import { createPrismaBrandingStore } from "../branding/prisma-store";
import { runBaseSeed } from "../seed/base-seed";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { createFakeCache } from "../test-utils/fake-cache";
import { wipeLegalVersions } from "../test-utils/legal-fixtures";
import { publishLegalForTest } from "../test-utils/legal-publish";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { createStaff } from "../test-utils/staff-fixtures";
import { createOnboardingActions } from "./actions";
import { evaluateOnboarding, type OnboardingReaders } from "./evaluate";
import { createOnboardingReaders } from "./readers";

const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const NOW = new Date("2030-01-01T10:00:00.000Z");
let counter = 0;
const unique = () => `${Date.now().toString(36)}-${(counter += 1)}`;

interface World {
  tx: TestTx;
  settings: SettingsService;
  readers: OnboardingReaders;
  branding: BrandingService;
  actions: ReturnType<typeof createOnboardingActions>;
  cardProvider: { value: boolean };
  invoicing: { value: boolean };
}

async function world<T>(fn: (w: World) => Promise<T>): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    // starea de pornire: nimic făcut (șterg doar ce citește checklistul, în tranzacția anulată)
    await tx.setting.deleteMany({
      where: {
        OR: [
          { key: { startsWith: "install." } },
          { key: { startsWith: "onboarding." } },
          { key: { startsWith: "company." } },
          { key: { startsWith: "email." } },
          { key: { startsWith: "legal." } },
          { key: { startsWith: "contact." } },
          // seed-ul poate pune 1 (pachetul cu proxy): pornesc de la «nesetat»
          { key: "auth.trustedProxyHops" },
        ],
      },
    });
    await tx.integration.deleteMany({ where: { type: "email", provider: "smtp" } });
    await tx.shippingMethod.deleteMany();
    await tx.shippingZone.deleteMany();
    const client = tx as unknown as PrismaClient;
    const cache = createFakeCache().cache;
    const settings = new SettingsService(createPrismaSettingsStore(client), cache);
    const branding = new BrandingService(createPrismaBrandingStore(client), cache);
    const cardProvider = { value: false };
    const invoicing = { value: false };
    const readers = createOnboardingReaders({
      db: client,
      settings,
      branding,
      cardProvider: async () => cardProvider.value,
      invoicing: async () => invoicing.value,
    });
    const actions = createOnboardingActions({ transaction: (fn2) => fn2(client), now: () => NOW });
    return fn({ tx, settings, branding, readers, actions, cardProvider, invoicing });
  });
}

const FULL = {
  "company.legalName": "Firma de Probă SRL",
  "company.vatId": "RO12345678",
  "company.email": "contact@proba.example",
  "company.phone": "0700000000",
  "company.address": {
    street: "Strada Probei 1",
    city: "Orașul Probei",
    county: "Județul Probei",
    postalCode: "000000",
    country: "RO",
  },
} as const;

describe("cititoarele reale", () => {
  it("datele firmei: pasul se potrivește cu validarea ecranului «Datele firmei»", async () => {
    await world(async ({ tx, settings, readers }) => {
      const before = await evaluateOnboarding(await createStaff(tx, "owner"), {
        readers,
        isEnabled: async () => true,
        production: true,
      });
      expect(before.steps.find((step) => step.id === "company")?.status).toBe("todo");
      for (const [key, value] of Object.entries(FULL)) await settings.set(key as never, value);
      const owner = await createStaff(tx, "owner");
      const view = () =>
        evaluateOnboarding(owner, { readers, isEnabled: async () => true, production: true });
      expect((await view()).steps.find((step) => step.id === "company")?.status).toBe("done");
      // un IBAN greșit, scris direct, nu trece nici în ecran: pasul revine la «de făcut»
      await settings.set("company.iban" as never, "12");
      expect((await view()).steps.find((step) => step.id === "company")?.status).toBe("todo");
    });
  });

  it("logo-ul vine din «Aspect»", async () => {
    await world(async ({ branding, readers }) => {
      expect(await readers.logo()).toBe(false);
      await branding.save({ ...configFromPreset("minimal"), logoUrl: "/media/sigla-proba.png" });
      expect(await readers.logo()).toBe(true);
      await branding.save({ ...configFromPreset("minimal"), logoUrl: null });
      expect(await readers.logo()).toBe(false);
    });
  });

  it("emailul: configurat doar dacă integrarea e activă, completă și are expeditor; testul se vede din jurnal", async () => {
    await world(async ({ tx, settings, readers }) => {
      expect(await readers.smtp()).toEqual({ configured: false, testSent: false });
      await tx.integration.create({
        data: {
          type: "email",
          provider: "smtp",
          config: { host: "smtp.proba.invalid", port: 587, secure: false },
          isActive: true,
        },
      });
      // fără expeditor nu e configurat
      expect(await readers.smtp()).toEqual({ configured: false, testSent: false });
      await settings.set("email.fromAddress" as never, "magazin@proba.example");
      expect(await readers.smtp()).toEqual({ configured: true, testSent: false });

      const audit = new AuditService(createPrismaAuditStore(tx as never));
      // un test eșuat sau al altei acțiuni nu numără
      await audit.record({
        actorId: null,
        actorLabel: "test",
        action: "email.smtp.test-email",
        entity: "integration",
        entityId: "smtp",
        outcome: "denied",
      });
      expect((await readers.smtp()).testSent).toBe(false);
      await audit.record({
        actorId: null,
        actorLabel: "test",
        action: "email.smtp.test-email",
        entity: "integration",
        entityId: "smtp",
        after: { sent: true },
      });
      expect(await readers.smtp()).toEqual({ configured: true, testSent: true });

      // dezactivat: iar «neconfigurat»
      await tx.integration.updateMany({ where: { type: "email" }, data: { isActive: false } });
      expect(await readers.smtp()).toEqual({ configured: false, testSent: false });
    });
  });

  it("paginile legale: doar o versiune PUBLICATĂ contează (ciorna nu)", async () => {
    await world(async ({ tx, readers }) => {
      await wipeLegalVersions(tx);
      expect(await readers.legalPublished()).toEqual([]);
      await tx.legalDocument.findMany(); // documentele vin din `runBaseSeed`
      await publishLegalForTest(tx, "terms", () => NOW);
      expect(await readers.legalPublished()).toEqual(["terms"]);
      await publishLegalForTest(tx, "privacy", () => NOW);
      expect([...(await readers.legalPublished())].sort()).toEqual(["privacy", "terms"]);
    });
  });

  it("produsele active: fără ciorne, șterse, produsul de sistem «Voucher cadou» și datele demo", async () => {
    await world(async ({ tx, readers }) => {
      const before = await readers.activeProducts();
      const make = (extra: Record<string, unknown>) =>
        tx.product.create({
          data: { slug: `p-${unique()}`, title: "Produs de probă", status: "active", ...extra },
        });
      await make({ status: "draft" });
      await make({ deletedAt: NOW });
      await make({ isGiftVoucher: true });
      const demo = await make({});
      expect(await readers.activeProducts()).toBe(before + 1);
      await make({});
      expect(await readers.activeProducts()).toBe(before + 2);
      // produsul marcat ca demo nu mai e un produs al magazinului
      await tx.setting.upsert({
        where: { key: "install.demoData" },
        create: {
          key: "install.demoData",
          group: "install",
          value: { categoryIds: [], productIds: [demo.id] },
        },
        update: { value: { categoryIds: [], productIds: [demo.id] } },
      });
      expect(await readers.demoData()).toBe(true);
      expect(await readers.activeProducts()).toBe(before + 1);
    });
  });

  it("livrarea: o metodă activă, într-o zonă activă sau fără zonă", async () => {
    await world(async ({ tx, readers }) => {
      expect(await readers.activeShipping()).toBe(false);
      const method = (zoneId: string | null, isActive: boolean) =>
        tx.shippingMethod.create({
          data: {
            zoneId,
            code: `m-${unique()}`,
            name: "Metodă de probă",
            type: "flat",
            priceMinor: 1000,
            isActive,
          },
        });
      const inactiveZone = await tx.shippingZone.create({
        data: { name: "Zonă oprită", isActive: false, countyCodes: [1] },
      });
      const zone = await tx.shippingZone.create({
        data: { name: "Zonă activă", isActive: true, countyCodes: [2] },
      });
      await method(inactiveZone.id, true);
      expect(await readers.activeShipping()).toBe(false);
      await method(zone.id, false);
      expect(await readers.activeShipping()).toBe(false);
      await method(zone.id, true);
      expect(await readers.activeShipping()).toBe(true);
      await tx.shippingMethod.deleteMany();
      await method(null, true);
      expect(await readers.activeShipping()).toBe(true);
    });
  });

  it("administratorii: contează conturile cu roluri, nu clienții", async () => {
    await world(async ({ tx, readers }) => {
      const before = await readers.adminCount();
      await tx.user.create({
        data: {
          id: `c_${unique()}`,
          name: "Client",
          email: `c-${unique()}@exemplu.test`,
          emailVerified: true,
        },
      });
      expect(await readers.adminCount()).toBe(before);
      await createStaff(tx, "owner");
      expect(await readers.adminCount()).toBe(before + 1);
    });
  });

  it("proxy: citește valoarea din setări", async () => {
    await world(async ({ settings, readers }) => {
      expect(await readers.proxyHops()).toBe(0);
      await settings.set("auth.trustedProxyHops", 1);
      expect(await readers.proxyHops()).toBe(1);
    });
  });
});

describe("permisiuni pe Postgres real: fără permisiune, cititorul nu se pornește", () => {
  it("un utilizator doar cu `users.manage` nu declanșează nicio citire în afara stării", async () => {
    await world(async ({ readers }) => {
      const spied = Object.fromEntries(
        Object.entries(readers).map(([name, fn]) => [
          name,
          vi.fn((fn as (...args: unknown[]) => unknown).bind(readers)),
        ]),
      ) as unknown as OnboardingReaders;
      const subject = {
        userId: "u1",
        email: "u1@test.invalid",
        roles: ["admin"],
        permissions: new Set(["admin.access", "users.manage"]),
      };
      const view = await evaluateOnboarding(subject, {
        readers: spied,
        isEnabled: async () => true,
        production: true,
      });
      expect(view.steps.map((step) => step.id)).toEqual(["invite"]);
      for (const [name, fn] of Object.entries(spied)) {
        const calls = (fn as ReturnType<typeof vi.fn>).mock.calls.length;
        if (name === "adminCount" || name === "state") expect(calls).toBe(1);
        else expect(calls, name).toBe(0);
      }
    });
  });
});

describe("ascunderea și memento-ul (Owner, cu audit, idempotent)", () => {
  // pe actorul testului (rânduri reale din E2E pot exista deja în ecom_test)
  const auditRows = (tx: TestTx, action: string, actorId: string) =>
    tx.auditLog.findMany({ where: { action, actorId }, orderBy: { createdAt: "asc" } });

  it("ascunderea: doar Owner; o scriere, un rând de audit; a doua oară nu scrie nimic", async () => {
    await world(async ({ tx, actions, readers }) => {
      const owner = await createStaff(tx, "owner");
      const admin = await createStaff(tx, "admin");

      await expect(actions.hide(admin)).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
      expect((await readers.state()).hidden).toBe(false);
      expect(await auditRows(tx, "onboarding.hide", admin.userId)).toHaveLength(0);

      expect(await actions.hide(owner)).toEqual({ changed: true });
      expect((await readers.state()).hidden).toBe(true);
      const rows = await auditRows(tx, "onboarding.hide", owner.userId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId: owner.userId,
        actorLabel: owner.email,
        entity: "setting",
        entityId: "onboarding.hidden",
        outcome: "success",
      });

      expect(await actions.hide(owner)).toEqual({ changed: false });
      expect(await auditRows(tx, "onboarding.hide", owner.userId)).toHaveLength(1);

      // lista ascunsă dispare din Panou, pentru orice utilizator
      const view = await evaluateOnboarding(owner, {
        readers,
        isEnabled: async () => true,
        production: true,
      });
      expect(view).toEqual({ show: false, steps: [], isOwner: true });
    });
  });

  it("memento-ul APP_KEY: doar Owner, o singură dată, momentul rămâne cel dintâi", async () => {
    await world(async ({ tx, actions, readers }) => {
      const owner = await createStaff(tx, "owner");
      const admin = await createStaff(tx, "admin");

      await expect(actions.confirmAppKeySaved(admin)).rejects.toMatchObject({
        code: "AUTH_FORBIDDEN",
      });
      expect((await readers.state()).appKeySavedAt).toBe("");

      expect(await actions.confirmAppKeySaved(owner)).toEqual({ changed: true });
      expect((await readers.state()).appKeySavedAt).toBe(NOW.toISOString());
      expect(await actions.confirmAppKeySaved(owner)).toEqual({ changed: false });
      const rows = await auditRows(tx, "onboarding.appkey_saved", owner.userId);
      expect(rows).toHaveLength(1);
      // în jurnal nu intră nicio valoare: doar că s-a confirmat
      expect(rows[0]?.after).toEqual({ confirmed: true });

      const view = await evaluateOnboarding(owner, {
        readers,
        isEnabled: async () => true,
        production: true,
      });
      expect(view.steps.find((step) => step.id === "appKey")?.status).toBe("done");
    });
  });

  it("cheile `onboarding.*` nu se pot scrie prin scrierile din admin, nici cu toate permisiunile", async () => {
    await world(async ({ tx, settings }) => {
      const client = tx as unknown as PrismaClient;
      const cache = createFakeCache().cache;
      const writes = createAdminWrites({
        audit: new AuditService(createPrismaAuditStore(client)),
        settings,
        branding: new BrandingService(createPrismaBrandingStore(client), cache),
        flags: new FeatureFlagService(createPrismaFeatureFlagStore(client), cache),
        integrations: new IntegrationService(
          createPrismaIntegrationStore(client),
          randomBytes(32).toString("base64"),
        ),
      });
      for (const key of ["onboarding.hidden", "onboarding.appKeySavedAt"]) {
        await expect(
          writes.updateSetting({ key, value: true }, { id: "u", label: "u", can: () => true }),
          key,
        ).rejects.toSatisfy(
          (error) => error instanceof ValidationError || error instanceof ForbiddenError,
        );
      }
      expect(await tx.setting.count({ where: { key: { startsWith: "onboarding." } } })).toBe(0);
    });
  });

  it("cheile `onboarding.*` sunt de sistem: seed-ul nu le scrie", async () => {
    await world(async ({ tx }) => {
      await runBaseSeed(tx);
      expect(await tx.setting.count({ where: { key: { startsWith: "onboarding." } } })).toBe(0);
    });
  });

  it("o instalare proaspătă, fără nicio setare: cardul apare pentru Owner, cu pașii de făcut", async () => {
    await world(async ({ tx, readers, cardProvider, invoicing }) => {
      cardProvider.value = false;
      invoicing.value = false;
      const owner = await createStaff(tx, "owner");
      const view = await evaluateOnboarding(owner, {
        readers,
        isEnabled: async () => true,
        production: true,
      });
      expect(view.show).toBe(true);
      const todo = view.steps.filter((step) => step.status === "todo").map((step) => step.id);
      for (const id of [
        "company",
        "logo",
        "email",
        "legal",
        "shipping",
        "invoicing",
        "security",
        "appKey",
      ]) {
        expect(todo, id).toContain(id);
      }
      expect(view.steps.some((step) => step.status === "unknown")).toBe(false);
    });
  });
});
