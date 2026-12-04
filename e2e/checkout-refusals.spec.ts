import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  changeE2eCartProduct,
  clearE2eSettings,
  countE2eOrdersByEmail,
  removeE2eCarts,
  removeE2eDemoPayments,
  removeE2eDemoProvider,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eCartProduct,
  seedE2eCheckoutSettings,
  seedE2eDemoPayments,
  seedE2eStaleOffer,
  setE2eSettings,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { addToCart, step, toPayment } from "./support/card-flow";

/**
 * Refuzurile de la finalizarea comenzii și de la plata unei oferte ajung la client cu mesajul LOR, pe build de producție. Acolo
 * pagina și acțiunea au copii separate ale claselor de eroare, iar serviciul îl creează pagina: acțiunea trebuie să
 * recunoască refuzul după cod, nu după clasă. Fiecare test începe cu o pagină (care creează serviciul), apoi apasă butonul.
 *
 * Rulează în proiectul serial: pornește furnizorul de card DEMO (fără el oferta n-ar ajunge la recalculare).
 */
const tag = randomBytes(3).toString("hex");
const SETTINGS = [
  "company.legalName",
  "company.bankName",
  "company.iban",
  "shipping.pickupEnabled",
  "checkout.orderNumberPrefix",
  "checkout.orderNumberDigits",
  "checkout.anafTimeoutMs",
];

let product: E2eCartProduct;
let offered: E2eCartProduct;

test.beforeAll(async () => {
  await seedE2eCheckoutSettings();
  await setE2eSettings({ "checkout.anafTimeoutMs": 500 });
  await seedE2eDemoPayments();
  product = await seedE2eCartProduct(tag, "refuz", { price: 10_000 });
  offered = await seedE2eCartProduct(tag, "oferta", { price: 19_900 });
});

test.afterAll(async () => {
  await removeE2eDemoProvider();
  await removeE2eDemoPayments({ tag });
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
  await clearE2eSettings(SETTINGS);
});

test("preț schimbat între verificare și «Plasează comanda»: mesajul spune ce s-a întâmplat", async ({
  page,
}) => {
  const email = `refuz-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
  await addToCart(page, product);
  await toPayment(page, email);
  await step(page, "payment").locator('[data-method="cod"] input').check();
  await page.locator('[data-continue="payment"]').click();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await changeE2eCartProduct(product, { price: 11_000 });
  await page.locator("[data-checkout-submit]").click();
  await expect(page.locator("[data-checkout-problem]")).toHaveText(
    "Coșul are produse care cer o decizie. Revino în coș și verifică-le.",
  );
  await expect(page).toHaveURL(/\/checkout$/);
  expect(await countE2eOrdersByEmail(email)).toBe(0);
});

test("ofertă cu preț schimbat: la «Plătește» clientul află că oferta nu mai e disponibilă", async ({
  page,
}) => {
  const { token } = await seedE2eStaleOffer(tag, offered);
  await page.goto(`/oferta/${token}`);
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-offer-pay-button]").click();
  await expect(
    page.getByRole("alert").filter({ hasText: /Oferta nu mai este disponibilă|Nu am putut/ }),
  ).toHaveText("Oferta nu mai este disponibilă. Contactează magazinul și îți pregătim una nouă.");
  expect(await countE2eOrdersByEmail(`oferta-${tag}${E2E_ORDER_EMAIL_DOMAIN}`)).toBe(0);
});
