/** Catalogul textelor din editor: tot ce se poate schimba, o singură dată, și ce e blocat prin lege. */
import { afterEach, describe, expect, it } from "vitest";
import { storeTexts } from "../store-ro";
import { LOCKED_TEXTS, editorCatalog, textCatalog, textEntry } from "./registry";
import { isEditableTextPath } from "./live";
import { setPublishedTexts } from "./text-store";

function leafPaths(value: object, prefix = ""): string[] {
  return Object.entries(value).flatMap(([name, child]) => {
    const path = prefix === "" ? name : `${prefix}.${name}`;
    if (!isEditableTextPath(path)) return [];
    if (typeof child === "string" || typeof child === "function") return [path];
    return child !== null && typeof child === "object" ? leafPaths(child, path) : [];
  });
}

afterEach(() => setPublishedTexts({}));

describe("catalogul textelor", () => {
  it("cuprinde fiecare text al magazinului și nimic altceva", () => {
    const paths = new Set(textCatalog().map((entry) => entry.path));
    expect([...paths].sort()).toEqual(leafPaths(storeTexts).sort());
    const keys = textCatalog().map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("textele galeriei de design și versiunea de consimțământ nu sunt în catalog", () => {
    expect(
      textCatalog().filter((entry) =>
        /^storefront\.gallery\.|consentVersion|twoFactor\./.test(entry.key),
      ),
    ).toEqual([]);
  });

  it("textul original e cel din cod, și când există o schimbare publicată", () => {
    setPublishedTexts({ "storefront.cart.title": "Altceva" });
    expect(textEntry("storefront.cart.title")?.original).toBe("Coșul tău");
  });

  it("fiecare text cu variabile își spune variabilele", () => {
    expect(textEntry("storefront.cart.remove")?.vars).toEqual(["produs"]);
    expect(textEntry("storefront.cart.itemCount#few")?.vars).toEqual(["numar"]);
    expect(textEntry("storefront.cart.itemCount#few")?.original).toContain("{numar}");
    expect(textEntry("storefront.cart.title")?.vars).toEqual([]);
  });

  it("fiecare regulă de blocare prinde cel puțin un text", () => {
    const unused = LOCKED_TEXTS.filter(
      (rule) => !textCatalog().some((entry) => rule.matches(entry.path)),
    ).map((rule) => rule.paths);
    expect(unused).toEqual([]);
  });

  it("elementele legale au textul blocat", () => {
    for (const key of [
      "storefront.withdrawal.link",
      "storefront.withdrawal.confirm",
      "storefront.guarantee.title",
      "storefront.guarantee.text.0",
      "storefront.footer.anpc",
      "storefront.footer.sal",
      "storefront.consent.accept",
      "newsletter.consentText",
      "storefront.contact.consent#few",
      "storefront.catalog.product.priceVat",
      "storefront.catalog.product.lowestPrice",
      "storefront.cart.total",
      "storefront.checkout.placeOrder",
      "storefront.legalPage.version",
    ]) {
      expect(textEntry(key)?.locked, key).not.toBeNull();
      expect(textEntry(key)?.locked, key).toBeDefined();
    }
    for (const key of ["storefront.cart.title", "storefront.withdrawal.writeUs"]) {
      expect(textEntry(key)?.locked, key).toBeNull();
    }
  });
});

describe("textele emailurilor în editor", () => {
  it("se adaugă la textele magazinului, cu chei proprii, în zonele de email", () => {
    const emails = editorCatalog().slice(textCatalog().length);
    expect(emails.length).toBeGreaterThan(0);
    for (const entry of emails) {
      expect(entry.key.startsWith("email."), entry.key).toBe(true);
      expect(entry.area.startsWith("email"), entry.key).toBe(true);
      expect(textEntry(entry.key), entry.key).toEqual(entry);
    }
    const keys = editorCatalog().map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("textele comune cu magazinul (numele transportului) rămân într-un singur loc", () => {
    expect(textEntry("storefront.checkout.pickup")?.locked).toBeNull();
    expect(textEntry("storefront.checkout.offerPallet")?.locked).toBeNull();
    expect(textEntry("email.ctx.paymentCod")?.original).toBe("Ramburs");
  });
});
