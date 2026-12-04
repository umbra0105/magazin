import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  fillE2eLegalDraft,
  removeE2eLegalVersions,
  setE2eStorefrontDarkMode,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { LEGAL_KINDS, LEGAL_SLUGS } from "../packages/shared/src/legal";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile Fazei 16d pentru autorevizuire (docs/20 §7), pe ecranele reale ale build-ului de producție, la 390 și 1440 px,
 * în ambele teme: bannerul de cookie-uri, pagina provizorie, ecranele paginilor legale din administrare și cele șase pagini
 * publicate (cu ciorna generată, locurile necompletate umplute cu un text de probă). Se înregistrează DOAR cu
 * `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală; la 390 px, butoanele și câmpurile au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const LIST = "/admin/continut/pagini-legale";
  const SAMPLE = "text de probă";
  const problems: string[] = [];
  let owner: Account;
  let darkBefore = false;

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  const revalidate = async (appUrl: string) =>
    createRemoteRevalidator({
      appUrl,
      appKey: process.env["APP_KEY"] ?? "",
      logger: {
        warn: (detail, message) => {
          throw new Error(`${message}: ${JSON.stringify(detail)}`);
        },
      },
    })(["legal", "cms", "storefront-chrome"]);

  test.beforeAll(async ({ request, baseURL }) => {
    owner = await createAccount(request, baseURL as string, "owner");
    await removeE2eLegalVersions();
    darkBefore = await setE2eStorefrontDarkMode(true);
    await revalidate(baseURL as string);
  });

  test.afterAll(async ({ baseURL, request }) => {
    await removeE2eLegalVersions();
    await setE2eStorefrontDarkMode(darkBefore);
    await revalidate(baseURL as string);
    const paths = Object.values(LEGAL_SLUGS).map((slug) => `/${slug}`);
    for (const path of [...paths, "/", "/contact", "/sitemap.xml"]) await request.get(path);
  });

  async function shot(page: Page, name: string, options: { full?: boolean; touch?: string } = {}) {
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
    await page.screenshot({
      path: join(captureDir as string, `${name}.png`),
      fullPage: options.full ?? true,
    });
  }

  /** Rulează pe fiecare lățime și temă, într-un context nou; `suffix` intră în numele fișierului. */
  async function everySize(
    browser: Browser,
    baseURL: string,
    run: (page: Page, suffix: string) => Promise<void>,
    options: { admin?: boolean; consent?: boolean } = {},
  ) {
    for (const width of WIDTHS) {
      for (const scheme of SCHEMES) {
        const context = await browser.newContext({
          baseURL,
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          ...(width === 390 ? { deviceScaleFactor: 2 } : {}),
        });
        if (options.admin) {
          await context.addInitScript(
            (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
            scheme,
          );
        } else if (!options.consent) {
          await context.addCookies([{ name: "ecom_consent", value: "v1.a0.m0", url: baseURL }]);
        }
        const page = await context.newPage();
        if (options.admin) await login(page, owner, LIST);
        await run(page, `${scheme}-${width}`);
        await context.close();
      }
    }
  }

  const type = (page: Page, kind: string) => page.goto(`${LIST}/${kind}`);

  async function generate(page: Page, kind: string) {
    await type(page, kind);
    await page.getByRole("button", { name: "Generează ciornă" }).click();
    await expect(page.locator("[data-legal-announcement]")).toHaveText("Ciorna a fost generată.");
  }

  async function review(page: Page, kind: string) {
    await fillE2eLegalDraft(kind, SAMPLE);
    await type(page, kind);
    await page.getByRole("button", { name: "Marchează ca revizuit juridic" }).click();
    const dialog = page.getByRole("dialog", { name: "Marchează ca revizuit juridic" });
    await dialog.getByLabel("Cine a revizuit sau o notă").fill("Avocat de probă");
    await dialog.getByRole("button", { name: "Marchează revizuită" }).click();
    await expect(dialog).toBeHidden();
  }

  async function publish(page: Page, version: number) {
    await page.getByRole("button", { name: "Publică versiunea", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: `Publică versiunea ${version}` });
    await dialog.getByLabel("Ce s-a schimbat (nu apare public)").fill("Prima formă de probă");
    await dialog.getByRole("button", { name: `Publică versiunea ${version}` }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("[data-legal-announcement]")).toHaveText(
      `Versiunea ${version} a fost publicată.`,
    );
  }

  test("bannerul de cookie-uri la prima vizită", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto("/");
        const banner = page.locator("[data-consent-banner]");
        await expect(banner).toBeVisible();
        const box = await banner.boundingBox();
        console.log(`banner ${suffix}: ${Math.round(box?.height ?? 0)} px`);
        await shot(page, `banner-${suffix}`, { full: false, touch: "[data-consent-banner]" });
      },
      { consent: true },
    );
  });

  test("pagina provizorie, înainte de orice publicare", async ({ browser, baseURL }) => {
    await everySize(browser, baseURL as string, async (page, suffix) => {
      await page.goto("/anpc-sal-sol");
      await expect(page.locator("main")).toContainText("În curs de redactare");
      await shot(page, `vitrina-provizorie-${suffix}`);
    });
  });

  test("admin: ciorna generată, dialogurile de revizuire și publicare", async ({
    browser,
    baseURL,
  }) => {
    const setup = await browser.newContext({ baseURL: baseURL as string });
    const worker = await setup.newPage();
    await login(worker, owner, LIST);
    await generate(worker, "terms");
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await type(page, "terms");
        await shot(page, `admin-ciorna-${suffix}`, { touch: "main" });
      },
      { admin: true },
    );
    await fillE2eLegalDraft("terms", SAMPLE);
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await type(page, "terms");
        await page.getByRole("button", { name: "Marchează ca revizuit juridic" }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await shot(page, `admin-dialog-revizuire-${suffix}`, {
          full: false,
          touch: "dialog[open]",
        });
      },
      { admin: true },
    );
    await review(worker, "terms");
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await type(page, "terms");
        await page.getByRole("button", { name: "Publică versiunea", exact: true }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await shot(page, `admin-dialog-publicare-${suffix}`, {
          full: false,
          touch: "dialog[open]",
        });
      },
      { admin: true },
    );
    await publish(worker, 1);
    await generate(worker, "terms");
    await review(worker, "terms");
    await publish(worker, 2);
    // lista cu toate stările: publicată, ciornă, revizuită, fără text
    await generate(worker, "privacy");
    await generate(worker, "cookies");
    await review(worker, "cookies");
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto(LIST);
        await shot(page, `admin-lista-${suffix}`, { touch: "main" });
        await type(page, "terms");
        await shot(page, `admin-istoric-${suffix}`, { touch: "main" });
        await page.locator('[data-legal-version="1"]').getByRole("link").click();
        await page.waitForURL(/pagini-legale\/terms\/[a-z0-9]+$/);
        await shot(page, `admin-versiune-${suffix}`, { touch: "main" });
      },
      { admin: true },
    );
    await type(worker, "cookies");
    await publish(worker, 1);
    await review(worker, "privacy");
    await publish(worker, 1);
    for (const kind of ["returns", "gdpr", "anpc"]) {
      await generate(worker, kind);
      await review(worker, kind);
      await publish(worker, 1);
    }
    await setup.close();
  });

  test("vitrina: cele șase pagini publicate", async ({ browser, baseURL }) => {
    await everySize(browser, baseURL as string, async (page, suffix) => {
      for (const kind of LEGAL_KINDS) {
        await page.goto(`/${LEGAL_SLUGS[kind]}`);
        await expect(page.locator("[data-legal-meta]")).toContainText("Versiunea");
        await shot(page, `vitrina-${kind}-${suffix}`);
      }
    });
  });

  test("invarianți", () => {
    expect(problems).toEqual([]);
  });
}
