import { describe, expect, it } from "vitest";
import type { Quantity } from "@ecom/shared";
import {
  computeAvailability,
  type AvailabilityInput,
  type ManagedInventory,
} from "../inventory/availability";
import { cardPurchaseAction, productPurchaseInput, type CardPurchaseInput } from "./card-purchase";
import { publicAvailabilityOfRow, type PublicAvailability } from "./public-availability";

/**
 * Ce buton primește cardul unui produs (mini-faza `card-adauga-in-cos`). Disponibilitatea cazurilor vine din regulile reale de
 * stoc (`computeAvailability`, aceleași ca la coș), nu din valori scrise de mână, ca «se poate cumpăra» să însemne același lucru.
 */
const q = (ticks: number): Quantity => BigInt(ticks) as Quantity;
const ONE = 10_000;

const stock = (over: Partial<AvailabilityInput> = {}): AvailabilityInput => ({
  isDigital: false,
  manageStock: false,
  stockStatus: "instock",
  allowBackorder: false,
  step: q(ONE),
  minSteps: null,
  inventory: null,
  defaultLowStockSteps: 2,
  leadTime: { productDays: null, brandDays: null, globalDays: 14 },
  ...over,
});

const inventory = (physicalTicks: number): ManagedInventory => ({
  physical: q(physicalTicks),
  committed: q(0),
  reserved: q(0),
  safetyBuffer: q(0),
  lowStockSteps: null,
});

const availability = (over: Partial<AvailabilityInput> = {}): PublicAvailability => {
  const result = computeAvailability(stock(over));
  return publicAvailabilityOfRow({ ...result, kind: result.branch });
};

const PRICE = { amount: 19_900, compareAt: null, isRange: false };

/** Produsul de bază: o singură variantă, cu preț, în stoc, fără date cerute înainte de cumpărare. */
const product = (over: Partial<CardPurchaseInput> = {}): CardPurchaseInput => ({
  variantId: "v1",
  price: PRICE,
  availability: availability(),
  purchaseInput: "quantity",
  ...over,
});

const ADD = { kind: "add", variantId: "v1" };
const CHOOSE = { kind: "choose" };
const NONE = { kind: "none" };

describe("cardPurchaseAction: «Adaugă în coș» (o singură variantă, cu preț, cumpărabilă direct)", () => {
  it("o variantă în stoc → «Adaugă în coș», cu ACEA variantă", () => {
    // așteptat: add v1
    expect(cardPurchaseAction(product())).toEqual(ADD);
    expect(cardPurchaseAction(product({ variantId: "alta" }))).toEqual({
      kind: "add",
      variantId: "alta",
    });
  });

  it("o variantă cu stoc limitat → «Adaugă în coș» (serverul verifică din nou stocul)", () => {
    // așteptat: starea publică «limited», add v1
    const limited = availability({ manageStock: true, inventory: inventory(2 * ONE) });
    expect(limited.state).toBe("limited");
    expect(cardPurchaseAction(product({ availability: limited }))).toEqual(ADD);
  });

  it("o variantă «La comandă» (negestionată sau gestionată cu comandă la epuizare) → «Adaugă în coș», ca pe pagina produsului", () => {
    // așteptat: add v1 în ambele ramuri; pagina produsului arată butonul la orice stare `purchasable`
    for (const onOrder of [
      availability({ stockStatus: "onbackorder" }),
      availability({ manageStock: true, allowBackorder: true, inventory: inventory(0) }),
    ]) {
      expect(onOrder.state).toBe("on_order");
      expect(cardPurchaseAction(product({ availability: onOrder }))).toEqual(ADD);
    }
  });

  it("un produs digital simplu → «Adaugă în coș» (nu cere nimic înainte de cumpărare; bifa legală e la finalizare)", () => {
    // așteptat: add v1
    const digital = availability({ isDigital: true });
    expect(digital.isDigital).toBe(true);
    expect(cardPurchaseAction(product({ availability: digital }))).toEqual(ADD);
  });

  it("pas de vânzare ≠ 1 și minim ≠ 1 → «Adaugă în coș»: cantitatea minimă o alege serverul", () => {
    // așteptat: add v1; 10 cutii de 2,03 mp în stoc, minimul 3 cutii
    const stepped = availability({
      manageStock: true,
      step: q(20_300),
      minSteps: 3,
      inventory: inventory(10 * 20_300),
    });
    expect(cardPurchaseAction(product({ availability: stepped }))).toEqual(ADD);
  });

  it("produs voluminos (oversized) → «Adaugă în coș»: clasa de transport nu schimbă adăugarea (restricția e la livrare)", () => {
    // așteptat: add v1; decizia nici nu primește clasa de transport
    expect(cardPurchaseAction(product())).toEqual(ADD);
  });
});

describe("cardPurchaseAction: «Alege opțiunile» (pagina produsului cere o decizie)", () => {
  it("mai multe variante → «Alege opțiunile»", () => {
    // așteptat: choose
    expect(cardPurchaseAction(product({ variantId: null }))).toEqual(CHOOSE);
    expect(
      cardPurchaseAction(product({ variantId: null, price: { ...PRICE, isRange: true } })),
    ).toEqual(CHOOSE);
  });

  it("voucherul cadou cu mai multe valori → «Alege opțiunile»", () => {
    // așteptat: choose
    expect(cardPurchaseAction(product({ variantId: null, purchaseInput: "details" }))).toEqual(
      CHOOSE,
    );
  });

  it("voucherul cadou cu o SINGURĂ valoare tot «Alege opțiunile»: cere destinatarul pe pagina lui", () => {
    // așteptat: choose, deși există o singură variantă
    expect(cardPurchaseAction(product({ purchaseInput: "details" }))).toEqual(CHOOSE);
  });

  it("produs digital care cere date înainte de cumpărare → «Alege opțiunile»", () => {
    // așteptat: choose
    expect(
      cardPurchaseAction(
        product({ availability: availability({ isDigital: true }), purchaseInput: "details" }),
      ),
    ).toEqual(CHOOSE);
  });

  it("fără informația despre datele cerute (intrare veche de cache) sau cu o valoare necunoscută → niciodată buton orb", () => {
    // așteptat: choose
    const stale: Partial<CardPurchaseInput> = product();
    delete stale.purchaseInput;
    expect(cardPurchaseAction(stale as CardPurchaseInput)).toEqual(CHOOSE);
    expect(
      cardPurchaseAction(
        product({ purchaseInput: "altceva" as CardPurchaseInput["purchaseInput"] }),
      ),
    ).toEqual(CHOOSE);
  });
});

describe("cardPurchaseAction: fără buton (nu se poate comanda)", () => {
  it("o variantă indisponibilă (epuizată sau gestionată fără stoc) → niciun buton", () => {
    // așteptat: none
    for (const gone of [
      availability({ stockStatus: "outofstock" }),
      availability({ manageStock: true, inventory: inventory(0) }),
    ]) {
      expect(gone.purchasable).toBe(false);
      expect(cardPurchaseAction(product({ availability: gone }))).toEqual(NONE);
    }
  });

  it("stoc sub cantitatea minimă comandabilă → indisponibil → niciun buton", () => {
    // așteptat: none; 2 cutii în stoc, minimul 3
    const below = availability({ manageStock: true, minSteps: 3, inventory: inventory(2 * ONE) });
    expect(cardPurchaseAction(product({ availability: below }))).toEqual(NONE);
  });

  it("mai multe variante, toate indisponibile → niciun buton (nu «Alege opțiunile»)", () => {
    // așteptat: none
    expect(
      cardPurchaseAction(
        product({ variantId: null, availability: availability({ stockStatus: "outofstock" }) }),
      ),
    ).toEqual(NONE);
  });

  it("fără preț (lipsă sau 0) → niciun buton", () => {
    // așteptat: none
    expect(cardPurchaseAction(product({ price: null }))).toEqual(NONE);
    expect(cardPurchaseAction(product({ price: { ...PRICE, amount: 0 } }))).toEqual(NONE);
    expect(cardPurchaseAction(product({ variantId: null, price: null }))).toEqual(NONE);
  });

  it("voucher cadou care nu se poate vinde → niciun buton", () => {
    // așteptat: none
    expect(cardPurchaseAction(product({ variantId: null, purchaseInput: "closed" }))).toEqual(NONE);
    expect(cardPurchaseAction(product({ purchaseInput: "closed" }))).toEqual(NONE);
  });

  it("mai multe variante cu prețuri diferite, cea mai ieftină cu 0 → «Alege opțiunile» (există variante cu preț)", () => {
    // așteptat: choose
    expect(
      cardPurchaseAction(
        product({ variantId: null, price: { amount: 0, compareAt: null, isRange: true } }),
      ),
    ).toEqual(CHOOSE);
  });
});

describe("productPurchaseInput: ce cere pagina produsului, în afară de cantitate", () => {
  const closed = { sellable: false, denominations: [20_000] };
  const open = { sellable: true, denominations: [20_000, 50_000] };

  it("un produs obișnuit (fizic sau digital) cere doar cantitatea", () => {
    expect(productPurchaseInput({ isGiftVoucher: false, prices: [100], vouchers: null })).toBe(
      "quantity",
    );
  });

  it("voucherul cadou cere datele destinatarului cât se poate vinde", () => {
    expect(
      productPurchaseInput({ isGiftVoucher: true, prices: [20_000, 50_000], vouchers: open }),
    ).toBe("details");
  });

  it("voucherul cadou e închis cât voucherele nu se vând sau nicio valoare a lui nu mai e în setări", () => {
    expect(productPurchaseInput({ isGiftVoucher: true, prices: [20_000], vouchers: closed })).toBe(
      "closed",
    );
    expect(productPurchaseInput({ isGiftVoucher: true, prices: [30_000], vouchers: open })).toBe(
      "closed",
    );
    expect(productPurchaseInput({ isGiftVoucher: true, prices: [20_000], vouchers: null })).toBe(
      "closed",
    );
  });
});
