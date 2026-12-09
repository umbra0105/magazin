import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  clearE2eRateLimits,
  placeE2eProductInCatalog,
  removeE2eCatalogRefs,
  removeE2eOrders,
  removeE2eProducts,
  removeE2eReviewsOfProducts,
  seedE2eAccountOrder,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  seedE2eReview,
  setE2eFeatureFlag,
  setE2eStorefrontDarkMode,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile Fazei 17b pentru autorevizuire (docs/20 §7), pe ecranele reale ale build-ului de producție, la 390 și 1440 px, în ambele
 * teme: pagina produsului cu recenzii, formularul, contul clientului, lista și detaliul din admin, setările. Se înregistrează DOAR cu
 * `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală; la 390 px, butoanele și câmpurile au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const LIST = "/admin/marketing/recenzii";
  const tag = randomBytes(3).toString("hex");
  const problems: string[] = [];
  let owner: Account;
  let buyer: Account;
  let produs: E2eCartProduct;
  let deAvaluat: E2eCartProduct;
  let detailUrl = "";
  let darkBefore = false;

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    await setE2eFeatureFlag("reviews", true);
    await seedE2eCatalogRefs(tag);
    produs = await seedE2eCartProduct(tag, "captura", { price: 129_900 });
    deAvaluat = await seedE2eCartProduct(tag, "deavaluat", { price: 45_000 });
    await placeE2eProductInCatalog(produs.productId, { sortOrder: -3_000, tag });
    const url = baseURL as string;
    owner = await createAccount(request, url, "owner");
    buyer = await createAccount(request, url, "");
    await seedE2eAccountOrder({
      tag,
      key: "capt",
      customerEmail: buyer.email,
      variantSku: deAvaluat.sku,
      unitPriceMinor: 45_000,
      deliveredDaysAgo: 6,
    });
    const reviewers: Account[] = [];
    for (let i = 0; i < 4; i += 1) reviewers.push(await createAccount(request, url, ""));
    await seedE2eReview({
      productSlug: produs.slug,
      customerEmail: reviewers[0]!.email,
      rating: 5,
      title: "Excelentă, o recomand",
      body: "Funcționează foarte bine de două luni, e liniștită și consumă puțin.\nLivrarea a fost rapidă.",
      verified: true,
      reply: "Mulțumim pentru părere!",
    });
    await seedE2eReview({
      productSlug: produs.slug,
      customerEmail: reviewers[1]!.email,
      rating: 3,
      title: "Ok, dar scumpă",
      body: "Face ce trebuie, dar prețul e mare față de alte modele.",
      displayName: "Anonim",
    });
    await seedE2eReview({
      productSlug: produs.slug,
      customerEmail: reviewers[2]!.email,
      rating: 1,
      body: "Am primit-o cu o zgârietură pe capac. Nemulțumit de ambalare.",
      verified: true,
    });
    const pending = await seedE2eReview({
      productSlug: produs.slug,
      customerEmail: reviewers[3]!.email,
      rating: 4,
      title: "În curs de verificare",
      body: "Recenzie care așteaptă o decizie și conține un link: https://exemplu.ro/oferta",
      status: "pending",
    });
    detailUrl = `${LIST}/${pending}`;
    // recenziile clientului din contul lui: una în așteptare și una respinsă
    await seedE2eReview({
      productSlug: produs.slug,
      customerEmail: buyer.email,
      rating: 2,
      body: "Prima mea părere, scrisă la repezeală.",
      status: "rejected",
      rejectionReason: "spam",
    });
    darkBefore = await setE2eStorefrontDarkMode(true);
  });

  test.beforeEach(async () => {
    await clearE2eRateLimits();
  });

  test.afterAll(async () => {
    await setE2eStorefrontDarkMode(darkBefore);
    await removeE2eReviewsOfProducts([produs.slug, deAvaluat.slug]);
    await removeE2eOrders({ tag });
    await removeE2eProducts();
    await removeE2eCatalogRefs();
    await setE2eFeatureFlag("reviews", false);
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
    who: { account: Account; next: string; admin?: boolean } | null,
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
        if (who?.admin) {
          await context.addInitScript(
            (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
            scheme,
          );
        } else {
          await context.addCookies([{ name: "ecom_consent", value: "v1.a0.m0", url: baseURL }]);
        }
        const page = await context.newPage();
        if (who) await login(page, who.account, who.next);
        await run(page, `${scheme}-${width}`);
        await context.close();
      }
    }
  }

  test("pagina produsului cu recenzii și cardul din listă", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await expect(async () => {
          await page.goto(`/produs/${produs.slug}`);
          await expect(page.locator("[data-review]")).toHaveCount(3, { timeout: 2_000 });
        }).toPass({ timeout: 90_000, intervals: [2_000] });
        await shot(page, `produs-recenzii-${suffix}`);
        await expect(async () => {
          await page.goto("/magazin");
          await expect(page.locator("[data-card-rating]").first()).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 90_000, intervals: [2_000] });
        await shot(page, `card-stele-${suffix}`);
      },
      null,
    );
  });

  test("formularul și contul clientului", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto(`/cont/recenzii/nou?produs=${deAvaluat.slug}`);
        await expect(page.locator("[data-review-form]")).toBeVisible();
        await shot(page, `formular-${suffix}`, { touch: "[data-review-form]" });
        await page.getByRole("button", { name: "Trimite recenzia" }).click();
        await expect(page.getByText("Alege câte stele dai.")).toBeVisible();
        await shot(page, `formular-erori-${suffix}`, { touch: "[data-review-form]" });
        await page.goto("/cont/recenzii");
        await expect(page.locator("[data-own-review]").first()).toBeVisible();
        await shot(page, `cont-recenzii-${suffix}`);
      },
      { account: buyer, next: "/cont/recenzii" },
    );
  });

  test("administrarea recenziilor", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto(LIST);
        await expect(page.locator("[data-review-row]").first()).toBeVisible();
        await shot(page, `admin-lista-${suffix}`, { touch: "main" });
        await page.goto(detailUrl);
        await expect(page.locator("[data-review-text]")).toBeVisible();
        await shot(page, `admin-detaliu-${suffix}`, { touch: "main" });
        await page.locator("[data-reject]").click();
        await expect(page.getByLabel("Motivul (obligatoriu)")).toBeVisible();
        await shot(page, `admin-respinge-${suffix}`, { touch: "[role=dialog]" });
        await page.goto(`${LIST}/setari`);
        await expect(page.getByRole("button", { name: "Salvează setările" })).toBeVisible();
        await shot(page, `admin-setari-${suffix}`, { touch: "main" });
      },
      { account: owner, next: LIST, admin: true },
    );
  });

  test("invarianți", () => {
    expect(problems).toEqual([]);
  });
}
