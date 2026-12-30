import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getStoreMessages } from "@/messages/store";
import { CheckoutFlow } from "./checkout-flow";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/checkout" }));
vi.mock("@/app/(checkout)/checkout/actions", () => ({}));
vi.mock("@/app/(storefront)/cos/actions", () => ({}));

const m = getStoreMessages().storefront.checkout;
const EMAIL = "ana@example.test";

type Props = ComponentProps<typeof CheckoutFlow>;

const contactStep = (account: Props["account"]) =>
  renderToStaticMarkup(
    createElement(CheckoutFlow, {
      counties: [],
      cart: { lines: [], count: 0, totals: null, coupon: undefined },
      consent: { text: "Accept", version: "v", versioned: true },
      bank: null,
      transferDeadline: "",
      groundNotice: "",
      digital: { present: false, only: false },
      digitalConsent: null,
      account,
      initialPointsNote: null,
      newsletterOffer: false,
      installationOffer: false,
      giftVoucher: null,
    } as unknown as Props),
  );

describe("pasul «Contact» la finalizarea comenzii", () => {
  it("vizitatorul vede că poate comanda fără cont și are emailul gol", () => {
    const html = contactStep(null);
    expect(html).toContain(m.guestNote);
    expect(html).not.toContain(EMAIL);
  });

  it("clientul autentificat nu vede «Comanzi fără cont…», iar emailul contului e completat", () => {
    const html = contactStep({ email: EMAIL, verified: true });
    expect(html).not.toContain(m.guestNote);
    expect(html).toContain(m.accountNote(EMAIL));
    expect(html).toMatch(new RegExp(`<input[^>]*name="email"[^>]*value="${EMAIL}"`));
  });

  it("cu emailul neconfirmat, nota spune când apar comenzile în cont", () => {
    const html = contactStep({ email: EMAIL, verified: false });
    expect(html).not.toContain(m.guestNote);
    expect(html).toContain(m.accountUnverifiedNote(EMAIL));
  });
});
