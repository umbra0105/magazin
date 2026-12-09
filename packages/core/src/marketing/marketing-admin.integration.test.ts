import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { setMarketingConsent } from "../account/profile";
import { AuditService } from "../audit/audit-service";
import { roleSubject } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { createCustomer, createOrder, createProduct } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { MarketingAdminService } from "./marketing-admin";
import { newsletterSettingsFrom } from "./newsletter-settings";
import { issueWelcomeCoupon } from "./welcome-coupon";

/**
 * Faza 17c, administrarea abonaților și a coșului abandonat, pe Postgres real (tranzacție anulată): permisiunile se verifică în
 * serviciu, jurnalul nu primește NICIODATĂ adresa unui abonat sau codul unui cupon, exportul e o acțiune auditată, ștergerea și
 * dezabonarea țin contul în acord. Ceas injectat; fără seed.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const owner = roleSubject("owner");
const manager = roleSubject("manager");
const reader = roleSubject("manager", ["admin.access", "marketing.read"]);
const denied = ["support", "warehouse", "editor", "accountant"].map(
  (role) => [role, roleSubject(role)] as const,
);
const NOW = new Date(Date.now());

function world(tx: TestTx) {
  const audit = new MemoryAudit();
  const written: [string, unknown][] = [];
  const service = new MarketingAdminService({
    db: tx,
    audit: new AuditService(audit),
    now: () => NOW,
    updateSetting: async (key, value) => {
      written.push([key, value]);
      await tx.setting.upsert({
        where: { key },
        create: { key, group: key.split(".")[0]!, value: value as never },
        update: { value: value as never },
      });
    },
  });
  return { service, audit, written };
}

const email = (tag: string) => `${tag}-${Math.random().toString(36).slice(2, 10)}@exemplu.test`;

async function subscriber(
  tx: TestTx,
  over: {
    status?: "pending" | "confirmed" | "unsubscribed";
    source?: string;
    email?: string;
    userId?: string;
  } = {},
) {
  const status = over.status ?? "confirmed";
  return tx.newsletterSubscriber.create({
    data: {
      email: over.email ?? email("ab"),
      status,
      source: over.source ?? "footer",
      consentText: MARKETING_CONSENT_TEXT,
      consentAt: new Date(NOW.getTime() - 3_600_000),
      ...(status === "confirmed" && { confirmedAt: NOW }),
      ...(status === "unsubscribed" && { unsubscribedAt: NOW }),
      ...(over.userId && { userId: over.userId }),
    },
  });
}

describe("permisiuni, verificate în serviciu", () => {
  it("Owner și Manager pot citi și scrie; cine are doar marketing.read doar citește", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const row = await subscriber(tx);
      for (const subject of [owner, manager]) {
        await expect(service.listSubscribers(subject, {})).resolves.toBeDefined();
      }
      await expect(service.listSubscribers(reader, {})).resolves.toBeDefined();
      await expect(service.unsubscribeSubscriber(reader, row.id)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(service.deleteSubscriber(reader, row.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.exportSubscribers(reader, { scope: "all" })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(service.saveSettings(reader, {})).rejects.toBeInstanceOf(ForbiddenError);
      expect(
        (await tx.newsletterSubscriber.findUniqueOrThrow({ where: { id: row.id } })).status,
      ).toBe("confirmed");
    });
  });

  it.each(denied)("rolul %s nu citește și nu scrie nimic", async (_role, subject) => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, audit } = world(tx);
      const row = await subscriber(tx);
      await expect(service.listSubscribers(subject, {})).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.abandonedCartOverview(subject)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.unsubscribeSubscriber(subject, row.id)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(service.deleteSubscriber(subject, row.id)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(service.exportSubscribers(subject, { scope: "all" })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect(audit.rows).toHaveLength(0);
    });
  });

  it("fără utilizator: neautentificat", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      await expect(service.listSubscribers(null, {})).rejects.toBeInstanceOf(UnauthenticatedError);
      await expect(service.exportSubscribers(null, { scope: "all" })).rejects.toBeInstanceOf(
        UnauthenticatedError,
      );
    });
  });
});

describe("lista abonaților", () => {
  it("contoare pe stare, filtre după stare și sursă, căutare după adresă, paginare stabilă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const tag = Math.random().toString(36).slice(2, 8);
      const a = await subscriber(tx, {
        status: "confirmed",
        source: "footer",
        email: `zz${tag}-a@exemplu.test`,
      });
      await subscriber(tx, {
        status: "pending",
        source: "checkout",
        email: `zz${tag}-b@exemplu.test`,
      });
      await subscriber(tx, {
        status: "unsubscribed",
        source: "account",
        email: `zz${tag}-c@exemplu.test`,
      });
      const all = await service.listSubscribers(owner, { q: `zz${tag}` });
      expect(all.total).toBe(3);
      expect(all.items.map((item) => item.status).sort()).toEqual([
        "confirmed",
        "pending",
        "unsubscribed",
      ]);
      expect(all.counts.confirmed).toBeGreaterThanOrEqual(1);
      expect(
        (await service.listSubscribers(owner, { q: `zz${tag}`, status: "pending" })).total,
      ).toBe(1);
      expect(
        (await service.listSubscribers(owner, { q: `zz${tag}`, source: "account" })).items[0]
          ?.status,
      ).toBe("unsubscribed");
      expect((await service.listSubscribers(owner, { q: `ZZ${tag}-A` })).items[0]?.id).toBe(a.id);
      // valori de filtru necunoscute cad pe «toate», nu produc eroare
      expect(
        (await service.listSubscribers(owner, { q: `zz${tag}`, status: "x" as never })).total,
      ).toBe(3);
    });
  });
});

describe("dezabonarea și ștergerea de către administrator", () => {
  it("dezabonează (idempotent), ține contul în acord și scrie în jurnal doar id și acțiune", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, audit } = world(tx);
      const customer = await createCustomer(tx);
      await setMarketingConsent(tx, customer.id, true, NOW);
      const row = await tx.newsletterSubscriber.findUniqueOrThrow({
        where: { userId: customer.id },
      });
      await service.unsubscribeSubscriber(manager, row.id);
      await service.unsubscribeSubscriber(manager, row.id);
      expect(
        (await tx.newsletterSubscriber.findUniqueOrThrow({ where: { id: row.id } })).status,
      ).toBe("unsubscribed");
      expect(
        (await tx.customerPreference.findUniqueOrThrow({ where: { userId: customer.id } }))
          .marketingOptIn,
      ).toBe(false);
      const rows = audit.for(row.id, "newsletter.unsubscribe");
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(audit.rows)).not.toContain(customer.email);
    });
  });

  it("șterge definitiv: rândul, legătura cuponului (cuponul se oprește), acordul din cont se retrage; jurnalul fără adresă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, audit } = world(tx);
      const customer = await createCustomer(tx);
      await setMarketingConsent(tx, customer.id, true, NOW);
      const row = await tx.newsletterSubscriber.findUniqueOrThrow({
        where: { userId: customer.id },
      });
      await issueWelcomeCoupon(tx, row, newsletterSettingsFrom(new Map(), true), NOW);
      const link = await tx.newsletterWelcomeCoupon.findUniqueOrThrow({
        where: { subscriberId: row.id },
        include: { discount: true },
      });
      await service.deleteSubscriber(owner, row.id);
      expect(await tx.newsletterSubscriber.count({ where: { id: row.id } })).toBe(0);
      expect(
        (await tx.discount.findUniqueOrThrow({ where: { id: link.discountId } })).isActive,
      ).toBe(false);
      expect(
        (await tx.customerPreference.findUniqueOrThrow({ where: { userId: customer.id } }))
          .marketingOptIn,
      ).toBe(false);
      const json = JSON.stringify(audit.rows);
      expect(json).not.toContain(customer.email);
      expect(json).not.toContain(link.discount.code);
      expect(audit.for(row.id, "newsletter.delete")).toHaveLength(1);
    });
  });

  it("un abonat inexistent dă eroare tipată, fără scriere", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, audit } = world(tx);
      await expect(service.deleteSubscriber(owner, "nu-exista")).rejects.toMatchObject({
        code: "MARKETING_SUBSCRIBER_NOT_FOUND",
      });
      expect(audit.rows).toHaveLength(0);
    });
  });
});

describe("exportul listei (CSV)", () => {
  it("doar confirmații sau toți, cu antet în română; e o acțiune auditată cu numărul de rânduri, fără adrese", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, audit } = world(tx);
      const tag = Math.random().toString(36).slice(2, 8);
      const ok = await subscriber(tx, { status: "confirmed", email: `exp${tag}-1@exemplu.test` });
      const waiting = await subscriber(tx, {
        status: "pending",
        email: `exp${tag}-2@exemplu.test`,
      });
      const gone = await subscriber(tx, {
        status: "unsubscribed",
        email: `exp${tag}-3@exemplu.test`,
      });
      const confirmedOnly = await service.exportSubscribers(manager, { scope: "confirmed" });
      expect(confirmedOnly.rows[0]).toEqual([
        "Email",
        "Stare",
        "Sursă",
        "Acord dat la",
        "Confirmat la",
        "Dezabonat la",
      ]);
      const emails = confirmedOnly.rows.slice(1).map((row) => row[0]);
      expect(emails).toContain(ok.email);
      expect(emails).not.toContain(waiting.email);
      expect(emails).not.toContain(gone.email);
      const everyone = await service.exportSubscribers(manager, { scope: "all" });
      const all = everyone.rows.slice(1).map((row) => row[0]);
      expect([ok.email, waiting.email, gone.email].every((value) => all.includes(value))).toBe(
        true,
      );
      const exported = audit.rows.filter((row) => row.action === "newsletter.export");
      expect(exported).toHaveLength(2);
      for (const value of [ok.email, waiting.email, gone.email]) {
        expect(JSON.stringify(exported)).not.toContain(value);
      }
      expect(JSON.stringify(exported)).toContain("rows");
    });
  });

  it("scop necunoscut: eroare de validare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      await expect(
        service.exportSubscribers(owner, { scope: "orice" as never }),
      ).rejects.toBeDefined();
    });
  });
});

describe("coșul abandonat: cifre", () => {
  it("mementouri trimise pe pas, sărite cu motivul, în coadă și comenzi plasate în 7 zile după un email (doar număr)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const before = await service.abandonedCartOverview(manager);
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const episode = new Date(NOW.getTime() - 10 * 86_400_000);
      const base = { cartId: "cos-x", userId: customer.id, episodeAt: episode };
      await tx.abandonedCartReminder.create({
        data: {
          ...base,
          step: 1,
          status: "sent",
          sentAt: new Date(NOW.getTime() - 5 * 86_400_000),
        },
      });
      await tx.abandonedCartReminder.create({
        data: { ...base, step: 2, status: "skipped", skipReason: "order_placed" },
      });
      await tx.abandonedCartReminder.create({ data: { ...base, step: 3 } });
      await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: product.variantId }],
        placedAt: new Date(NOW.getTime() - 3 * 86_400_000),
      });
      // o comandă dinaintea emailului și una de după cele 7 zile NU se numără
      await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: product.variantId }],
        placedAt: new Date(NOW.getTime() - 9 * 86_400_000),
      });
      const after = await service.abandonedCartOverview(manager);
      expect(after.sentByStep[1] - before.sentByStep[1]).toBe(1);
      expect(
        (after.skippedByReason["order_placed"] ?? 0) -
          (before.skippedByReason["order_placed"] ?? 0),
      ).toBe(1);
      expect(after.queued - before.queued).toBe(1);
      expect(after.ordersAfterEmail - before.ordersAfterEmail).toBe(1);
      expect(JSON.stringify(after)).not.toMatch(/Minor|sum[aă]|total/i);
    });
  });
});

describe("setările", () => {
  const valid = {
    newsletter: { confirmationDays: 5, welcomePercentBps: 1500 },
    abandonedCart: { stepsMinutes: [1, 2, 3], minDaysBetweenSeries: 3 },
  };

  it("validează cu schemele din registru și scrie doar ce s-a schimbat, cu actorul", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, written } = world(tx);
      expect(await service.saveSettings(owner, valid)).toEqual({ ok: true });
      expect(written.map(([key]) => key).sort()).toEqual([
        "abandonedCart.minDaysBetweenSeries",
        "abandonedCart.stepsMinutes",
        "newsletter.confirmationDays",
        "newsletter.welcomePercentBps",
      ]);
      written.length = 0;
      expect(await service.saveSettings(owner, valid)).toEqual({ ok: true });
      expect(written).toHaveLength(0);
    });
  });

  it("valori greșite: erori pe câmp, nimic scris", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, written } = world(tx);
      const result = await service.saveSettings(owner, {
        newsletter: { confirmationDays: 0, welcomePercentBps: 20_000 },
        abandonedCart: { stepsMinutes: [60, 60, 70] },
      });
      expect(result).toEqual({
        ok: false,
        errors: {
          "newsletter.confirmationDays": "invalid",
          "newsletter.welcomePercentBps": "invalid",
          "abandonedCart.stepsMinutes": "invalid",
        },
      });
      expect(written).toHaveLength(0);
    });
  });

  it("chei necunoscute sunt respinse", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, written } = world(tx);
      const result = await service.saveSettings(owner, { newsletter: { nuExista: 1 } as never });
      expect(result.ok).toBe(false);
      expect(written).toHaveLength(0);
    });
  });
});
