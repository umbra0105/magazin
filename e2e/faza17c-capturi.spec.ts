import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  issueConfirmToken,
  issueNewsletterUnsubscribeToken,
} from "../packages/core/src/marketing/newsletter-tokens";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import {
  clearE2eRateLimits,
  e2eNewsletterEmail,
  removeE2eCarts,
  removeE2eNewsletter,
  removeE2eProducts,
  seedE2eAbandonedCart,
  seedE2eCartProduct,
  seedE2eMarketingConsent,
  seedE2eReminder,
  seedE2eSubscriber,
  setE2eFeatureFlag,
  setE2eStorefrontDarkMode,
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
 * Capturile Fazei 17c pentru autorevizuire (docs/20 §7), pe ecranele reale ale build-ului de producție, la 390 și 1440 px, în ambele
 * teme: subsolul cu formularul, bifa de la comandă, paginile de confirmare, dezabonare și rezultat, «Abonați», setările newsletterului
 * și «Coș abandonat». Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală; la 390 px, butoanele și
 * câmpurile au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const tag = randomBytes(3).toString("hex");
  const problems: string[] = [];
  let owner: Account;
  let customer: Account;
  let produs: E2eCartProduct;
  let confirmUrl = "";
  let unsubscribeUrl = "";
  let darkBefore = false;

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    await setE2eFeatureFlag("newsletter", true);
    await setE2eFeatureFlag("abandonedCart", true);
    produs = await seedE2eCartProduct(tag, "captura", { price: 129_900 });
    const url = baseURL as string;
    owner = await createAccount(request, url, "owner");
    customer = await createAccount(request, url, "");
    await seedE2eMarketingConsent(customer.email);
    await seedE2eAbandonedCart({ email: customer.email, variantSku: produs.sku, idleMinutes: 5 });
    await seedE2eReminder(customer.email, 1, "sent", null);
    await seedE2eReminder(customer.email, 2, "skipped", "order_placed");
    await seedE2eSubscriber(e2eNewsletterEmail("confirmat", tag), "confirmed");
    await seedE2eSubscriber(e2eNewsletterEmail("asteptare", tag), "pending");
    await seedE2eSubscriber(e2eNewsletterEmail("dezabonat", tag), "unsubscribed");
    const pending = await seedE2eSubscriber(e2eNewsletterEmail("link", tag), "pending");
    const key = process.env["APP_KEY"] ?? "";
    confirmUrl = `/confirmare-newsletter/${issueConfirmToken(
      key,
      { subscriberId: pending.id, consentAt: new Date() },
      new Date(Date.now() + 86_400_000),
    )}`;
    unsubscribeUrl = `/dezabonare-newsletter/${issueNewsletterUnsubscribeToken(key, pending.id)}`;
    darkBefore = await setE2eStorefrontDarkMode(true);
    const revalidate = createRemoteRevalidator({
      appUrl: url,
      appKey: key,
      logger: {
        warn: (detail, message) => {
          throw new Error(`${message}: ${JSON.stringify(detail)}`);
        },
      },
    });
    await revalidate(["storefront-chrome", "catalog"]);
  });

  test.beforeEach(async () => {
    await clearE2eRateLimits();
  });

  test.afterAll(async () => {
    await setE2eStorefrontDarkMode(darkBefore);
    await removeE2eCarts();
    await removeE2eNewsletter({ tag, emails: [customer.email] });
    await removeE2eProducts();
    await setE2eFeatureFlag("newsletter", false);
    await setE2eFeatureFlag("abandonedCart", false);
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

  test("subsolul cu formularul de înscriere", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await expect(async () => {
          await page.goto("/");
          await expect(page.locator("[data-newsletter-form]")).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 90_000, intervals: [2_000] });
        await page.locator("[data-newsletter-form]").scrollIntoViewIfNeeded();
        await shot(page, `subsol-formular-${suffix}`, { touch: "[data-newsletter-form]" });
        await page.getByLabel("Adresa ta de email").fill("nu-e-email");
        await page.getByRole("button", { name: "Mă abonez" }).click();
        await expect(page.getByText("Scrie o adresă de email validă")).toBeVisible();
        await shot(page, `subsol-eroare-${suffix}`, { touch: "[data-newsletter-form]" });
      },
      null,
    );
  });

  test("bifa de la comandă", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await addToCart(page, produs);
        await toPayment(page, `capt-${tag}@e2e-comanda.invalid`);
        await step(page, "payment").locator('[data-method="cod"] input').check();
        await page.locator('[data-continue="payment"]').click();
        await expect(page.locator("[data-newsletter-optin]")).toBeVisible();
        await page.locator("[data-newsletter-optin]").scrollIntoViewIfNeeded();
        await shot(page, `checkout-bifa-${suffix}`, { touch: "[data-newsletter-optin]" });
      },
      null,
    );
  });

  test("paginile de confirmare, dezabonare și rezultat", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto(confirmUrl);
        await expect(page.locator("[data-newsletter-confirm-page]")).toBeVisible();
        await shot(page, `confirmare-${suffix}`, { touch: "main" });
        await page.goto(unsubscribeUrl);
        await expect(page.locator("[data-newsletter-unsubscribe='ready']")).toBeVisible();
        await shot(page, `dezabonare-${suffix}`, { touch: "main" });
        await page.goto("/newsletter-rezultat?a=confirmare&s=confirmat");
        await expect(page.locator("[data-newsletter-result]")).toBeVisible();
        await shot(page, `rezultat-confirmat-${suffix}`);
        await page.goto("/newsletter-rezultat?a=dezabonare&s=gata");
        await expect(page.locator("[data-newsletter-result]")).toBeVisible();
        await shot(page, `rezultat-dezabonat-${suffix}`);
      },
      null,
    );
  });

  test("administrare: abonați, setări și coș abandonat", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto("/admin/marketing/abonati");
        await expect(page.locator("[data-subscriber-row]").first()).toBeVisible();
        await shot(page, `admin-abonati-${suffix}`, { touch: "main" });
        await page.locator("[data-subscriber-delete]").first().click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await shot(page, `admin-abonati-sterge-${suffix}`, { touch: "[role=dialog]" });
        await page.keyboard.press("Escape");
        await page.goto("/admin/marketing/abonati/setari");
        await expect(page.getByRole("button", { name: "Salvează setările" })).toBeVisible();
        await shot(page, `admin-setari-newsletter-${suffix}`, { touch: "main" });
        await page.goto("/admin/marketing/cos-abandonat");
        await expect(page.locator("[data-abandoned-figures]")).toBeVisible();
        await shot(page, `admin-cos-abandonat-${suffix}`, { touch: "main" });
      },
      { account: owner, next: "/admin/marketing/abonati", admin: true },
    );
  });

  test("invarianți", () => {
    expect(problems).toEqual([]);
  });
}
