import { describe, expect, it } from "vitest";
import { loggableCheckoutError } from "./voucher-loggable";

/**
 * Erorile checkout-ului cu voucher în loguri (Faza 15c, §5): mesajul unei erori neașteptate (de exemplu a bazei) poate
 * repeta argumentele cererii, deci cu un cod în cerere se loghează doar numele și codul erorii.
 */
const SECRET = "ABCDEFGHJKLMNPQR";

describe("ce ajunge în jurnal dintr-o eroare de checkout", () => {
  const leaking = Object.assign(new Error(`Invalid query: voucherCode: "${SECRET}"`), {
    name: "PrismaClientKnownRequestError",
    code: "P2010",
    meta: { query: SECRET },
  });

  it("cu voucher în cerere: nimic din mesaj, stivă sau detalii; doar numele și codul", () => {
    const logged = loggableCheckoutError(leaking, true);
    expect(logged).toEqual({ name: "PrismaClientKnownRequestError", code: "P2010" });
    expect(JSON.stringify(logged)).not.toContain(SECRET);
  });

  it("o aruncare care nu e eroare nu e repetată", () => {
    expect(loggableCheckoutError(`ceva cu ${SECRET}`, true)).toEqual({
      name: "Error",
      code: null,
    });
    expect(loggableCheckoutError(null, true)).toEqual({ name: "Error", code: null });
  });

  it("fără voucher: eroarea rămâne întreagă, ca până acum", () => {
    expect(loggableCheckoutError(leaking, false)).toBe(leaking);
  });
});
