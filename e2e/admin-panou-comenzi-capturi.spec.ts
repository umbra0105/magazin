import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser } from "@playwright/test";
import {
  removeE2eCarts,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eBoardOrders,
  seedE2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile mini-fazei `admin-panou-comenzi` pentru autorevizuire (docs/20 §7): Panou și Comenzi, la 1440 și 390 px, în ambele
 * teme, cu comenzi de probă în toate etapele. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`, pe build de producție și pe baza de
 * test. Invariant: fără derulare orizontală a paginii.
 */
const captureDir = process.env["CAPTURE_DIR"];

const SCREENS: readonly (readonly [string, string])[] = [
  ["panou", "/admin"],
  ["comenzi", "/admin/comenzi"],
];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });

  const tag = randomBytes(3).toString("hex");
  let owner: Account;

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    const product = await seedE2eCartProduct(tag, "tabla", { price: 19_900 });
    owner = await createAccount(request, baseURL as string, "owner");
    await seedE2eBoardOrders({ tag, variantSku: product.sku, unitPriceMinor: 19_900 });
  });

  test.afterAll(async () => {
    await removeE2eOrders({ tag });
    await removeE2eCarts();
    await removeE2eProducts();
  });

  async function open(browser: Browser, baseURL: string, width: number, scheme: "light" | "dark") {
    const context = await browser.newContext({
      baseURL,
      viewport: { width, height: width === 390 ? 844 : 900 },
      colorScheme: scheme,
      ...(width === 390 ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}),
    });
    await context.addInitScript(
      (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
      scheme,
    );
    return { context, page: await context.newPage() };
  }

  for (const width of [1440, 390]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`capturi ${width} px, ${scheme}`, async ({ browser, baseURL }) => {
        const { context, page } = await open(browser, baseURL as string, width, scheme);
        await login(page, owner, "/admin");
        for (const [name, href] of SCREENS) {
          await page.goto(href);
          await expect(page.locator("main h1").first()).toBeVisible();
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          expect(overflow, `${name}: derulare orizontală`).toBeLessThanOrEqual(0);
          await page.screenshot({
            path: join(captureDir as string, `${name}-${width}-${scheme}.png`),
            fullPage: true,
          });
          if (width === 390) {
            // ce se vede fără derulare pe un telefon
            await page.screenshot({
              path: join(captureDir as string, `${name}-${width}-${scheme}-ecran.png`),
            });
          }
        }
        await context.close();
      });
    }
  }
}
