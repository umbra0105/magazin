import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { NOW, harness, orderOf } from "../test-utils/checkout-fixtures";
import { digitalOnlyInput, mixedInput } from "../test-utils/digital-checkout";
import {
  COMPANY,
  SCENARIOS,
  VARIANTS,
  fillFor,
  saleWindow,
  type Scenario,
  type Variant,
} from "../test-utils/parity-scenarios";

/**
 * TESTUL DE PARITATE al Fazei 15 (docs/20, CLAUDE.md «Prețuri»; S1 la orice diferență): coșuri FĂRĂ grup de clienți, plasate pe
 * Postgres real, cu toate valorile numerice ale previzualizării și ale comenzii (subtotal, reduceri, transport, taxă de
 * ramburs, TVA, total, linii, plăți, rezervări și angajări de stoc) comparate cu un fișier-fixture înregistrat pe `main`
 * NESCHIMBAT, ÎNAINTE de orice modificare în motor, coș sau checkout. Fixture-ul nu conține date calendaristice, ceasuri sau
 * identificatori: doar numere, coduri și durate (față de ceasul injectat `NOW`).
 *
 * Variante de cumpărător (aceleași coșuri, ACELEAȘI rezultate):
 *   - `guest`: oaspete;
 *   - `user`: client cu cont, fără grup;
 *   - `standard`: client cu cont în grupul «Client standard» (se adaugă după schema grupurilor; rezultatul trebuie să fie
 *     IDENTIC cu cel al variantei `user`).
 *
 * Faza 15b (loialitate) a EXTINS testul ÎNAINTE de orice modificare în motor, pe codul identic cu `main` (`acf6ac7`): coșurile
 * 36–48 (digitale, mixte, limite de ramburs, prag de transport cu prețuri de grup) și variantele `fidel`, `vip` și `partner`
 * (grupuri create în tranzacția testului; la `partner`, variantele primesc un preț de intrare). Cele 35 de coșuri vechi ale
 * variantelor `guest` și `user` au rămas în fixture exact cum erau (dovada: diff-ul fixture-ului conține doar adăugiri).
 *
 * Înregistrare (doar pe cod neschimbat, de mână): `PARITY_RECORD=1`.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const FIXTURE_URL = new URL("./group-parity.fixture.json", import.meta.url);
const RECORD = process.env["PARITY_RECORD"] === "1";
type RecordedVariant = Exclude<Variant, "standard">;
/** Clientul din «Client standard» se compară cu «user»; celelalte variante au înregistrarea lor. */
const FIXTURE_OF: Record<Variant, RecordedVariant> = {
  guest: "guest",
  user: "user",
  standard: "user",
  fidel: "fidel",
  vip: "vip",
  partner: "partner",
};
const RECORDED: readonly RecordedVariant[] = ["guest", "user", "fidel", "vip", "partner"];

const jsonSafe = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_key, item) => (typeof item === "bigint" ? item.toString() : item)),
  );

const offsetMs = (date: Date | null): number | null =>
  date ? date.getTime() - NOW.getTime() : null;

async function runScenario(scenario: Scenario, variant: Variant): Promise<unknown> {
  return harness(
    async (h) => {
      const variants: string[] = [];
      for (const entry of scenario.products) {
        const product = await h.product(entry.opts ?? {});
        variants.push(product.variantId);
        if (entry.salePriceMinor !== undefined) {
          const { start, end } = saleWindow(entry.window);
          await h.tx.productVariant.update({
            where: { id: product.variantId },
            data: { salePrice: entry.salePriceMinor, saleStartsAt: start, saleEndsAt: end },
          });
        }
      }
      if (variant === "partner") {
        for (const [index, entry] of scenario.products.entries()) {
          const price = entry.opts?.price ?? 19_900;
          await h.tx.productVariant.update({
            where: { id: variants[index] as string },
            data: { costPrice: entry.costMinor ?? Math.floor((price * 60) / 100) },
          });
        }
      }
      const digitalCount = scenario.products.filter((e) => e.opts?.type === "digital").length;
      const digitalOnly = digitalCount === scenario.products.length;
      const { owner } = await fillFor(
        h,
        variant,
        scenario.products.map((entry, index) => ({
          variantId: variants[index] as string,
          ...(entry.quantity ? { quantity: entry.quantity } : {}),
        })),
      );
      const destination = {
        countyCode: h.geo.countyCode,
        localityCode: h.geo.localityCode,
        postalCode: "123456",
      };
      const payment = scenario.payment ?? "cod";
      const vatId = scenario.company ? COMPANY.vatId : null;

      // coșul 100% digital nu are destinație și nici oferte de livrare
      const where = digitalOnly ? null : destination;
      const first = await h.checkout.preview({
        owner,
        destination: where,
        paymentMethod: payment,
        vatId,
      });
      const offers = first.shipping?.offers ?? [];
      const wish = scenario.offer ?? "cheapest";
      const chosen =
        wish === "cheapest"
          ? offers.find((offer) => offer.kind !== "pickup")
          : offers.find((offer) => offer.kind === wish);
      const offerCode = chosen?.code ?? "lipsă";

      const preview = await h.checkout.preview({
        owner,
        destination: where,
        offerCode,
        paymentMethod: payment,
        vatId,
      });
      const previewRecord = {
        blocked: preview.blocked?.code ?? null,
        taxRateBps: preview.taxRateBps,
        cart: {
          totals: preview.view.totals,
          canCheckout: preview.view.canCheckout,
          leadTime: preview.view.leadTime ? { days: preview.view.leadTime.days } : null,
          freeShipping: preview.view.freeShipping,
          lines: preview.view.lines.map((line) => ({
            quantityTicks: line.quantityTicks,
            state: line.state,
            leadTimeDays: line.leadTimeDays,
            remainingSteps: line.remainingSteps,
            issues: line.issues,
            included: line.included,
            pricing: line.pricing
              ? {
                  unitPriceMinor: line.pricing.unitPriceMinor,
                  totalMinor: line.pricing.totalMinor,
                  netMinor: line.pricing.netMinor,
                  vatMinor: line.pricing.vatMinor,
                  taxRateBps: line.pricing.taxRateBps,
                }
              : null,
          })),
        },
        shipping: preview.shipping
          ? {
              offers: preview.shipping.offers.map((offer) => ({
                code: offer.code,
                kind: offer.kind,
                priceMinor: offer.priceMinor,
                codFeeMinor: offer.codFeeMinor,
                estimatedDays: offer.estimatedDays,
                freeShipping: offer.freeShipping,
                source: offer.source,
              })),
              fallbackUsed: preview.shipping.fallbackUsed,
              providerProblem: preview.shipping.providerProblem,
              freeShipping: preview.shipping.freeShipping,
              incomplete: preview.shipping.incomplete,
              transport: preview.shipping.transport,
            }
          : null,
        selectedOffer: preview.selectedOffer?.code ?? null,
        methods: preview.methods,
        totals: preview.totals,
      };

      const extra = {
        paymentMethod: payment,
        ...(scenario.company ? { company: COMPANY } : {}),
      };
      const world = { h, userId: "", owner };
      const input = digitalOnly
        ? await digitalOnlyInput(world, extra)
        : digitalCount > 0
          ? await mixedInput(world, { ...extra, shippingOfferCode: offerCode })
          : await h.input(owner, { ...extra, shippingOfferCode: offerCode });
      let placed: unknown;
      try {
        const result = await h.checkout.place(owner, input);
        const order = await orderOf(h.tx, result.orderId);
        const stock = await h.tx.inventoryItem.findMany({
          where: { variantId: { in: variants }, warehouseId: h.ctx.warehouseId },
          select: { variantId: true, physical: true, committed: true, reserved: true },
        });
        const stockOf = (variantId: string) => stock.find((item) => item.variantId === variantId);
        placed = {
          kind: "placed",
          replayed: result.replayed,
          hasPaymentId: result.paymentId !== null,
          order: {
            status: order.status,
            paymentStatus: order.paymentStatus,
            fulfillmentStatus: order.fulfillmentStatus,
            subtotalMinor: order.subtotalMinor,
            discountMinor: order.discountMinor,
            shippingMinor: order.shippingMinor,
            codFeeMinor: order.codFeeMinor,
            shippingTaxMinor: order.shippingTaxMinor,
            codFeeTaxMinor: order.codFeeTaxMinor,
            taxMinor: order.taxMinor,
            totalMinor: order.totalMinor,
            taxRateBps: order.taxRateBps,
            groupPricingType: order.groupPricingType,
            currency: order.currency,
            shippingMethodCode: order.shippingMethodCode,
            shippingSnapshot: order.shippingSnapshot,
            paymentMethod: order.paymentMethod,
            installationRequested: order.installationRequested,
            hasCustomer: order.customerId !== null,
            digitalConsentAt: order.digitalConsentAt,
            digitalConsentText: order.digitalConsentText,
            digitalConsentVersion: order.digitalConsentVersion,
            reservationOffsetMs: offsetMs(order.reservationExpiresAt),
            retryDeadlineOffsetMs: offsetMs(order.paymentRetryDeadlineAt),
            confirmedOffsetMs: offsetMs(order.confirmedAt),
          },
          lines: order.lines
            .slice()
            // ordine DETERMINISTĂ după conținut: preț unitar descrescător, apoi cantitate, apoi total
            .sort(
              (a, b) =>
                b.unitPriceMinor - a.unitPriceMinor ||
                Number(BigInt(a.quantity) - BigInt(b.quantity)) ||
                b.lineTotalMinor - a.lineTotalMinor,
            )
            .map((line) => ({
              quantity: line.quantity,
              unitSymbol: line.unitSymbol,
              unitDecimals: line.unitDecimals,
              unitPriceMinor: line.unitPriceMinor,
              discountMinor: line.discountMinor,
              lineTotalMinor: line.lineTotalMinor,
              netMinor: line.netMinor,
              taxMinor: line.taxMinor,
              taxRateBps: line.taxRateBps,
              stockState: line.stockState,
              leadTimeDays: line.leadTimeDays,
              shippingClass: line.shippingClass,
              isDigital: line.isDigital,
            })),
          addressKinds: order.addresses.map((address) => address.kind).sort(),
          payments: order.payments.map((payment) => ({
            provider: payment.provider,
            method: payment.method,
            status: payment.status,
            amountMinor: payment.amountMinor,
            attemptNo: payment.attemptNo,
            mode: payment.mode,
          })),
          events: order.events.map((event) => event.type),
          commitments: order.stockCommitments
            .map((commitment) => ({ quantity: commitment.quantity, status: commitment.status }))
            .sort((a, b) => String(a.quantity).localeCompare(String(b.quantity))),
          reservations: order.stockReservations
            .map((reservation) => ({
              quantity: reservation.quantity,
              status: reservation.status,
              expiresOffsetMs: offsetMs(reservation.expiresAt),
            }))
            .sort((a, b) => String(a.quantity).localeCompare(String(b.quantity))),
          inventory: variants.map((variantId) => {
            const item = stockOf(variantId);
            return item
              ? { physical: item.physical, committed: item.committed, reserved: item.reserved }
              : null;
          }),
          cartAfter: (await h.cart.view(owner)).lines.length,
        };
      } catch (error) {
        placed = { kind: "refused", code: (error as { code?: string }).code ?? "fără cod" };
      }
      return jsonSafe({ preview: previewRecord, placed });
    },
    {
      ...(scenario.settings ? { settings: scenario.settings } : {}),
      ...(scenario.shipping ? { shipping: scenario.shipping } : {}),
      ...(scenario.cart ? { cart: scenario.cart } : {}),
    },
  );
}

type Fixture = Record<string, Record<string, unknown>>;
const recorded: Fixture = {};

afterAll(() => {
  if (!RECORD) return;
  const sorted = Object.fromEntries(
    Object.entries(recorded)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([variant, entries]) => [
        variant,
        Object.fromEntries(Object.entries(entries).sort(([a], [b]) => a.localeCompare(b))),
      ]),
  );
  writeFileSync(fileURLToPath(FIXTURE_URL), `${JSON.stringify(sorted, null, 2)}\n`);
});

const readFixture = (): Fixture =>
  JSON.parse(readFileSync(fileURLToPath(FIXTURE_URL), "utf8")) as Fixture;

describe("paritatea cu `main` pentru coșuri fără grup (Faza 15)", () => {
  it("are cel puțin 40 de coșuri, cu nume unice", () => {
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(SCENARIOS.map((scenario) => scenario.name)).size).toBe(SCENARIOS.length);
  });

  for (const variant of VARIANTS) {
    for (const scenario of SCENARIOS) {
      it(`[${variant}] ${scenario.name}`, async () => {
        const actual = await runScenario(scenario, variant);
        if (RECORD) {
          if (variant !== "standard") (recorded[variant] ??= {})[scenario.name] = actual;
          return;
        }
        const fixture = readFixture();
        const frozen = fixture[FIXTURE_OF[variant]]?.[scenario.name];
        expect(frozen, "scenariul lipsește din fixture").toBeDefined();
        expect(actual).toEqual(frozen);
      });
    }
  }

  it("fixture-ul are exact variantele și scenariile din test", () => {
    if (RECORD) return;
    const fixture = readFixture();
    expect(Object.keys(fixture).sort()).toEqual([...RECORDED].sort());
    for (const variant of RECORDED) {
      expect(Object.keys(fixture[variant] ?? {}).sort()).toEqual(
        SCENARIOS.map((scenario) => scenario.name).sort(),
      );
    }
  });

  it("fixture-ul nu e gol: comenzi plasate și refuzate, cu și fără promoție", () => {
    if (RECORD) return;
    const fixture = readFixture();
    for (const variant of RECORDED) {
      const entries = Object.values(fixture[variant] ?? {}) as Array<{ placed: { kind: string } }>;
      expect(
        entries.filter((entry) => entry.placed.kind === "placed").length,
      ).toBeGreaterThanOrEqual(24);
      expect(entries.some((entry) => entry.placed.kind === "refused")).toBe(true);
    }
  });
});
