import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { clearE2eSettings } from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile Fazei 18d pentru autorevizuire (docs/20 §7), pe build de producție, la 390 și 1440 px, în ambele teme: cardul
 * «Primii pași» din Panou (Owner și Admin) și dialogul «Ascunde lista». Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`.
 * Invarianți: fără derulare orizontală; la 390 px, butoanele și legăturile cardului au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  let owner: Account;
  let admin: Account;

  test.describe.configure({ mode: "serial", timeout: 300_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    await clearE2eSettings(["onboarding.hidden", "onboarding.appKeySavedAt"]);
    owner = await createAccount(request, baseURL as string, "owner");
    admin = await createAccount(request, baseURL as string, "admin");
  });

  test.afterAll(async () => {
    await clearE2eSettings(["onboarding.hidden", "onboarding.appKeySavedAt"]);
  });

  async function shot(page: Page, name: string, width: number) {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${name}: derulare orizontală`).toBeLessThanOrEqual(0);
    if (width === 390) {
      const small = await page
        .locator("[data-onboarding] button, [data-onboarding] a")
        .evaluateAll((elements) =>
          elements
            .filter((element) => {
              const box = element.getBoundingClientRect();
              return box.width > 0 && box.height > 0 && box.height < 43.5;
            })
            .map((element) => element.textContent ?? element.tagName),
        );
      expect(small, `${name}: ținte sub 44 px`).toEqual([]);
    }
    await page.screenshot({ path: join(captureDir as string, `${name}.png`), fullPage: true });
  }

  test("«Primii pași»: Owner, dialogul de ascundere și Admin, în ambele teme", async ({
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

        await login(page, owner, "/admin");
        await expect(page.locator("[data-onboarding]")).toBeVisible();
        await shot(page, `primii-pasi-owner-${scheme}-${width}`, width);

        await page.getByRole("button", { name: "Ascunde lista" }).click();
        await expect(
          page.getByRole("dialog", { name: "Ascunzi lista «Primii pași»?" }),
        ).toBeVisible();
        await shot(page, `primii-pasi-dialog-${scheme}-${width}`, width);
        await page.keyboard.press("Escape");

        const second = await browser.newContext({
          baseURL,
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          ...(width === 390 ? { deviceScaleFactor: 2, hasTouch: true } : {}),
        });
        await second.addInitScript(
          (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
          scheme,
        );
        const adminPage = await second.newPage();
        await login(adminPage, admin, "/admin");
        await expect(adminPage.locator("[data-onboarding]")).toBeVisible();
        await shot(adminPage, `primii-pasi-admin-${scheme}-${width}`, width);
        await second.close();
        await context.close();
      }
    }
  });
}
