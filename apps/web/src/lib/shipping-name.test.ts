import { afterEach, describe, expect, it } from "vitest";
import { setPublishedTexts } from "@/messages/editable/text-store";
import { shippingName } from "./shipping-name";

/** Numele transportului, cum îl vede clientul: numele scrise în nucleu se înlocuiesc cu textele din registru. */
describe("numele transportului pentru client", () => {
  afterEach(() => setPublishedTexts({}));

  it("curierul și lockerul: numele și serviciul din date", () => {
    expect(shippingName({ kind: "courier", carrier: "Curier", service: "Standard" })).toBe(
      "Curier — Standard",
    );
    expect(shippingName({ kind: "easybox", carrier: "Locker", service: null })).toBe("Locker");
  });

  it("paletizat și ridicare: textul schimbat de magazin, nu cel din nucleu", () => {
    setPublishedTexts({
      "storefront.checkout.offerPallet": "Camionul nostru",
      "storefront.checkout.pickup": "Treci pe la noi",
    });
    expect(
      shippingName({ kind: "pallet", carrier: "Transport paletizat", service: "marfă grea" }),
    ).toBe("Camionul nostru");
    expect(
      shippingName({ kind: "pickup", carrier: "Ridicare personală", service: "de la sediu" }),
    ).toBe("Treci pe la noi");
  });
});
