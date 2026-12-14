import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { setE2eSettings } from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile Fazei 18a pentru autorevizuire (docs/20 §7), pe build de producție, la 390 și 1440 px, în ambele teme: ecranul
 * «Securitate» cu avertismentul despre proxy activ și inactiv, plus un câmp greșit. Se înregistrează DOAR cu
 * `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală; la 390 px, butoanele și câmpurile au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const PATH = "/admin/setari/securitate";
  let owner: Account;

  test.describe.configure({ mode: "serial", timeout: 300_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    owner = await createAccount(request, baseURL as string, "owner");
  });

  test.afterAll(async () => {
    await setE2eSettings({ "auth.trustedProxyHops": 1 });
  });

  async function shot(page: Page, name: string, width: number) {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${name}: derulare orizontală`).toBeLessThanOrEqual(0);
    if (width === 390) {
      const small = await page
        .locator("main button, main input:not([type=checkbox])")
        .evaluateAll((elements) =>
          elements
            .filter((element) => {
              const box = element.getBoundingClientRect();
              return box.width > 0 && box.height > 0 && box.height < 43.5;
            })
            .map((element) => element.id || element.textContent || element.tagName),
        );
      expect(small, `${name}: ținte sub 44 px`).toEqual([]);
    }
    await page.screenshot({ path: join(captureDir as string, `${name}.png`), fullPage: true });
  }

  test("«Securitate»: avertisment inactiv, activ și un câmp greșit", async ({
    browser,
    baseURL,
  }) => {
    for (const width of [390, 1440]) {
      for (const scheme of ["light", "dark"] as const) {
        const context = await browser.newContext({
          baseURL,
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          ...(width === 390 ? { deviceScaleFactor: 2, hasTouch: true } : {}),
        });
        await context.addInitScript(
          (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
          scheme,
        );
        const page = await context.newPage();
        await setE2eSettings({ "auth.trustedProxyHops": 1 });
        await login(page, owner, PATH);
        await expect(page.locator("[data-proxy-warning]")).toHaveCount(0);
        await shot(page, `securitate-fara-avertisment-${scheme}-${width}`, width);

        await setE2eSettings({ "auth.trustedProxyHops": 0 });
        await page.goto(PATH);
        await expect(page.locator("[data-proxy-warning]")).toBeVisible();
        await shot(page, `securitate-avertisment-${scheme}-${width}`, width);

        await page.locator('[data-setting="auth.loginMaxAttempts"]').fill("0");
        await page.getByRole("button", { name: "Salvează", exact: true }).click();
        await expect(page.getByRole("alert").filter({ hasText: "număr întreg" })).toBeVisible();
        // câmpul greșit primește focus și se vede: bara de salvare de jos nu îl acoperă
        const bad = page.locator('[data-setting="auth.loginMaxAttempts"]');
        await expect(bad).toBeFocused();
        await expect
          .poll(() =>
            bad.evaluate((input) => {
              const box = input.getBoundingClientRect();
              const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
              return top === input;
            }),
          )
          .toBe(true);
        await page.screenshot({
          path: join(captureDir as string, `securitate-focus-${scheme}-${width}.png`),
        });
        await shot(page, `securitate-camp-gresit-${scheme}-${width}`, width);
        await context.close();
      }
    }
  });
}
