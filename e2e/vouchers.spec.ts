import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eSettings,
  collectE2eVoucherIds,
  readE2eInvoices,
  readE2eOrder,
  readE2ePayments,
  readE2eSetting,
  readE2eVoucherByRecipient,
  removeE2eCarts,
  removeE2eDemoInvoicing,
  removeE2eDemoPayments,
  removeE2eDemoProvider,
  removeE2eOrders,
  removeE2eProducts,
  removeE2eUserCart,
  removeE2eVoucherProduct,
  removeE2eVouchers,
  seedE2eCartProduct,
  seedE2eCheckoutSettings,
  seedE2eDemoInvoicing,
  seedE2eDemoPayments,
  setE2eFeatureFlag,
  setE2eSettings,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import {
  addToCart,
  createAccount,
  demoScenario,
  login,
  paymentState,
  step,
  toPayment,
  type Account,
} from "./support/card-flow";
import { waitForEmail } from "./support/mailpit";

/**
 * Voucherele cadou (Faza 15c), din browser: poarta fiscală, cumpărarea cu cardul DEMO (email către destinatar în Mailpit și
 * factură simulată), folosirea în două comenzi, codul greșit, anularea din admin și permisiunile. Specul pornește funcția și
 * setări comune întregii aplicații, deci stă în proiectul izolat al comenzilor. Conturile au parole generate în test; ceasul NU
 * se mută. Cifre de mână (TVA 21% inclus): voucher 200,00 → TVA 34,71.
 */
const tag = randomBytes(3).toString("hex");
const emailOf = (name: string) => `vouchere-${name}-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const RECIPIENT = emailOf("destinatar");
const GIFT_MESSAGE = `La mulți ani ${tag}`;
const CODE_SHAPE = /[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}/;

test.describe.configure({ mode: "serial", timeout: 180_000 });

let mic: E2eCartProduct;
let mare: E2eCartProduct;
let owner: Account;
let warehouse: Account;
let buyer: Account;
let friend: Account;
let giftSlug = "";
let code = "";

const SETTING_KEYS = [
  "company.legalName",
  "company.bankName",
  "company.iban",
  "shipping.pickupEnabled",
  "checkout.orderNumberPrefix",
  "checkout.orderNumberDigits",
  "checkout.anafTimeoutMs",
  "vouchers.taxMode",
];

test.beforeAll(async ({ request, baseURL }) => {
  await seedE2eCheckoutSettings();
  await setE2eSettings({ "checkout.anafTimeoutMs": 500 });
  await clearE2eSettings(["vouchers.taxMode"]);
  await setE2eFeatureFlag("vouchers", true);
  await seedE2eDemoPayments();
  await seedE2eDemoInvoicing();
  mic = await seedE2eCartProduct(tag, "voucher-mic", { price: 15_000 });
  mare = await seedE2eCartProduct(tag, "voucher-mare", { price: 30_000 });
  const url = baseURL as string;
  owner = await createAccount(request, url, "owner");
  warehouse = await createAccount(request, url, "warehouse");
  buyer = await createAccount(request, url, "");
  friend = await createAccount(request, url, "");
});

test.afterAll(async () => {
  const vouchers = await collectE2eVoucherIds({ tag });
  await removeE2eDemoProvider();
  await removeE2eDemoPayments({ tag });
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eUserCart(buyer.email);
  await removeE2eUserCart(friend.email);
  await removeE2eVouchers(vouchers);
  await removeE2eVoucherProduct();
  await removeE2eProducts();
  await removeE2eDemoInvoicing();
  await setE2eFeatureFlag("vouchers", false);
  await clearE2eSettings(SETTING_KEYS);
});

const voucherField = (page: Page) => page.locator("[data-voucher-choice]");
const summary = (page: Page) => page.locator("[data-checkout-summary]");

async function applyCode(page: Page, value: string): Promise<void> {
  await voucherField(page).getByLabel("Codul voucherului").fill(value);
  await voucherField(page).locator("[data-voucher-apply]").click();
}

/** Acceptă termenii și plasează comanda; întoarce numărul ei de pe pagina la care se ajunge. */
async function finish(page: Page, destination: RegExp): Promise<string> {
  await page.locator('[data-continue="payment"]').click();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-checkout-submit]").click();
  await expect(page).toHaveURL(destination);
  await expect(page.locator("main")).toContainText(/E2E-\d{6}/);
  return /E2E-\d{6}/.exec(await page.locator("main").innerText())![0];
}

test("cu tratamentul TVA gol: avertismentul, activare blocată și niciun câmp de voucher la finalizare", async ({
  page,
  browser,
}) => {
  await login(page, owner, "/admin/setari/vouchere");
  await expect(page.getByText("Cere confirmarea contabilului înainte de a o seta.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Activează vânzarea de vouchere" })).toBeDisabled();

  const shopper = await (await browser.newContext()).newPage();
  await login(shopper, friend, "/cont");
  await addToCart(shopper, mic);
  await toPayment(shopper, emailOf("poarta"));
  // metodele de plată apar doar după răspunsul serverului, deci absența câmpului e verificată pe răspunsul venit
  await expect(step(shopper, "payment").locator('[data-method="card"]')).toBeVisible();
  await expect(voucherField(shopper)).toHaveCount(0);
  await shopper.context().close();
});

test("adminul setează tratamentul și activează vânzarea; produsul apare în vitrină", async ({
  page,
}) => {
  await login(page, owner, "/admin/setari/vouchere");
  await page
    .getByLabel("Tratamentul TVA al voucherului")
    .selectOption({ label: "Voucher cu utilizare unică: TVA la vânzare" });
  await page.getByRole("button", { name: "Salvează" }).click();
  await expect(page.locator("[data-voucher-settings-status]")).toHaveText(
    "Setările au fost salvate.",
  );
  expect(await readE2eSetting("vouchers.taxMode")).toBe("single_purpose");
  await page.getByRole("button", { name: "Activează vânzarea de vouchere" }).click();
  await expect(page.locator("[data-voucher-sale-status]")).toHaveText(
    "Vânzarea de vouchere e activă.",
  );
  await page.getByRole("link", { name: "Deschide produsul «Voucher cadou»" }).click();
  await expect(page).toHaveURL(/\/admin\/produse\/[^/]+$/);
  giftSlug = "voucher-cadou";
  const response = await page.goto(`/produs/${giftSlug}`);
  expect(response?.status()).toBe(200);
  await expect(page.locator("[data-gift-fields]")).toBeVisible();
});

test("cumpărarea unui voucher de 200 lei cu cardul DEMO: email cu codul la destinatar și factură cu TVA 34,71", async ({
  page,
}) => {
  await login(page, buyer, "/cont");
  await page.goto(`/produs/${giftSlug}`);
  await page.getByRole("button", { name: "200 lei" }).click();
  await page.locator("[data-add-button]").click();
  await expect(page.getByRole("alert").filter({ hasText: "email valid" })).toBeVisible();
  await page.getByLabel("Emailul destinatarului").fill(RECIPIENT);
  await page.getByLabel("Mesaj (opțional)").fill(GIFT_MESSAGE);
  await page.locator("[data-add-button]").click();
  await expect(page.locator("[data-cart-drawer] [data-line-gift]")).toContainText(RECIPIENT);

  await page.goto("/cos");
  await page.locator("main [data-checkout]").click();
  await step(page, "contact").getByLabel("Adresa de email").fill(emailOf("cumparator"));
  await step(page, "contact").getByLabel("Telefon").fill("0722 123 456");
  await page.locator('[data-continue="contact"]').click();
  const billing = step(page, "billing");
  await billing.getByLabel("Nume și prenume").fill("Ion Popescu");
  await billing.getByLabel("Județ").selectOption({ label: "Alba" });
  const locality = billing.getByLabel("Localitate");
  await expect(locality).toBeEnabled();
  await expect(locality.locator("option")).not.toHaveCount(1);
  await locality.selectOption({ label: "Alba Iulia" });
  await billing.getByLabel("Strada, numărul, blocul, apartamentul").fill("Str. Exemplu 1");
  await billing.getByLabel("Cod poștal").fill("510005");
  await page.locator('[data-continue="billing"]').click();
  await expect(step(page, "payment").locator('[data-method="card"]')).toBeVisible();
  await expect(step(page, "payment").locator('[data-method="cod"]')).toHaveCount(0);
  // un voucher nu plătește alt voucher
  await expect(voucherField(page)).toHaveCount(0);
  await step(page, "payment").locator('[data-method="card"] input').check();
  await page.locator('[data-continue="payment"]').click();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-checkout-submit]").click();
  await expect(page.getByRole("alert").filter({ hasText: "acordul pentru voucher" })).toBeVisible();
  await page.locator("[data-voucher-consent] input").check();
  await page.locator("[data-checkout-submit]").click();
  await expect(page).toHaveURL(/\/plata-demo\//);
  const number = /E2E-\d{6}/.exec(await page.locator("main").innerText())![0];
  await demoScenario(page, "paid");
  await expect(paymentState(page)).toHaveAttribute("data-card-payment-state", "paid");

  // jobul de creare rulează la 30 de secunde, apoi emailul pleacă prin coadă
  const gift = await waitForEmail(RECIPIENT, { subject: /voucher cadou/i, timeoutMs: 120_000 });
  expect(gift.text).toContain(GIFT_MESSAGE);
  expect(gift.subject).not.toMatch(CODE_SHAPE);
  code = CODE_SHAPE.exec(gift.text)![0];
  await expect
    .poll(
      async () =>
        (await readE2eInvoices(number)).map((i) => [i.kind, i.status, i.totalMinor, i.taxMinor]),
      { timeout: 120_000 },
    )
    .toEqual([["invoice", "issued", 20_000, 3_471]]);
  expect(await readE2eVoucherByRecipient(RECIPIENT)).toMatchObject({
    status: "active",
    balanceMinor: 20_000,
  });
});

test("cod greșit: același mesaj general, fără alt detaliu", async ({ page }) => {
  await login(page, friend, "/cont");
  await removeE2eUserCart(friend.email);
  await addToCart(page, mare);
  await toPayment(page, emailOf("gresit"));
  await applyCode(page, "ABCD-EFGH-JKLM-NPQR");
  await expect(voucherField(page).locator("[data-voucher-error]")).toHaveText(
    "Cod invalid sau expirat",
  );
  await expect(summary(page).locator("[data-summary-voucher]")).toHaveCount(0);
});

test("destinatarul îl folosește parțial: cardul plătește totalul minus voucherul; a doua comandă ia restul", async ({
  page,
}) => {
  await login(page, friend, "/cont");
  await removeE2eUserCart(friend.email);
  // produs de 150,00 plus un voucher nou de 200,00: voucherul primit acoperă doar produsul, cardul plătește voucherul nou
  await addToCart(page, mic);
  await page.goto(`/produs/${giftSlug}`);
  await page.getByRole("button", { name: "200 lei" }).click();
  await page.getByLabel("Emailul destinatarului").fill(emailOf("altul"));
  await page.locator("[data-add-button]").click();
  await expect(page.locator("[data-cart-drawer] [data-line-gift]")).toBeVisible();
  await toPayment(page, emailOf("partial"));
  await applyCode(page, code.toLowerCase());
  await expect(voucherField(page).locator("[data-voucher-applied]")).toContainText("rămân");
  await expect(summary(page).locator("[data-summary-payable]")).toBeVisible();
  await step(page, "payment").locator('[data-method="card"] input').check();
  await page.locator('[data-continue="payment"]').click();
  await page.locator("[data-voucher-consent] input").check();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-checkout-submit]").click();
  await expect(page).toHaveURL(/\/plata-demo\//);
  const first = /E2E-\d{6}/.exec(await page.locator("main").innerText())![0];
  await demoScenario(page, "paid");
  await expect(paymentState(page)).toHaveAttribute("data-card-payment-state", "paid");
  const order = await readE2eOrder(first);
  // voucherul acoperă produsul de 150,00 și transportul lui, niciodată voucherul nou cumpărat
  const used = 15_000 + order!.shippingMinor;
  const left = 20_000 - used;
  expect(left).toBeGreaterThan(0);
  expect((await readE2ePayments(first))!.payments.map((p) => p.amountMinor)).toEqual([
    order!.totalMinor - used,
  ]);
  expect(await readE2eVoucherByRecipient(RECIPIENT)).toMatchObject({
    status: "active",
    balanceMinor: left,
  });

  await removeE2eUserCart(friend.email);
  await addToCart(page, mare);
  await toPayment(page, emailOf("rest"));
  await applyCode(page, code);
  await expect(summary(page).locator("[data-summary-voucher]")).toBeVisible();
  await step(page, "payment").locator('[data-method="card"] input').check();
  const second = await finish(page, /\/plata-demo\//);
  await demoScenario(page, "paid");
  await expect(paymentState(page)).toHaveAttribute("data-card-payment-state", "paid");
  const rest = await readE2eOrder(second);
  expect((await readE2ePayments(second))!.payments.map((p) => p.amountMinor)).toEqual([
    rest!.totalMinor - left,
  ]);
  expect(await readE2eVoucherByRecipient(RECIPIENT)).toMatchObject({
    status: "used",
    balanceMinor: 0,
  });
});

test("adminul vede codul mascat, îl dezvăluie și anulează voucherul; apoi codul nu mai merge", async ({
  page,
  browser,
}) => {
  // al doilea voucher cumpărat mai sus, încă nefolosit
  await expect
    .poll(async () => readE2eVoucherByRecipient(emailOf("altul")), { timeout: 120_000 })
    .not.toBeNull();
  const other = await readE2eVoucherByRecipient(emailOf("altul"));
  const mail = await waitForEmail(emailOf("altul"), {
    subject: /voucher cadou/i,
    timeoutMs: 120_000,
  });
  const otherCode = CODE_SHAPE.exec(mail.text)![0];
  const lastFour = otherCode.slice(-4);

  await login(page, owner, "/admin/clienti/vouchere");
  const row = page.locator(`[data-voucher-admin-row="${lastFour}"]`);
  await expect(row).toContainText(`••••-••••-••••-${lastFour}`);
  await expect(page.locator("main")).not.toContainText(otherCode);
  await page.goto(`/admin/clienti/vouchere/${other!.id}`);
  await expect(page.locator("[data-voucher-code]")).toHaveCount(0);
  await page.getByRole("button", { name: "Arată codul" }).click();
  await expect(page.locator("[data-voucher-code]")).toHaveText(otherCode);

  await page.getByRole("button", { name: "Anulează voucherul" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Confirmă" }).click();
  await expect(dialog.getByText("Scrie motivul (cel puțin 3 caractere).")).toBeVisible();
  await dialog.getByLabel("Motiv").fill("verificare automată");
  await dialog.getByRole("button", { name: "Confirmă" }).click();
  await expect(page.locator("[data-voucher-status]")).toHaveText("Voucherul a fost anulat.");

  const shopper = await (await browser.newContext()).newPage();
  await login(shopper, friend, "/cont");
  await removeE2eUserCart(friend.email);
  await addToCart(shopper, mare);
  await toPayment(shopper, emailOf("anulat"));
  await applyCode(shopper, otherCode);
  await expect(voucherField(shopper).locator("[data-voucher-error]")).toHaveText(
    "Cod invalid sau expirat",
  );
  await shopper.context().close();
});

test("fără permisiune: depozitul nu vede meniul, ecranele sau exportul", async ({ page }) => {
  await login(page, warehouse, "/admin");
  await expect(page.locator('a[href="/admin/clienti/vouchere"]')).toHaveCount(0);
  for (const path of [
    "/admin/clienti/vouchere",
    "/admin/clienti/vouchere/datorie",
    "/admin/setari/vouchere",
  ]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/admin\/acces-interzis$/);
  }
  expect((await page.request.get("/api/admin/vouchers/debt")).status()).toBe(403);
});

test("raportul de datorie se descarcă pentru Excel; funcția oprită ascunde ecranele și câmpul", async ({
  page,
  browser,
}) => {
  await login(page, owner, "/admin/clienti/vouchere/datorie");
  await expect(page.locator('[data-debt="total"]')).toBeVisible();
  const csv = await page.request.get("/api/admin/vouchers/debt");
  expect(csv.status()).toBe(200);
  const bytes = await csv.body();
  expect([bytes[0], bytes[1]]).toEqual([0xff, 0xfe]);
  const text = bytes.subarray(2).toString("utf16le");
  expect(text).toContain("Luna expirării\tNumăr de vouchere\tSumă (lei)");
  expect(text).not.toContain(code);
  expect(text).not.toContain(RECIPIENT);

  await setE2eFeatureFlag("vouchers", false);
  try {
    expect((await page.goto("/admin/clienti/vouchere"))?.status()).toBe(404);
    expect((await page.goto("/admin/setari/vouchere"))?.status()).toBe(404);
    expect((await page.request.get("/api/admin/vouchers/debt")).status()).toBe(404);
    // Pagina produsului NU se verifică aici: e în cache (ISR, 60 s), iar testul scrie flag-ul direct în bază, fără invalidarea
    // pe care o face adminul. Că produsul dispare cu funcția oprită verifică `voucher-storefront.integration`.

    const shopper = await (await browser.newContext()).newPage();
    await login(shopper, friend, "/cont");
    expect((await shopper.goto("/cont/vouchere"))?.status()).toBe(404);
    await removeE2eUserCart(friend.email);
    await addToCart(shopper, mare);
    await toPayment(shopper, emailOf("oprit"));
    await expect(step(shopper, "payment").locator('[data-method="card"]')).toBeVisible();
    await expect(voucherField(shopper)).toHaveCount(0);
    await shopper.context().close();
  } finally {
    await setE2eFeatureFlag("vouchers", true);
  }
});
