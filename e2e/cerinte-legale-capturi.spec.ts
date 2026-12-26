import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  removeE2eProducts,
  removeE2eWithdrawals,
  seedE2eCartProduct,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";
import { uniqueClientIp } from "./support/client-ip";

/**
 * Capturile mini-fazei `cerinte-legale` pentru autorevizuire (docs/20 §7), pe build de producție, la 390 și 1440 px, în
 * ambele teme. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`. Invariant: fără derulare orizontală.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const tag = randomBytes(3).toString("hex");
  let owner: Account;
  let product: E2eCartProduct;

  test.describe.configure({ mode: "serial", timeout: 480_000 });
  test.use({ extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() } });

  test.beforeAll(async ({ request, baseURL }) => {
    owner = await createAccount(request, baseURL as string, "owner");
    product = await seedE2eCartProduct(tag, "captura", { price: 19_900 });
  });

  test.afterAll(async () => {
    await removeE2eWithdrawals(tag);
    await removeE2eProducts();
  });

  async function shot(page: Page, name: string, fullPage = true) {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${name}: derulare orizontală`).toBeLessThanOrEqual(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(captureDir as string, `${name}.png`), fullPage });
  }

  test("retragere, garanție, subsol și declarațiile din admin", async ({ browser, baseURL }) => {
    for (const width of [390, 1440]) {
      for (const scheme of ["light", "dark"] as const) {
        const context = await browser.newContext({
          baseURL,
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() },
          ...(width === 390 ? { deviceScaleFactor: 2, hasTouch: true } : {}),
        });
        await context.addInitScript(
          (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
          scheme,
        );
        const page = await context.newPage();
        const id = `${scheme}-${width}`;

        await page.goto("/retragere?comanda=1234");
        // bannerul de cookie-uri ar acoperi capturile
        await page.getByRole("button", { name: "Refuz" }).click();
        await shot(page, `retragere-formular-${id}`);
        await page.getByLabel("Nume și prenume").fill("Ana Santinelă");
        await page
          .getByLabel("Email pentru confirmare")
          .fill(`cap-${id}-${tag}${E2E_ORDER_EMAIL_DOMAIN}`);
        await page.getByRole("button", { name: "Continuă" }).click();
        await expect(page.locator("[data-withdrawal-summary]")).toBeVisible();
        await shot(page, `retragere-verificare-${id}`);
        await page.getByRole("button", { name: "Confirmați retragerea" }).click();
        await expect(page.locator("[data-withdrawal-done]")).toBeVisible();
        await shot(page, `retragere-gata-${id}`);

        await page.goto(`/produs/${product.slug}`);
        await shot(page, `produs-garantie-inchisa-${id}`, false);
        await page.locator("[data-guarantee-notice] > button").click();
        await expect
          .poll(() =>
            page
              .locator("[data-guarantee-image]")
              .evaluate((el) => (el as HTMLImageElement).complete),
          )
          .toBe(true);
        await shot(page, `produs-garantie-deschisa-${id}`, false);
        await page.goto("/garantie-legala");
        await shot(page, `pagina-garantie-${id}`);
        await page.locator("footer").screenshot({ path: join(captureDir, `subsol-${id}.png`) });

        await login(page, owner, "/admin/comenzi/retrageri");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await shot(page, `admin-retrageri-lista-${id}`);
        await page.locator('a[href^="/admin/comenzi/retrageri/"]').first().click();
        await expect(page).toHaveURL(/\/retrageri\/.+/);
        await expect(page.getByRole("button", { name: /prelucrat/i })).toBeVisible();
        await shot(page, `admin-retrageri-detaliu-${id}`);
        await context.close();
      }
    }
  });
}
