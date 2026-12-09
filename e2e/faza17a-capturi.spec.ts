import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eRateLimits,
  clearE2eSettings,
  removeE2eCarts,
  removeE2eDiscounts,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eCartProduct,
  seedE2eCheckoutSettings,
  seedE2eDiscount,
  setE2eStorefrontDarkMode,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { addToCart, createAccount, login, toPayment, type Account } from "./support/card-flow";

/**
 * Capturile Fazei 17a pentru autorevizuire (docs/20 §7), pe ecranele reale ale build-ului de producție, la 390 și 1440 px, în
 * ambele teme: administrarea reducerilor și coșul și comanda cu cupon. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`.
 * Invarianți: fără derulare orizontală; la 390 px, butoanele și câmpurile au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const LIST = "/admin/marketing/reduceri";
  const tag = randomBytes(3).toString("hex");
  const problems: string[] = [];
  let owner: Account;
  let produs: E2eCartProduct;
  let code = "";
  let editorUrl = "";
  let darkBefore = false;

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    await seedE2eCheckoutSettings();
    owner = await createAccount(request, baseURL as string, "owner");
    produs = await seedE2eCartProduct(tag, "captura", { price: 129_900 });
    const main = await seedE2eDiscount(tag, "vara", { percentBps: 1_500 });
    code = main.code;
    editorUrl = `${LIST}/${main.id}`;
    await seedE2eDiscount(tag, "fix", { type: "fixed", amountMinor: 5_000, usageLimit: 100 });
    await seedE2eDiscount(tag, "livrare", { type: "free_shipping" });
    await seedE2eDiscount(tag, "trecut", { endsInDays: -2 });
    darkBefore = await setE2eStorefrontDarkMode(true);
  });

  test.beforeEach(async () => {
    await clearE2eRateLimits();
  });

  test.afterAll(async () => {
    await setE2eStorefrontDarkMode(darkBefore);
    await removeE2eOrders({ tag });
    await removeE2eCarts();
    await removeE2eDiscounts({ tag });
    await removeE2eProducts();
    await clearE2eSettings([
      "company.legalName",
      "company.bankName",
      "company.iban",
      "checkout.orderNumberPrefix",
      "checkout.orderNumberDigits",
    ]);
  });

  async function shot(page: Page, name: string, options: { touch?: string } = {}) {
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => void (await document.fonts.ready));
    const width = page.viewportSize()?.width ?? 0;
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 0) problems.push(`${name}: derulare orizontală ${overflow} px`);
    if (options.touch && width === 390) {
      const small = await page.evaluate((scope) => {
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(
          `${scope} button, ${scope} input:not([type=hidden]):not([type=checkbox]):not([type=radio]), ${scope} select`,
        )) {
          const box = el.getBoundingClientRect();
          if (box.width > 0 && box.height > 0 && box.height < 43.5) {
            const label = (el.textContent || el.getAttribute("aria-label") || el.id).trim();
            out.push(
              `${el.tagName.toLowerCase()} «${label.slice(0, 40)}» ${Math.round(box.height)}px`,
            );
          }
        }
        return out;
      }, options.touch);
      if (small.length > 0) problems.push(`${name}: ținte sub 44 px: ${small.join("; ")}`);
    }
    await page.screenshot({ path: join(captureDir as string, `${name}.png`), fullPage: true });
  }

  async function everySize(
    browser: Browser,
    baseURL: string,
    run: (page: Page, suffix: string) => Promise<void>,
    options: { admin?: boolean } = {},
  ) {
    for (const width of WIDTHS) {
      for (const scheme of SCHEMES) {
        await clearE2eRateLimits();
        const context = await browser.newContext({
          baseURL,
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          ...(width === 390 ? { deviceScaleFactor: 2, hasTouch: true } : {}),
        });
        if (options.admin) {
          await context.addInitScript(
            (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
            scheme,
          );
        } else {
          await context.addCookies([{ name: "ecom_consent", value: "v1.a0.m0", url: baseURL }]);
        }
        const page = await context.newPage();
        if (options.admin) await login(page, owner, LIST);
        await run(page, `${scheme}-${width}`);
        await context.close();
      }
    }
  }

  test("administrarea reducerilor", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto(LIST);
        await expect(page.locator("[data-discount-row]").first()).toBeVisible();
        await shot(page, `admin-lista-${suffix}`, { touch: "main" });
        await page.goto(`${LIST}/nou`);
        await page.getByRole("button", { name: "Creează cuponul" }).click();
        await expect(page.locator("[data-problem]")).toBeVisible();
        await shot(page, `admin-nou-erori-${suffix}`, { touch: "main" });
        await page.goto(editorUrl);
        await shot(page, `admin-cupon-${suffix}`, { touch: "main" });
        await page.goto(`${LIST}/generator`);
        await page.getByLabel("Nume intern").fill(`E2E cupon lot ${tag} ${suffix}`);
        await page.getByLabel("Procent (%)").fill("5");
        await page.getByLabel("Număr de coduri").fill("3");
        await page.getByRole("button", { name: "Generează" }).click();
        await expect(page.locator("[data-batch-done]")).toBeVisible();
        await shot(page, `admin-generator-${suffix}`, { touch: "main" });
      },
      { admin: true },
    );
  });

  test("coșul și comanda cu cupon", async ({ browser, baseURL }) => {
    await everySize(browser, baseURL as string, async (page, suffix) => {
      await addToCart(page, produs);
      await page.goto("/cos");
      const field = page.locator("main [data-coupon-field]");
      await field.getByLabel("Codul cuponului").fill("NUEXISTA12345");
      await field.locator("[data-coupon-apply]").click();
      await expect(field.locator("[data-coupon-error]")).toBeVisible();
      await shot(page, `cos-refuz-${suffix}`, { touch: "[data-coupon-field]" });
      await field.getByLabel("Codul cuponului").fill(code);
      await field.locator("[data-coupon-apply]").click();
      await expect(field.locator('[data-coupon-status="applied"]')).toBeVisible();
      await shot(page, `cos-cupon-${suffix}`, { touch: "[data-coupon-field]" });
      await toPayment(page, `captura-${suffix}-${tag}${E2E_ORDER_EMAIL_DOMAIN}`);
      await expect(page.locator("[data-checkout-summary] [data-summary-coupon]")).toBeVisible();
      await shot(page, `comanda-cupon-${suffix}`, { touch: "[data-coupon-field]" });
    });
  });

  test("invarianți", () => {
    expect(problems).toEqual([]);
  });
}
