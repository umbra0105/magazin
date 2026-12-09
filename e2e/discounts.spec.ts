import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eRateLimits,
  clearE2eSettings,
  deliverE2eOrder,
  readE2eDiscountUsage,
  readE2eOrder,
  removeE2eCarts,
  removeE2eCustomerGroups,
  removeE2eDiscounts,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eCartProduct,
  seedE2eCheckoutSettings,
  seedE2eCustomerGroup,
  seedE2eDiscount,
  setE2eUserGroup,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import {
  addToCart,
  createAccount,
  login,
  step,
  toPayment,
  type Account,
} from "./support/card-flow";

/**
 * Cupoanele de reducere (Faza 17a), din browser, pe build de producție. Specul scrie setările de checkout și plasează comenzi,
 * de aceea stă în proiectul izolat al comenzilor. Cupoanele poartă tag-ul fișierului și se șterg doar de el. Cifre de mână:
 * produsul costă 300,00 lei, deci 10% înseamnă 30,00 lei.
 */
const tag = randomBytes(3).toString("hex");
const emailOf = (name: string) => `cupon-${name}-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const UNAVAILABLE = "Codul nu poate fi folosit.";

test.describe.configure({ mode: "serial", timeout: 150_000 });

let produs: E2eCartProduct;
let paletizat: E2eCartProduct;
let manager: Account;
let warehouse: Account;
let client: Account;
let partner: Account;
let uiCode = "";
let orderNumber = "";

const SETTING_KEYS = [
  "company.legalName",
  "company.bankName",
  "company.iban",
  "company.address",
  "shipping.pickupEnabled",
  "checkout.orderNumberPrefix",
  "checkout.orderNumberDigits",
  "checkout.anafTimeoutMs",
];

test.beforeAll(async ({ request, baseURL }) => {
  await seedE2eCheckoutSettings();
  produs = await seedE2eCartProduct(tag, "cupon", { price: 30_000 });
  paletizat = await seedE2eCartProduct(tag, "palet", {
    price: 500_000,
    shippingClass: "pallet",
    weightGrams: 200_000,
    dimensionsMm: [1200, 800, 900],
  });
  const url = baseURL as string;
  manager = await createAccount(request, url, "manager");
  warehouse = await createAccount(request, url, "warehouse");
  client = await createAccount(request, url, "");
  partner = await createAccount(request, url, "");
  const group = await seedE2eCustomerGroup(tag, "cupon-partener", {
    name: `Partener cupon ${tag}`,
    pricingType: "cost_plus",
    markupBps: 1200,
    earnsLoyaltyPoints: false,
    tone: "warning",
  });
  await setE2eUserGroup(partner.email, group.id);
});

test.beforeEach(async () => {
  await clearE2eRateLimits();
});

test.afterAll(async () => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eDiscounts({ tag });
  await removeE2eProducts();
  await removeE2eCustomerGroups(tag);
  await clearE2eSettings(SETTING_KEYS);
});

const field = (page: Page) => page.locator("main [data-coupon-field]");

async function applyCode(page: Page, code: string): Promise<void> {
  await field(page).getByLabel("Codul cuponului").fill(code);
  await field(page).locator("[data-coupon-apply]").click();
}

/** Alege rambursul sau transferul, bifează acordul și plasează comanda; întoarce numărul ei. */
async function place(page: Page, method: "cod" | "bank_transfer"): Promise<string> {
  await step(page, "payment").locator(`[data-method="${method}"] input`).check();
  await page.locator('[data-continue="payment"]').click();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-checkout-submit]").click();
  await expect(page.locator("[data-order-confirmation]")).toBeVisible();
  const text = await page.locator("main").innerText();
  const match = /E2E-\d{6}/.exec(text);
  expect(match, text).not.toBeNull();
  return match![0];
}

test("admin: cupon de 10% cu valoare minimă, creat din interfață", async ({ page }) => {
  uiCode = `ZECE${tag}`.toUpperCase();
  await login(page, manager, "/admin/marketing/reduceri");
  await page.getByRole("link", { name: "Cupon nou" }).click();
  // firul de navigare: numele paginii, nu «nou»; pe pagina cuponului, numele lui, nu id-ul tehnic
  const crumb = page
    .getByRole("navigation", { name: "Poziția în pagină" })
    .locator("[aria-current]");
  await expect(crumb).toHaveText("Cupon nou");
  await page.getByLabel("Nume intern").fill(`E2E cupon din interfață ${tag}`);
  await page.getByLabel("Cod", { exact: true }).fill(uiCode.toLowerCase());
  await page.getByLabel("Procent (%)").fill("10");
  await page.getByLabel("Valoarea minimă a produselor (lei)").fill("100");
  await page.getByRole("button", { name: "Creează cuponul" }).click();
  await page.waitForURL(/\/admin\/marketing\/reduceri\/(?!nou)[a-z0-9]+$/);
  await expect(page.locator("[data-discount-status]")).toHaveText("Activ");
  await expect(page.getByLabel("Cod", { exact: true })).toHaveValue(uiCode);
  await expect(crumb).toHaveText(`E2E cupon din interfață ${tag}`);
});

test("coș și comandă cu ramburs: reducerea apare, iar comanda din admin are codul și suma", async ({
  page,
  browser,
}) => {
  await addToCart(page, produs);
  await page.goto("/cos");
  await applyCode(page, uiCode);
  await expect(field(page).locator('[data-coupon-status="applied"]')).toContainText(uiCode);
  await expect(page.locator("main [data-summary-coupon]")).toContainText("30,00");
  await expect(page.locator("main [data-cart-total]")).toContainText("270,00");
  await toPayment(page, emailOf("ramburs"));
  await expect(page.locator("[data-checkout-summary] [data-summary-coupon]")).toContainText(
    "30,00",
  );
  orderNumber = await place(page, "cod");
  await expect(page.locator("[data-order-coupon]")).toContainText(uiCode);
  await expect(page.locator("[data-order-coupon]")).toContainText("30,00");
  const order = await readE2eOrder(orderNumber);
  expect(order!.totalMinor).toBeGreaterThanOrEqual(27_000 + order!.shippingMinor);
  expect(await readE2eDiscountUsage(orderNumber)).toMatchObject({
    status: "active",
    discountMinor: 3_000,
  });

  const admin = await (await browser.newContext()).newPage();
  await login(admin, manager, `/admin/comenzi/${order!.id}`);
  await expect(admin.locator("[data-order-coupon]")).toContainText(uiCode);
  await expect(admin.getByText("−30,00 RON")).toBeVisible();
  await admin.context().close();
});

test("limită de o folosire: a doua e refuzată, iar codul inexistent și cel expirat primesc același mesaj", async ({
  browser,
}) => {
  const once = await seedE2eDiscount(tag, "unic", { usageLimit: 1 });
  const expired = await seedE2eDiscount(tag, "vechi", { endsInDays: -1 });

  const first = await (await browser.newContext()).newPage();
  await addToCart(first, produs);
  await first.goto("/cos");
  await applyCode(first, once.code);
  await expect(field(first).locator('[data-coupon-status="applied"]')).toBeVisible();
  await toPayment(first, emailOf("unic"));
  await place(first, "cod");
  await first.context().close();

  const second = await (await browser.newContext()).newPage();
  await addToCart(second, produs);
  await second.goto("/cos");
  for (const code of [once.code, expired.code, "NUEXISTA12345"]) {
    await applyCode(second, code);
    await expect(field(second).locator("[data-coupon-error]")).toHaveText(UNAVAILABLE);
    await expect(field(second).locator("[data-coupon-status]")).toHaveCount(0);
  }
  await expect(second.locator("main [data-summary-coupon]")).toHaveCount(0);
  await second.context().close();
});

/** Până la alegerea livrării, cu prima ofertă de curier (paletizată pentru produsele pe palet). */
async function chooseDelivery(page: Page, email: string): Promise<void> {
  await page.goto("/checkout");
  await step(page, "contact").getByLabel("Adresa de email").fill(email);
  await step(page, "contact").getByLabel("Telefon").fill("0722 123 456");
  await page.locator('[data-continue="contact"]').click();
  const delivery = step(page, "delivery");
  await delivery.getByLabel("Nume și prenume").fill("Ion Popescu");
  await delivery.getByLabel("Județ").selectOption({ label: "Alba" });
  const locality = delivery.getByLabel("Localitate");
  await expect(locality).toBeEnabled();
  await expect(locality.locator("option")).not.toHaveCount(1);
  await locality.selectOption({ label: "Alba Iulia" });
  await delivery.getByLabel("Strada, numărul, blocul, apartamentul").fill("Str. Exemplu 1");
  await delivery.getByLabel("Cod poștal").fill("510005");
  await page.locator('[data-continue="delivery"]').click();
  const offer = step(page, "shipping").locator('[data-offer]:not([data-offer="pickup"])').first();
  await offer.locator("input").check();
}

test("transport gratuit: acoperă un produs standard, nu și transportul paletizat", async ({
  browser,
}) => {
  const free = await seedE2eDiscount(tag, "transport", { type: "free_shipping" });
  for (const [product, covered] of [
    [produs, true],
    [paletizat, false],
  ] as const) {
    const page = await (await browser.newContext()).newPage();
    await addToCart(page, product);
    await page.goto("/cos");
    await applyCode(page, free.code);
    await expect(field(page).locator('[data-coupon-status="applied"]')).toBeVisible();
    await chooseDelivery(page, emailOf(covered ? "standard" : "palet"));
    const summary = page.locator("[data-checkout-summary]");
    const status = summary.locator("[data-coupon-status]");
    if (covered) {
      await expect(status).toContainText("Cuponul acoperă");
      await expect(summary.locator("[data-summary-shipping]")).toHaveText("Gratuit");
    } else {
      await expect(status).toContainText("Cuponul nu acoperă transportul ales.");
      await expect(summary.locator("[data-summary-shipping]")).not.toHaveText("Gratuit");
    }
    await page.context().close();
  }
});

test("partener: un cupon care nu se cumulează cu prețul de grup îl refuză, cu motiv", async ({
  page,
}) => {
  const retail = await seedE2eDiscount(tag, "public", { notForDiscountedGroups: true });
  await login(page, partner, "/cont");
  await addToCart(page, produs);
  await page.goto("/cos");
  await applyCode(page, retail.code);
  await expect(field(page).locator("[data-coupon-error]")).toHaveText(
    "Codul nu este valabil pentru tipul tău de cont.",
  );
});

test("anularea unei comenzi neplătite eliberează codul pentru alt client", async ({ browser }) => {
  const once = await seedE2eDiscount(tag, "anulare", { usageLimit: 1 });
  const first = await (await browser.newContext()).newPage();
  await addToCart(first, produs);
  await first.goto("/cos");
  await applyCode(first, once.code);
  await expect(field(first).locator('[data-coupon-status="applied"]')).toBeVisible();
  await toPayment(first, emailOf("anulare"));
  const number = await place(first, "bank_transfer");
  await first.context().close();

  const other = await (await browser.newContext()).newPage();
  await addToCart(other, produs);
  await other.goto("/cos");
  await applyCode(other, once.code);
  await expect(field(other).locator("[data-coupon-error]")).toHaveText(UNAVAILABLE);

  const admin = await (await browser.newContext()).newPage();
  const order = await readE2eOrder(number);
  await login(admin, manager, `/admin/comenzi/${order!.id}`);
  await admin.getByRole("button", { name: "Anulează comanda…" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Motivul anulării").fill("Clientul s-a răzgândit");
  await dialog.getByRole("button", { name: "Anulează comanda" }).click();
  await expect(admin.getByText("Comanda a fost anulată.")).toBeVisible();
  await admin.context().close();
  expect(await readE2eDiscountUsage(number)).toMatchObject({ status: "released" });

  await applyCode(other, once.code);
  await expect(field(other).locator('[data-coupon-status="applied"]')).toBeVisible();
  await other.context().close();
});

test("retur parțial: se rambursează ce s-a plătit pentru bucata returnată", async ({
  page,
  browser,
}) => {
  const ten = await seedE2eDiscount(tag, "retur", {});
  await login(page, client, "/cont");
  await addToCart(page, produs);
  await addToCart(page, produs);
  await page.goto("/cos");
  await applyCode(page, ten.code);
  await expect(page.locator("main [data-summary-coupon]")).toContainText("60,00");
  await toPayment(page, emailOf("retur"));
  const number = await place(page, "bank_transfer");
  const orderId = await deliverE2eOrder(number, client.email);

  await page.goto(`/cont/comenzi/${orderId}`);
  await expect(page.locator("[data-order-coupon]")).toContainText(ten.code);
  await page.getByRole("link", { name: "Solicită retur" }).click();
  await page.waitForURL(/\/cont\/retururi\/nou/);
  const line = page.locator("[data-return-line]").first();
  await line.getByRole("checkbox").check();
  await line.getByLabel(/Cantitate/).fill("1");
  await line.getByLabel("Motivul").selectOption("changed_mind");
  await page.getByRole("button", { name: "Trimite cererea de retur" }).click();
  await page.locator("[data-return-confirm]").click();
  await page.waitForURL(/\/cont\/retururi\/(?!nou)[a-z0-9]+$/);
  const returnId = new URL(page.url()).pathname.split("/").pop() ?? "";

  const admin = await (await browser.newContext()).newPage();
  await login(admin, manager, `/admin/comenzi/retururi/${returnId}`);
  await admin.locator("[data-return-approve]").click();
  await admin.locator("[data-return-confirm]").click();
  await admin.getByLabel("Curier").fill("Curier Test");
  await admin.getByLabel("Număr AWB").fill(`AWB-${tag}`);
  await admin.locator("[data-return-awb-save]").click();
  await expect(admin.locator("[data-return-facts]")).toContainText(`AWB-${tag}`);
  await admin.locator("[data-return-receive]").click();
  await admin.locator("[data-return-confirm]").click();
  await expect(admin.locator("[data-inspect-line]").first()).toBeVisible();
  await admin.locator("[data-return-inspect]").click();
  await admin.locator("[data-return-refund]").click();
  await admin.locator("[data-return-confirm]").click();
  // o bucată: 300,00 − 30,00 (partea ei din cupon)
  await expect(admin.locator("[data-return-refund-state]")).toContainText("270,00");
  await admin.context().close();
});

test("generatorul face 5 coduri, iar lista se descarcă în CSV pentru Excel", async ({ page }) => {
  await login(page, manager, "/admin/marketing/reduceri/generator");
  await expect(
    page.getByRole("navigation", { name: "Poziția în pagină" }).locator("[aria-current]"),
  ).toHaveText("Generează coduri");
  await page.getByLabel("Nume intern").fill(`E2E cupon lot ${tag}`);
  await page.getByLabel("Prefix").fill(`L${tag}`);
  await page.getByLabel("Număr de coduri").fill("5");
  await page.getByLabel("Procent (%)").fill("5");
  await page.getByRole("button", { name: "Generează" }).click();
  await expect(page.locator("[data-batch-done]")).toContainText("Au fost generate 5 coduri.");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Descarcă lista (CSV)" }).click();
  const file = await readFile(await (await download).path());
  expect([...file.subarray(0, 2)]).toEqual([0xff, 0xfe]);
  const rows = file.subarray(2).toString("utf16le").trim().split("\r\n");
  expect(rows[0]).toContain("Cod\tNume");
  expect(rows).toHaveLength(6);
  const prefix = `L${tag}-`.toUpperCase();
  expect(rows.slice(1).every((row) => row.startsWith(prefix))).toBe(true);
});

test("un cont fără drept pe reduceri nu ajunge la ecrane și nici la fișier", async ({ page }) => {
  await login(page, warehouse, "/admin");
  await expect(page.getByRole("button", { name: "Marketing" })).toHaveCount(0);
  for (const path of ["/admin/marketing/reduceri", "/admin/marketing/reduceri/nou"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/acces-interzis/);
  }
  const file = await page.request.get("/api/admin/discounts/export?lot=orice");
  expect(file.status()).toBe(403);
});
