import { describe, expect, it } from "vitest";
import {
  ALLOWED_PAYMENT_METHODS,
  assertSafeClick,
  isForeignWrite,
  journalStops,
  paymentStops,
  recipientStops,
  surfaceStops,
  type JournalEntry,
} from "../../scripts/proba-vps/safety";

const entry = (action: string, entityId = ""): JournalEntry => ({ action, entityId });

describe("chei reale de facturare, curier sau plată (din jurnalul de audit)", () => {
  it("un jurnal fără salvări de furnizori nu oprește proba", () => {
    expect(journalStops([])).toEqual([]);
    expect(journalStops([entry("integration.update", "email:smtp")])).toEqual([]);
    expect(journalStops([entry("invoicing.provider.test", "oblio")])).toEqual([]);
  });

  it.each([
    ["payment.provider.save", "netopia", "plată"],
    ["invoicing.provider.save", "oblio", "facturare"],
    ["shipping.carrier.save", "woot", "curier"],
    ["integration.update", "payment:euplatesc", "plată"],
    ["integration.update", "invoicing:oblio", "facturare"],
    ["integration.update", "shipping:woot", "curier"],
  ])("%s (%s) oprește proba", (action, entityId, word) => {
    const stops = journalStops([entry(action, entityId)]);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toContain(word);
  });
});

describe("starea de acum din ecranele de comenzi (închis la orice necunoscut)", () => {
  const safe = { invoiceProvider: "off" as const, carrier: "none" as const };

  it("fără curier și fără furnizor de facturare: nu oprește", () => {
    expect(surfaceStops(safe)).toEqual([]);
    expect(surfaceStops({ ...safe, invoiceProvider: "unknown-empty" })).toEqual([]);
    // o instalare fără comenzi: lista de expediere e goală și nu spune nimic; dovada rămâne jurnalul
    expect(surfaceStops({ ...safe, carrier: "unknown-empty" })).toEqual([]);
  });

  it("un furnizor de facturare activ oprește", () => {
    expect(surfaceStops({ ...safe, invoiceProvider: "on" })[0]).toContain("facturare");
  });

  it("un curier activ oprește", () => {
    expect(surfaceStops({ ...safe, carrier: "active" })[0]).toContain("curier");
  });

  it("dacă ecranul nu se poate citi, oprește", () => {
    expect(surfaceStops({ ...safe, invoiceProvider: "unreadable" })).toHaveLength(1);
    expect(surfaceStops({ ...safe, carrier: "unreadable" })).toHaveLength(1);
  });
});

describe("metodele de plată de la finalizare", () => {
  it("rambursul, transferul și voucherul sunt în regulă", () => {
    expect(ALLOWED_PAYMENT_METHODS).toEqual(["cod", "bank_transfer", "gift_voucher"]);
    expect(paymentStops(["cod", "bank_transfer"])).toEqual([]);
  });

  it("cardul oprește proba", () => {
    expect(paymentStops(["cod", "card"])[0]).toContain("card");
  });

  it("nicio metodă citită oprește proba (nu se poate verifica)", () => {
    expect(paymentStops([])).toHaveLength(1);
  });
});

describe("emailuri doar la adresa de probă", () => {
  const probe = "proba@exemplu.test";

  it("lista goală de destinatari interni sau doar adresa de probă: în regulă", () => {
    expect(recipientStops(null, probe)).toEqual([]);
    expect(recipientStops([], probe)).toEqual([]);
    expect(recipientStops(["Proba@Exemplu.test"], probe)).toEqual([]);
  });

  it("alt destinatar intern oprește proba, fără să-i scrie adresa în mesaj", () => {
    const stops = recipientStops(["proba@exemplu.test", "patron@exemplu.test"], probe);
    expect(stops).toHaveLength(1);
    expect(stops[0]).not.toContain("patron@");
  });

  it("valoare necitită (nici listă, nici «nemodificată») oprește proba", () => {
    expect(recipientStops("unreadable", probe)).toHaveLength(1);
  });
});

describe("fără ștergeri, golire sau restaurare", () => {
  it.each(["Șterge", "Șterge definitiv", "Golește coșul", "Restaurează", "Resetează 2FA"])(
    "refuză apăsarea pe «%s»",
    (label) => {
      expect(() => assertSafeClick(label)).toThrow(/refuz/i);
    },
  );

  it.each(["Salvează", "Adaugă în coș", "Plasează comanda", "Anulează comanda", "Publică"])(
    "lasă apăsarea pe «%s»",
    (label) => {
      expect(() => assertSafeClick(label)).not.toThrow();
    },
  );

  it("cererile care scriu spre alt server sunt blocate; citirile și serverul probat nu", () => {
    const base = "https://magazin.exemplu.test";
    expect(isForeignWrite("POST", "https://alt.exemplu.test/x", base)).toBe(true);
    expect(isForeignWrite("PUT", "http://magazin.exemplu.test/x", base)).toBe(true);
    expect(isForeignWrite("GET", "https://alt.exemplu.test/x.png", base)).toBe(false);
    expect(isForeignWrite("POST", "https://magazin.exemplu.test/cos", base)).toBe(false);
  });
});
