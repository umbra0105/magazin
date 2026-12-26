import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  clearE2eSettings,
  removeE2eCarts,
  removeE2eProducts,
  seedE2eCartProduct,
  seedE2eCheckoutSettings,
  seedE2eDigitalProduct,
  type E2eCartProduct,
  type E2eDigitalProduct,
} from "../packages/core/test/e2e-support";
import { uniqueClientIp } from "./support/client-ip";
import { pickOption } from "./support/pick";

/**
 * Notificarea armonizată despre garanția legală (Regulamentul (UE) 2025/1960), pe build de producție: fraza vizibilă la
 * produsele fizice și în checkout (înainte de butonul de comandă), notificarea la primul clic, lizibilă și la 360 px, pagina
 * din subsol. Produsele digitale nu o arată.
 */
const tag = randomBytes(3).toString("hex");
const SUMMARY = "Drepturile tale privind garanția legală (minimum 2 ani)";
const EUROPE = "europa.eu/youreurope/garanții";
let physical: E2eCartProduct;
let digital: E2eDigitalProduct;

test.describe.configure({ mode: "serial" });
test.use({ extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() } });

test.beforeAll(async () => {
  await seedE2eCheckoutSettings();
  physical = await seedE2eCartProduct(tag, "garantie", { price: 19_900 });
  digital = await seedE2eDigitalProduct(tag, "garantie", { maxDownloads: null });
});

test.afterAll(async () => {
  await removeE2eCarts();
  await removeE2eProducts();
  await clearE2eSettings([
    "company.legalName",
    "company.bankName",
    "company.iban",
    "shipping.pickupEnabled",
    "checkout.orderNumberDigits",
  ]);
});

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** Imaginea oficială încărcată și nemicșorată sub mărimea la care se citește. */
async function expectReadableNotice(page: Page) {
  const image = page.locator("[data-guarantee-image]");
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect((await image.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(575);
  await expect(image).toHaveAttribute("alt", /garanția legală/);
}

/** Zona imaginii nu are nimic ascuns în lateral. */
async function expectWholeNotice(page: Page) {
  const region = page.getByRole("region", { name: "Garanția legală" });
  expect(await region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
}

// fereastra e nativă (`popover`): butonul nu așteaptă scripturile paginii, de aceea «forms-activation» îl lasă activ
test("fraza deschide notificarea și fără scripturile paginii", async ({ page }) => {
  await page.route(/\.js(\?.*)?$/, (route) => route.abort());
  await page.goto(`/produs/${physical.slug}`);
  await page.locator("[data-guarantee-notice]").getByRole("button", { name: SUMMARY }).click();
  await expectReadableNotice(page);
});

test("produs fizic, la 360 px: fraza e la vedere, notificarea apare la clic și se poate citi", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/produs/${physical.slug}`);
  const notice = page.locator("[data-guarantee-notice]");
  await expect(notice.getByText(SUMMARY)).toBeVisible();
  await expect(page.locator("[data-guarantee-image]")).toBeHidden();

  await notice.getByRole("button", { name: SUMMARY }).click();
  await expectReadableNotice(page);
  expect(await noSideScroll(page)).toBe(true);
  await expect(notice.getByRole("link", { name: EUROPE })).toHaveAttribute(
    "href",
    "https://europa.eu/youreurope/garanții",
  );
  // fișierul oficial, deschis întreg
  const full = await notice
    .getByRole("link", { name: "Deschide notificarea la mărime completă" })
    .getAttribute("href");
  const file = await page.request.get(full as string);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("image/svg+xml");
  // echivalentul ca text
  await notice.getByText("Textul notificării").click();
  await expect(notice.getByText("nu corespund descrierii;")).toBeVisible();
});

// pe calculator fereastra e destul de lată: notificarea nu se taie în lateral
test("produs fizic, pe calculator: notificarea se vede pe toată lățimea și se închide cu Esc", async ({
  page,
}) => {
  await page.goto(`/produs/${physical.slug}`);
  await page.locator("[data-guarantee-notice]").getByRole("button", { name: SUMMARY }).click();
  await expectReadableNotice(page);
  await expectWholeNotice(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-guarantee-image]")).toBeHidden();
});

test("produs digital: fără notificarea pentru bunuri", async ({ page }) => {
  await page.goto(`/produs/${digital.slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(digital.title);
  await expect(page.locator("[data-guarantee-notice]")).toHaveCount(0);
});

test("checkout: notificarea e înaintea butonului de comandă", async ({ page }) => {
  await page.goto(`/produs/${physical.slug}`);
  await page.locator("[data-add-button]").click();
  await expect(page.locator("[data-cart-drawer] [data-cart-line]").first()).toBeVisible();
  await page.goto("/checkout");
  const step = (id: string) => page.locator(`[data-step="${id}"]`);
  const next = (id: string) => page.locator(`[data-continue="${id}"]`).click();
  await step("contact").getByLabel("Adresa de email").fill(`garantie-${tag}@example.test`);
  await step("contact").getByLabel("Telefon").fill("0722 123 456");
  await next("contact");
  const delivery = step("delivery");
  await delivery.getByLabel("Nume și prenume").fill("Ion Popescu");
  await pickOption(delivery.getByLabel("Județ"), "Alba");
  const locality = delivery.getByLabel("Localitate");
  await expect(locality).toBeEnabled();
  await pickOption(locality, "Alba Iulia");
  await delivery.getByLabel("Strada, numărul, blocul, apartamentul").fill("Str. Exemplu 1");
  await delivery.getByLabel("Cod poștal").fill("510005");
  await next("delivery");
  await step("shipping").locator('[data-offer="demo:courier"] input').check();
  await next("shipping");
  await next("billing");
  await step("payment").locator('[data-method="cod"] input').check();
  await next("payment");

  const submit = page.locator("[data-checkout-submit]");
  await expect(submit).toBeVisible();
  const notice = page.locator("[data-guarantee-notice]");
  await expect(notice.getByText(SUMMARY)).toBeVisible();
  const before = await notice.evaluate((el) => {
    const button = document.querySelector("[data-checkout-submit]") as Element;
    return Boolean(el.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(before).toBe(true);
  await notice.getByRole("button", { name: SUMMARY }).click();
  await expectReadableNotice(page);
  await expectWholeNotice(page);
  await notice.getByRole("button", { name: "Închide" }).click();
  await expect(page.locator("[data-guarantee-image]")).toBeHidden();
});

// adresa din emailul de confirmare: încărcare directă, sub politica de conținut strictă
test("pagina notificării se vede și deschisă direct", async ({ page }) => {
  await page.goto("/garantie-legala");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectReadableNotice(page);
  await expect(page.locator("footer")).toBeVisible();
});

test("subsol: legătura duce la pagina cu notificarea", async ({ page }) => {
  await page.goto("/");
  await page.locator("footer").getByRole("link", { name: "Garanția legală" }).click();
  await expect(page).toHaveURL(/\/garantie-legala$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garanția legală");
  await expectReadableNotice(page);
});
