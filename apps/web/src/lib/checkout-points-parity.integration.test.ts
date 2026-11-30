import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import {
  LOYALTY_PORTS,
  createManualShipment,
  grantOrderPoints,
  markBankTransferPaid,
  markOrderPickedUp,
  markShipmentDelivered,
  type CartOwner,
} from "@ecom/core";
import {
  NOW,
  harness,
  orderOf,
  q,
  type Harness,
} from "../../../../packages/core/src/test-utils/checkout-fixtures";
import {
  billingAddress,
  destination,
  digitalOnlyInput,
  mixedInput,
  userWorld,
} from "../../../../packages/core/src/test-utils/digital-checkout";
import {
  enableLoyalty,
  givePoints,
  putInGroup,
} from "../../../../packages/core/src/test-utils/loyalty-fixtures";
import { toCheckoutPreviewDto } from "./checkout-dto";

/**
 * PARITATEA punctelor din checkout (mini-faza `ridicare-incasare`; o diferență = S1): numărul citit din textul pe care îl vede
 * cumpărătorul («Vei primi X puncte» sau, la oaspete, «Creează cont și primești X puncte») este exact numărul de puncte acordate
 * efectiv comenzii plasate cu același coș, după plată, livrare și fereastra de retur. Pe Postgres real, cu ceas injectat.
 */
const db = getDb();
afterAll(() => db.$disconnect());

type Buyer = "guest" | "standard" | "fidel" | "vip" | "partner" | "nogroup";
type Delivery = "courier" | "pickup" | "digital";

interface Line {
  price: number;
  quantity?: string;
  step?: string;
  digital?: boolean;
  salePrice?: number;
}

interface Cart {
  name: string;
  buyer: Buyer;
  delivery: Delivery;
  lines: Line[];
  usePoints?: number;
  loyalty?: Record<string, unknown>;
}

const GROUPS = {
  standard: { pricingType: "none", earnsLoyaltyPoints: true },
  fidel: { pricingType: "discount", discountBps: 500, earnsLoyaltyPoints: true },
  vip: { pricingType: "discount", discountBps: 700, earnsLoyaltyPoints: true },
  partner: { pricingType: "cost_plus", markupBps: 1200, earnsLoyaltyPoints: false },
} as const;

const one = (price: number, over: Partial<Line> = {}): Line[] => [{ price, ...over }];

const CARTS: Cart[] = [
  {
    name: "01 curier, fără puncte folosite",
    buyer: "nogroup",
    delivery: "courier",
    lines: one(30_000),
  },
  {
    name: "02 ridicare (fără transport)",
    buyer: "nogroup",
    delivery: "pickup",
    lines: one(30_000),
  },
  {
    name: "03 la un ban sub 100 lei: nimic",
    buyer: "nogroup",
    delivery: "courier",
    lines: one(9_999),
  },
  {
    name: "04 exact 100 lei: un punct, deși transportul ar duce totalul peste",
    buyer: "nogroup",
    delivery: "courier",
    lines: one(10_000),
  },
  {
    name: "05 199,99 lei: floor, nu rotunjire",
    buyer: "standard",
    delivery: "courier",
    lines: one(19_999),
  },
  {
    name: "06 mai multe linii cu fracțiuni",
    buyer: "standard",
    delivery: "pickup",
    lines: [
      { price: 3_333, quantity: "7" },
      { price: 12_345, quantity: "3" },
    ],
  },
  {
    name: "07 cantitate zecimală",
    buyer: "nogroup",
    delivery: "courier",
    lines: one(12_345, { step: "0,3", quantity: "6,3" }),
  },
  {
    name: "08 puncte folosite, curier",
    buyer: "nogroup",
    delivery: "courier",
    lines: one(80_000),
    usePoints: 137,
  },
  {
    name: "09 puncte folosite, ridicare",
    buyer: "standard",
    delivery: "pickup",
    lines: one(80_000),
    usePoints: 201,
  },
  {
    name: "10 puncte folosite până sub un punct de primit",
    buyer: "nogroup",
    delivery: "courier",
    lines: one(30_000),
    usePoints: 250,
  },
  {
    name: "11 puncte la maxim",
    buyer: "nogroup",
    delivery: "courier",
    lines: one(30_000),
    usePoints: 300,
  },
  { name: "12 Fidel, curier", buyer: "fidel", delivery: "courier", lines: one(105_000) },
  {
    name: "13 Fidel cu puncte folosite",
    buyer: "fidel",
    delivery: "courier",
    lines: one(105_000),
    usePoints: 99,
  },
  { name: "14 VIP, ridicare", buyer: "vip", delivery: "pickup", lines: one(107_500) },
  {
    name: "15 VIP cu puncte folosite",
    buyer: "vip",
    delivery: "pickup",
    lines: [{ price: 50_000 }, { price: 60_000 }],
    usePoints: 123,
  },
  {
    name: "16 Partener, curier: nimic",
    buyer: "partner",
    delivery: "courier",
    lines: one(200_000),
  },
  {
    name: "17 Partener cu puncte folosite: nimic de primit",
    buyer: "partner",
    delivery: "pickup",
    lines: one(200_000),
    usePoints: 100,
  },
  { name: "18 oaspete, curier", buyer: "guest", delivery: "courier", lines: one(45_000) },
  {
    name: "19 oaspete, ridicare, două linii",
    buyer: "guest",
    delivery: "pickup",
    lines: [{ price: 45_000 }, { price: 55_001 }],
  },
  { name: "20 oaspete sub 100 lei: nimic", buyer: "guest", delivery: "courier", lines: one(5_000) },
  {
    name: "21 promoție care acumulează",
    buyer: "nogroup",
    delivery: "courier",
    lines: [{ price: 40_000, salePrice: 25_000 }, { price: 10_000 }],
  },
  {
    name: "22 promoțiile excluse de la acumulare",
    buyer: "nogroup",
    delivery: "courier",
    lines: [{ price: 40_000, salePrice: 25_000 }, { price: 20_000 }],
    loyalty: { earnOnDiscountedItems: false },
  },
  {
    name: "23 doar promoții excluse: nimic",
    buyer: "standard",
    delivery: "pickup",
    lines: one(40_000, { salePrice: 25_000 }),
    loyalty: { earnOnDiscountedItems: false },
  },
  {
    name: "24 coș 100% digital",
    buyer: "nogroup",
    delivery: "digital",
    lines: one(30_000, { digital: true }),
  },
  {
    name: "25 coș mixt cu puncte folosite",
    buyer: "standard",
    delivery: "courier",
    lines: [{ price: 30_000 }, { price: 15_000, digital: true }],
    usePoints: 77,
  },
  {
    name: "26 alt prag de acumulare (un punct la 50 lei)",
    buyer: "nogroup",
    delivery: "courier",
    lines: one(30_000),
    loyalty: { earnRate: 5_000 },
  },
];

/** Numărul de puncte din textul afișat; `0` când nu se afișează nimic. Textul trebuie să fie exact cel cerut. */
function shownPoints(note: string | null | undefined, guest: boolean): number {
  if (!note) return 0;
  const pattern = guest
    ? /^Creează cont și primești (\d+) (?:de )?punct(?:e)?$/
    : /^Vei primi (\d+) (?:de )?punct(?:e)?$/;
  const found = pattern.exec(note);
  expect(found, note).not.toBeNull();
  return Number(found![1]);
}

const LIMITS = { codMaxIndividualMinor: 1_000_000, codMaxCompanyMinor: 500_000 };
const FORMAT = { currency: "RON", locale: "ro-RO" };

interface Item {
  variantId: string;
  quantity?: string;
}

/** Produsele coșului, create o singură dată (și programul pornit cu setările coșului). */
async function createProducts(h: Harness, cart: Cart): Promise<Item[]> {
  await enableLoyalty(h.tx, cart.loyalty ?? {});
  const items: Item[] = [];
  for (const line of cart.lines) {
    const product = await h.product({
      price: line.price,
      ...(line.step ? { step: line.step } : {}),
      ...(line.digital ? { type: "digital" as const, manageStock: false } : {}),
    });
    await h.tx.productVariant.update({
      where: { id: product.variantId },
      data: {
        costPrice: Math.floor(line.price * 0.6),
        ...(line.salePrice !== undefined
          ? {
              salePrice: line.salePrice,
              saleStartsAt: new Date(NOW.getTime() - 86_400_000),
              saleEndsAt: new Date(NOW.getTime() + 86_400_000),
            }
          : {}),
      },
    });
    items.push({
      variantId: product.variantId,
      ...(line.quantity ? { quantity: line.quantity } : {}),
    });
  }
  return items;
}

/** Coșul unui cumpărător, cu aceleași produse. */
async function cartFor(h: Harness, cart: Cart, buyer: Buyer, items: Item[]) {
  let owner: CartOwner;
  let userId = "";
  if (buyer === "guest") {
    owner = await h.fill(
      items.map((i) => ({
        variantId: i.variantId,
        ...(i.quantity ? { quantity: q(i.quantity) } : {}),
      })),
    );
  } else {
    const world = await userWorld(h);
    owner = world.owner;
    userId = world.userId;
    if (buyer !== "nogroup") await putInGroup(h.tx, userId, GROUPS[buyer]);
    if (cart.usePoints) await givePoints(h.tx, userId, 500);
    for (const item of items) {
      await h.cart.add(owner, {
        variantId: item.variantId,
        quantity: item.quantity ? q(item.quantity) : "minimum",
      });
    }
  }
  return { owner, userId };
}

/** Previzualizarea finală a checkout-ului (oferta aleasă, punctele alese), trecută prin textele interfeței. */
async function shownAtCheckout(h: Harness, cart: Cart, owner: CartOwner) {
  const where = cart.delivery === "digital" ? null : destination(h);
  const method = "bank_transfer" as const;
  const first = await h.checkout.preview({ owner, destination: where, paymentMethod: method });
  const offer = first.shipping?.offers.find((o) =>
    cart.delivery === "pickup" ? o.kind === "pickup" : o.kind !== "pickup",
  );
  const preview = await h.checkout.preview({
    owner,
    destination: where,
    ...(offer ? { offerCode: offer.code } : {}),
    paymentMethod: method,
    ...(cart.usePoints ? { loyaltyPoints: cart.usePoints } : {}),
  });
  const dto = toCheckoutPreviewDto(preview, FORMAT, LIMITS, { isCompany: false });
  return { preview, offer, note: dto.loyalty?.note ?? null };
}

/** Plasează coșul, îl plătește, îl livrează și întoarce punctele acordate la termen (0 dacă nu se acordă nimic). */
async function grantedFor(h: Harness, cart: Cart, owner: CartOwner, userId: string) {
  const { preview, offer } = await shownAtCheckout(h, cart, owner);
  const over = {
    paymentMethod: "bank_transfer",
    expectedTotalMinor: preview.totals!.totalMinor,
    ...(offer ? { shippingOfferCode: offer.code } : {}),
    ...(cart.usePoints ? { loyaltyPoints: cart.usePoints } : {}),
  };
  const world = { h, owner, userId };
  const hasDigital = cart.lines.some((l) => l.digital);
  const input =
    cart.delivery === "digital"
      ? await digitalOnlyInput(world, {
          ...over,
          billing: { sameAsShipping: false, address: billingAddress(h) },
        })
      : hasDigital
        ? await mixedInput(world, over)
        : await h.input(owner, over);
  const { orderId } = await h.checkout.place(owner, input);
  const total = (await orderOf(h.tx, orderId)).totalMinor;
  const actor = { actorLabel: "admin", now: NOW };
  await markBankTransferPaid(h.tx, orderId, {
    amountMinor: total,
    reference: "OP 1",
    ...actor,
  });
  if (cart.delivery === "pickup") await markOrderPickedUp(h.tx, orderId, "admin", NOW);
  if (cart.delivery === "courier") {
    const shipment = await createManualShipment(h.tx, orderId, {
      ...actor,
      carrier: "Transportator",
      awb: `PCT-${orderId.slice(-8)}`,
    });
    await markShipmentDelivered(h.tx, shipment.shipmentId, actor);
  }
  const order = await orderOf(h.tx, orderId);
  const due = order.loyaltyEarnDueAt ?? new Date(Date.now() + 400 * 86_400_000);
  return (await grantOrderPoints(h.tx, orderId, due, LOYALTY_PORTS)) ?? 0;
}

const results: number[] = [];

describe("punctele afișate în checkout = punctele acordate comenzii", () => {
  it("are cel puțin 20 de coșuri, cu nume unice, și toate tipurile de cumpărător", () => {
    expect(CARTS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(CARTS.map((c) => c.name)).size).toBe(CARTS.length);
    for (const buyer of ["guest", "standard", "fidel", "vip", "partner"]) {
      expect(
        CARTS.some((c) => c.buyer === buyer),
        buyer,
      ).toBe(true);
    }
  });

  for (const cart of CARTS) {
    it(cart.name, { timeout: 60_000 }, async () => {
      await harness(
        async (h) => {
          const items = await createProducts(h, cart);
          const first = await cartFor(h, cart, cart.buyer, items);
          const { note, preview } = await shownAtCheckout(h, cart, first.owner);
          const shown = shownPoints(note, cart.buyer === "guest");
          if (cart.usePoints) expect(preview.loyalty?.appliedPoints).toBe(cart.usePoints);
          const granted = await grantedFor(h, cart, first.owner, first.userId);
          if (cart.buyer === "guest") {
            // oaspetele nu primește nimic; promisiunea e pentru un cont: ACELEAȘI produse, comandate cu cont
            expect(granted).toBe(0);
            const account = await cartFor(h, cart, "nogroup", items);
            expect(await grantedFor(h, cart, account.owner, account.userId)).toBe(shown);
          } else {
            expect(granted).toBe(shown);
          }
          if (cart.buyer === "partner") expect(note).toBeNull();
          results.push(shown);
        },
        {
          ...(cart.lines.some((l) => l.salePrice !== undefined)
            ? { cart: { showSalePricing: true } }
            : {}),
        },
      );
    });
  }

  it("verificarea are miez: și coșuri cu puncte, și coșuri fără", () => {
    expect(results.filter((points) => points > 0).length).toBeGreaterThanOrEqual(18);
    expect(results.filter((points) => points === 0).length).toBeGreaterThanOrEqual(4);
  });
});

describe("când se afișează și ce se schimbă", () => {
  const cart: Cart = {
    name: "cursor",
    buyer: "nogroup",
    delivery: "courier",
    lines: [{ price: 80_000 }],
  };

  it("cursorul de puncte schimbă valoarea afișată (pe banii rămași, fără transport)", async () => {
    await harness(async (h) => {
      const items = await createProducts(h, cart);
      const world = await cartFor(h, { ...cart, usePoints: 1 }, "nogroup", items);
      const at = async (points: number) =>
        shownPoints(
          (await shownAtCheckout(h, { ...cart, usePoints: points }, world.owner)).note,
          false,
        );
      expect([await at(10), await at(101), await at(400)]).toEqual([7, 6, 4]);
    });
  });

  it("programul oprit: nimic despre puncte", async () => {
    await harness(async (h) => {
      const world = await userWorld(h);
      const product = await h.product({ price: 80_000 });
      await h.cart.add(world.owner, { variantId: product.variantId, quantity: "minimum" });
      const shown = await shownAtCheckout(h, cart, world.owner);
      expect(shown.preview.loyalty).toBeUndefined();
      expect(shown.note).toBeNull();
    });
  });

  it("fără scurgere între grupuri: previzualizări alternate cu același serviciu dau fiecare valoarea ei", async () => {
    await harness(async (h) => {
      await enableLoyalty(h.tx);
      const product = await h.product({ price: 100_000 });
      await h.tx.productVariant.update({
        where: { id: product.variantId },
        data: { costPrice: 60_000 },
      });
      const owners: CartOwner[] = [];
      for (const group of ["standard", "vip", "partner"] as const) {
        const world = await userWorld(h);
        await putInGroup(h.tx, world.userId, GROUPS[group]);
        await h.cart.add(world.owner, { variantId: product.variantId, quantity: "minimum" });
        owners.push(world.owner);
      }
      const seen: Array<string | null> = [];
      for (const index of [0, 1, 2, 1, 0, 2]) {
        seen.push((await shownAtCheckout(h, cart, owners[index] as CartOwner)).note);
      }
      expect(seen).toEqual([
        "Vei primi 10 puncte",
        "Vei primi 9 puncte",
        null,
        "Vei primi 9 puncte",
        "Vei primi 10 puncte",
        null,
      ]);
    });
  });
});
