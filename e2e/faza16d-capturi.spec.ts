import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * Capturile Fazei 16d pentru autorevizuire (docs/20 §7), la 390 și 1440 px, în ambele teme. Se înregistrează DOAR cu
 * `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală; la 390 px, butoanele bannerului de cookie-uri au cel puțin
 * 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const problems: string[] = [];

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  async function shot(page: Page, name: string) {
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => void (await document.fonts.ready));
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 0) problems.push(`${name}: derulare orizontală ${overflow} px`);
    await page.screenshot({ path: join(captureDir as string, `${name}.png`) });
  }

  async function everySize(
    browser: Browser,
    baseURL: string,
    run: (page: Page, suffix: string, width: number) => Promise<void>,
  ) {
    for (const width of WIDTHS) {
      for (const scheme of SCHEMES) {
        const context = await browser.newContext({
          baseURL,
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          ...(width === 390 ? { deviceScaleFactor: 2 } : {}),
        });
        await run(await context.newPage(), `${scheme}-${width}`, width);
        await context.close();
      }
    }
  }

  test("bannerul de cookie-uri la prima vizită", async ({ browser, baseURL }) => {
    await everySize(browser, baseURL as string, async (page, suffix, width) => {
      await page.goto("/");
      const banner = page.locator("[data-consent-banner]");
      await expect(banner).toBeVisible();
      const box = await banner.boundingBox();
      console.log(`banner ${suffix}: ${Math.round(box?.height ?? 0)} px`);
      if (width === 390) {
        for (const button of await banner.getByRole("button").all()) {
          const size = await button.boundingBox();
          if ((size?.height ?? 0) < 43.5) problems.push(`${suffix}: buton sub 44 px`);
        }
      }
      await shot(page, `banner-${suffix}`);
    });
  });

  test("invarianți", () => {
    expect(problems).toEqual([]);
  });
}
