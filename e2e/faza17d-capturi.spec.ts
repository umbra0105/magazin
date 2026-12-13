import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  changeE2eCartProduct,
  clearE2eRateLimits,
  clearE2eSetting,
  e2eGtin,
  makeE2eFeedEligible,
  placeE2eProductInCatalog,
  removeE2eCarts,
  removeE2eCatalogRefs,
  removeE2eFeedMedia,
  removeE2eProducts,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  setE2eFeatureFlag,
  setE2eProductSeo,
  setE2eSetting,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile Fazei 17d pentru autorevizuire (docs/20 §7), pe ecranele reale ale build-ului de producție, la 390 și 1440 px, în ambele
 * teme: «Feed Merchant» (stare, excluse, categorii Google, setări), «Analytics» și «Audit SEO». Se înregistrează DOAR cu
 * `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală; la 390 px, butoanele și câmpurile au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const tag = randomBytes(3).toString("hex");
  const problems: string[] = [];
  let owner: Account;
  let main: E2eCartProduct;

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    await setE2eFeatureFlag("merchantFeed", true);
    await setE2eFeatureFlag("analytics", true);
    await setE2eSetting("analytics.measurementId", "G-CAPTURA123");
    await seedE2eCatalogRefs(tag);
    main = await seedE2eCartProduct(tag, "captura", { price: 129_900 });
    const pricey = await seedE2eCartProduct(tag, "scump", { price: 6_000_000 });
    const bare = await seedE2eCartProduct(tag, "fara-seo", { price: 25_000 });
    let gtin = parseInt(tag, 16);
    for (const product of [main, pricey, bare]) {
      await makeE2eFeedEligible(product, tag, e2eGtin(gtin++));
    }
    const noEan = await seedE2eCartProduct(tag, "fara-ean", { price: 31_000 });
    await makeE2eFeedEligible(noEan, tag, null);
    await setE2eProductSeo(main.slug, {
      seoTitle: `Titlu SEO ${tag}`,
      seoDescription: `Descriere SEO ${tag}`,
      description: `<p>${"O pompă de căldură eficientă, cu descriere lungă. ".repeat(3)}</p>`,
    });
    await setE2eProductSeo(bare.slug, { title: `AAA Audit ${tag}`, seoDescription: null });
    await placeE2eProductInCatalog(main.productId, { sortOrder: -2_000, tag });
    await changeE2eCartProduct(pricey, { price: 6_000_000 });
    owner = await createAccount(request, baseURL as string, "owner");
  });

  test.beforeEach(async () => {
    await clearE2eRateLimits();
  });

  test.afterAll(async () => {
    await removeE2eCarts();
    await removeE2eProducts();
    await removeE2eFeedMedia(tag);
    await removeE2eCatalogRefs();
    await clearE2eSetting("analytics.measurementId");
    await setE2eFeatureFlag("merchantFeed", false);
    await setE2eFeatureFlag("analytics", false);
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
        await context.addInitScript(
          (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
          scheme,
        );
        const page = await context.newPage();
        await login(page, owner, "/admin/marketing/feed-merchant");
        await run(page, `${scheme}-${width}`);
        await context.close();
      }
    }
  }

  test("Feed Merchant: stare, excluse, categorii Google și setări", async ({
    browser,
    baseURL,
  }) => {
    await everySize(browser, baseURL as string, async (page, suffix) => {
      await page.goto("/admin/marketing/feed-merchant");
      await page.locator("[data-feed-refresh]").click();
      await expect(page.getByText("Feed-ul a fost regenerat.")).toBeVisible();
      await expect(page.locator("[data-feed-preview]")).toBeVisible();
      await shot(page, `admin-feed-stare-${suffix}`, { touch: "main" });
      await page.goto("/admin/marketing/feed-merchant/excluse");
      await expect(page.locator("[data-feed-excluded]").first()).toBeVisible();
      await shot(page, `admin-feed-excluse-${suffix}`, { touch: "main" });
      await page.goto("/admin/marketing/feed-merchant/avertizari");
      await expect(page.locator("[data-feed-warning]").first()).toBeVisible();
      await shot(page, `admin-feed-avertizari-${suffix}`, { touch: "main" });
      await page.goto("/admin/marketing/feed-merchant/categorii");
      await expect(page.locator("[data-feed-category]").first()).toBeVisible();
      await shot(page, `admin-feed-categorii-${suffix}`, { touch: "main" });
      await page.goto("/admin/marketing/feed-merchant/setari");
      await expect(page.getByRole("button", { name: "Salvează setările" })).toBeVisible();
      await shot(page, `admin-feed-setari-${suffix}`, { touch: "main" });
    });
  });

  test("Analytics", async ({ browser, baseURL }) => {
    await everySize(browser, baseURL as string, async (page, suffix) => {
      await page.goto("/admin/marketing/analytics");
      await expect(page.locator("[data-analytics-form]")).toBeVisible();
      await shot(page, `admin-analytics-${suffix}`, { touch: "main" });
      await page.getByLabel("ID de măsurare").fill("UA-1");
      await page.getByRole("button", { name: "Salvează", exact: true }).click();
      await expect(page.getByText("ID-ul trebuie să aibă forma G-XXXXXXXXXX")).toBeVisible();
      await shot(page, `admin-analytics-eroare-${suffix}`, { touch: "main" });
    });
  });

  test("Audit SEO", async ({ browser, baseURL }) => {
    await everySize(browser, baseURL as string, async (page, suffix) => {
      await page.goto("/admin/marketing/audit-seo");
      await expect(page.locator("[data-audit-counts]")).toBeVisible();
      await shot(page, `admin-audit-seo-${suffix}`, { touch: "main" });
      await page.goto("/admin/marketing/audit-seo?tip=no_seo_description");
      await expect(page.locator('[data-audit-issue="no_seo_description"]').first()).toBeVisible();
      await shot(page, `admin-audit-seo-filtrat-${suffix}`, { touch: "main" });
    });
  });

  test("invarianți", () => {
    expect(problems).toEqual([]);
  });
}
