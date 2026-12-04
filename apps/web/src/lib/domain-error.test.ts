import { describe, expect, it, vi } from "vitest";
import { isDomainError, isValidationError } from "./domain-error";

/**
 * Recunoașterea erorilor de domeniu indiferent de COPIA claselor. În build-ul de producție pagina și acțiunea au copii
 * separate ale acelorași clase, iar un serviciu creat de una aruncă erori pe care `instanceof` din cealaltă nu le
 * recunoaște. Aici cele două copii se obțin încărcând modulele de două ori.
 */
async function copy() {
  vi.resetModules();
  const [shared, core] = await Promise.all([import("@ecom/shared"), import("@ecom/core")]);
  return { ...shared, ...core };
}

// modulele se încarcă de mai multe ori: durează mai mult decât un test obișnuit
describe("isDomainError: aceeași eroare, oricare ar fi copia claselor", { timeout: 60_000 }, () => {
  it("recunoaște erorile aruncate de oricare dintre cele două copii", async () => {
    const first = await copy();
    const second = await copy();
    // chiar sunt două copii: `instanceof` între ele dă fals (defectul pe care îl ocolește helper-ul)
    expect(first.DomainError).not.toBe(second.DomainError);
    expect(new first.OrderError("ORDER_TOTAL_CHANGED", "x") instanceof second.DomainError).toBe(
      false,
    );

    for (const one of [first, second]) {
      const errors = [
        new one.DomainError("ORDER_PAYMENT_METHOD_UNAVAILABLE", "x", { method: "cod" }),
        new one.DomainError("STOCK_INSUFFICIENT", "x"),
        new one.ValidationError("x", { field: "consent" }),
        new one.IntegrationError("SHIPPING_REFUSED", "x"),
        new one.OrderError("ORDER_TOTAL_CHANGED", "x"),
        new one.OfferError("OFFER_CARD_UNAVAILABLE", "x"),
        new one.VoucherError("VOUCHER_INVALID", "x"),
        new one.CartError({ reason: "unavailable" }),
      ];
      for (const error of errors) {
        expect(isDomainError(error), error.code).toBe(true);
      }
      expect(isValidationError(new one.ValidationError("x"))).toBe(true);
      expect(isValidationError(new one.OrderError("ORDER_TOTAL_CHANGED", "x"))).toBe(false);
    }
  });

  it("păstrează codul și detaliile", async () => {
    const one = await copy();
    const error: unknown = new one.ValidationError("x", { issues: [{ path: "consent" }] });
    if (!isDomainError(error)) throw new Error("nerecunoscută");
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.details).toEqual({ issues: [{ path: "consent" }] });
  });

  it("codurile refuzurilor de la comandă au toate forma recunoscută", async () => {
    const one = await copy();
    expect(one.ORDER_ERROR_CODES.length).toBeGreaterThan(20);
    for (const code of one.ORDER_ERROR_CODES) {
      expect(isDomainError(new one.OrderError(code, "x")), code).toBe(true);
    }
  });

  it("o eroare de sistem, a bazei sau a bibliotecilor NU trece drept eroare de domeniu (se loghează ca neașteptată)", () => {
    const system = (extra: Record<string, unknown>) => Object.assign(new Error("x"), extra);
    for (const other of [
      new Error("x"),
      system({ code: "ENOENT" }),
      system({ code: "ECONNREFUSED", details: "x" }),
      system({ code: "ERR_INVALID_ARG_TYPE" }),
      system({ code: "P2002", meta: {} }),
      system({ code: "23505", detail: "x" }),
      system({ code: 14, details: "gRPC" }),
      system({ details: "x" }),
      // forma potrivită, dar nu e un Error
      { code: "ORDER_TOTAL_CHANGED", details: undefined, message: "x" },
      "ORDER_TOTAL_CHANGED",
      null,
      undefined,
    ]) {
      expect(isDomainError(other)).toBe(false);
      expect(isValidationError(other)).toBe(false);
    }
  });
});
