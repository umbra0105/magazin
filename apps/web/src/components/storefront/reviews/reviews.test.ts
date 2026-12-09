import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { toReviewsView, type RawPage } from "@/lib/review-ratings";
import { getMessages } from "@/messages";

// acțiunea de server (importată de lista din browser) nu rulează aici: doar se randează prima pagină
vi.mock("@/app/(storefront)/produs/[slug]/recenzii-actions", () => ({
  loadProductReviews: vi.fn(),
}));
const { ReviewsList } = await import("./reviews-list");

/**
 * Faza 17b, vitrina: textul recenziei se randează ESCAPAT (text simplu, niciun HTML interpretat), insigna apare doar la
 * recenziile verificate, iar spre browser pleacă doar câmpurile publice (niciun email, `customerId`, `orderId`).
 */
const SCRIPT = `<script>window.__xss=1</script>`;
const IMG = `<img src=x onerror="window.__xss=2">`;
const LINK = `javascript:window.__xss=3`;
const EMAIL = "client.secret@exemplu.test";
const CUSTOMER_ID = "c_secret_9f3a";
const ORDER_ID = "o_secret_77bc";
const FULL_NAME = "Maria Popescu-Vasilescu";

function raw(): RawPage {
  const unsafe = {
    id: "r1",
    rating: 4,
    title: `Titlu ${SCRIPT}`,
    body: `Prima linie ${IMG}\nA doua linie ${LINK}`,
    displayName: "Maria P.",
    isVerified: true,
    createdAt: "2030-06-15T12:00:00.000Z",
    reply: { text: `Răspuns ${SCRIPT}`, at: "2030-06-16T12:00:00.000Z" },
    // câmpuri care NU au voie să ajungă la client, chiar dacă ar apărea în sursă
    customerId: CUSTOMER_ID,
    orderId: ORDER_ID,
    email: EMAIL,
    fullName: FULL_NAME,
    status: "approved",
    rejectionReason: "spam",
    moderatedById: "staff_1",
  };
  const plain = {
    ...unsafe,
    id: "r2",
    isVerified: false,
    reply: null,
    title: null,
    body: "Recenzie simplă.",
  };
  return {
    items: [unsafe, plain] as unknown as RawPage["items"],
    total: 2,
    page: 1,
    pageCount: 1,
    summary: {
      productId: "p1",
      count: 2,
      ratingSum: 8,
      averageTenths: 40,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 2, 5: 0 },
    },
  };
}

describe("spre browser pleacă doar câmpurile publice", () => {
  it("toReviewsView nu lasă să treacă email, customerId, orderId, numele întreg, starea sau motivul", () => {
    const view = toReviewsView(raw(), "newest", "ro-RO", "Europe/Bucharest");
    const json = JSON.stringify(view);
    for (const secret of [
      EMAIL,
      CUSTOMER_ID,
      ORDER_ID,
      FULL_NAME,
      "rejectionReason",
      "moderatedById",
      "staff_1",
      `"status"`,
    ]) {
      expect(json, secret).not.toContain(secret);
    }
    expect(Object.keys(view.items[0] ?? {}).sort()).toEqual(
      ["body", "dateText", "displayName", "id", "isVerified", "rating", "reply", "title"].sort(),
    );
    expect(view.items[0]?.dateText).toBe("15 iunie 2030");
  });
});

describe("randarea listei de recenzii", () => {
  const view = toReviewsView(raw(), "newest", "ro-RO", "Europe/Bucharest");
  const html = renderToStaticMarkup(
    createElement(ReviewsList, { productId: "p1", initial: view, storeName: "Magazinul Probă" }),
  );

  it("textul recenziei și al răspunsului e escapat: nicio etichetă din text nu devine element", () => {
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;window.__xss=1&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=");
    expect(html).toContain("javascript:window.__xss=3");
    // «javascript:» rămâne text: nu există niciun atribut href cu el
    expect(html).not.toMatch(/href="javascript:/i);
  });

  it("rândurile noi se păstrează prin stil, nu prin HTML", () => {
    expect(html).toContain("whitespace-pre-wrap");
    expect(html).not.toContain("<br");
  });

  it("insigna «Achiziție verificată» apare doar la recenzia verificată", () => {
    const badge = getMessages().reviews.verified;
    expect(html.split(badge).length - 1).toBe(1);
  });

  it("răspunsul e etichetat cu numele magazinului din parametri, nu cu un text scris în cod", () => {
    expect(html).toContain(getMessages().reviews.product.reply("Magazinul Probă"));
    expect(html).toContain("data-review-reply");
  });

  it("niciun identificator de client, de comandă sau email în HTML", () => {
    for (const secret of [EMAIL, CUSTOMER_ID, ORDER_ID, FULL_NAME])
      expect(html, secret).not.toContain(secret);
  });

  it("stelele au text pentru cititoarele de ecran", () => {
    expect(html).toContain(`aria-label="${getMessages().reviews.product.starsOf(4)}"`);
  });
});
