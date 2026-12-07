import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { DemoShippingRateProvider } from "../shipping/demo-rates";
import type { ShippingRateProvider } from "../shipping/types";
import { NOW, codeOf, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import { wipeLegalVersions } from "../test-utils/legal-fixtures";
import { publishLegalForTest } from "../test-utils/legal-publish";
import { getAdminOrderDetail } from "./admin-order-read";
import { CHECKOUT_TERMS_CONSENT, readCheckoutConsent } from "./consent";

/**
 * Acordul de la comandă legat de versiunile paginilor legale (Faza 16d), pe Postgres real, în tranzacție anulată: textul și
 * versiunea se compun pe server și se citesc la scriere; un acord văzut pe versiuni vechi refuză comanda, fără să atingă
 * coșul, stocul sau plata. Versiunile existente pe baza de test se golesc în tranzacție.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const clock = () => NOW;

const withLegal = (
  fn: (h: Harness) => Promise<void>,
  over: Parameters<typeof harness>[1] = {},
): Promise<void> =>
  harness(async (h) => {
    await wipeLegalVersions(h.tx);
    await fn(h);
  }, over);

const publishBoth = async (h: Harness) => {
  await publishLegalForTest(h.tx, "terms", clock);
  await publishLegalForTest(h.tx, "privacy", clock);
};

async function prepared(h: Harness) {
  const product = await h.product({ price: 19_900, physical: "10" });
  const owner = await h.fill([{ variantId: product.variantId }]);
  const consent = await readCheckoutConsent(h.tx);
  const input = await h.input(owner, { consent: { accepted: true, version: consent.version } });
  return { product, owner, consent, input };
}

const stockOf = (h: Harness, variantId: string) =>
  h.tx.inventoryItem.findMany({
    where: { variantId },
    select: { physical: true, committed: true, reserved: true },
  });

/** Comanda refuzată: nimic scris, coșul întreg, stocul neatins. */
async function expectUntouched(
  h: Harness,
  setup: Awaited<ReturnType<typeof prepared>>,
  before: Awaited<ReturnType<typeof stockOf>>,
) {
  expect(await h.tx.order.count({ where: { email: "client@exemplu.ro" } })).toBe(0);
  expect((await h.cart.view(setup.owner)).lines).toHaveLength(1);
  expect(await stockOf(h, setup.product.variantId)).toEqual(before);
}

describe("acordul de la comandă și versiunile paginilor legale", () => {
  it("fără pagini publicate: comanda salvează exact textul și versiunea de azi", async () => {
    await withLegal(async (h) => {
      const setup = await prepared(h);
      expect(setup.consent).toEqual({
        ...CHECKOUT_TERMS_CONSENT,
        pages: null,
        anyPublished: false,
      });
      const placed = await h.checkout.place(setup.owner, setup.input);
      const order = await orderOf(h.tx, placed.orderId);
      expect(order.termsConsentText).toBe(CHECKOUT_TERMS_CONSENT.text);
      expect(order.termsConsentVersion).toBe("provizoriu-1");
      expect(order.termsAcceptedAt).toEqual(NOW);
    });
  });

  it("doar o pagină publicată: tot textul de azi; o versiune nepotrivită spune că acordul s-a schimbat", async () => {
    await withLegal(async (h) => {
      await publishLegalForTest(h.tx, "terms", clock);
      const setup = await prepared(h);
      expect(setup.consent.version).toBe("provizoriu-1");
      const before = await stockOf(h, setup.product.variantId);
      const wrong = { ...setup.input, consent: { accepted: true, version: "terms=1;privacy=1" } };
      expect(await codeOf(h.checkout.place(setup.owner, wrong))).toBe("CHECKOUT_CONSENT_CHANGED");
      await expectUntouched(h, setup, before);
      const placed = await h.checkout.place(setup.owner, setup.input);
      expect((await orderOf(h.tx, placed.orderId)).termsConsentText).toBe(
        CHECKOUT_TERMS_CONSENT.text,
      );
    });
  });

  it("ambele publicate: versiunea și textul salvate sunt compuse de server; totalul e cel afișat", async () => {
    await withLegal(async (h) => {
      await publishBoth(h);
      await publishLegalForTest(h.tx, "terms", clock);
      const setup = await prepared(h);
      expect(setup.consent.version).toBe("terms=2;privacy=1");
      const placed = await h.checkout.place(setup.owner, {
        ...setup.input,
        // clientul nu poate impune textul: doar versiunea văzută contează
        consent: { accepted: true, version: setup.consent.version, text: "Alt text" },
      });
      const order = await orderOf(h.tx, placed.orderId);
      expect(order.termsConsentVersion).toBe("terms=2;privacy=1");
      expect(order.termsConsentText).toBe(
        "Am citit și sunt de acord cu Termenii și condițiile (versiunea 2) și cu Politica de confidențialitate (versiunea 1).",
      );
      expect(order.totalMinor).toBe(setup.input["expectedTotalMinor"]);
      // administrarea comenzii primește textul salvat, pe lângă versiune și moment
      const detail = await getAdminOrderDetail(h.tx, order.id, {
        pii: false,
        payments: false,
        emails: false,
      });
      expect(detail?.consent).toEqual({
        acceptedAt: NOW,
        version: "terms=2;privacy=1",
        text: order.termsConsentText,
      });
    });
  });

  it("o versiune publicată între afișare și plasare: CHECKOUT_CONSENT_CHANGED, nimic atins", async () => {
    await withLegal(async (h) => {
      await publishBoth(h);
      const setup = await prepared(h);
      const before = await stockOf(h, setup.product.variantId);
      await publishLegalForTest(h.tx, "privacy", clock);
      expect(await codeOf(h.checkout.place(setup.owner, setup.input))).toBe(
        "CHECKOUT_CONSENT_CHANGED",
      );
      await expectUntouched(h, setup, before);
    });
  });

  it("de la acordul provizoriu la cel pe versiuni, textul de azi e refuzat cu același cod", async () => {
    await withLegal(async (h) => {
      const setup = await prepared(h);
      const before = await stockOf(h, setup.product.variantId);
      await publishBoth(h);
      expect(await codeOf(h.checkout.place(setup.owner, setup.input))).toBe(
        "CHECKOUT_CONSENT_CHANGED",
      );
      await expectUntouched(h, setup, before);
    });
  });

  it("o publicare în timpul apelului de tarife, după prima verificare, e prinsă la scriere", async () => {
    let publish: (() => Promise<unknown>) | null = null;
    const provider: ShippingRateProvider = {
      name: "care-publică",
      quote: async (request) => {
        const run = publish;
        publish = null;
        await run?.();
        return new DemoShippingRateProvider().quote(request);
      },
    };
    await withLegal(
      async (h) => {
        await publishBoth(h);
        const setup = await prepared(h);
        const before = await stockOf(h, setup.product.variantId);
        publish = () => publishLegalForTest(h.tx, "terms", clock);
        expect(await codeOf(h.checkout.place(setup.owner, setup.input))).toBe(
          "CHECKOUT_CONSENT_CHANGED",
        );
        expect(publish).toBeNull();
        await expectUntouched(h, setup, before);
      },
      { provider },
    );
  });

  it("aceeași cerere repetată după o publicare întoarce comanda deja plasată, cu versiunea ei", async () => {
    await withLegal(async (h) => {
      await publishBoth(h);
      const setup = await prepared(h);
      const first = await h.checkout.place(setup.owner, setup.input);
      await publishLegalForTest(h.tx, "terms", clock);
      const again = await h.checkout.place(setup.owner, setup.input);
      expect(again).toMatchObject({ orderId: first.orderId, replayed: true });
      expect((await orderOf(h.tx, first.orderId)).termsConsentVersion).toBe("terms=1;privacy=1");
    });
  });
});
