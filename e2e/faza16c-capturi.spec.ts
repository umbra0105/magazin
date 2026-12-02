import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  clearE2eSettings,
  readE2eMediaByName,
  readE2eProductId,
  removeE2e16c,
  removeE2eProducts,
  seedE2e16cCaptures,
  seedE2eChosenProducts,
  setE2eFeatureFlag,
  setE2eSettings,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { uniqueClientIp } from "./support/client-ip";
import { createAccount, login, type Account } from "./support/card-flow";
import { solidPng } from "./support/png";

/**
 * Capturile Fazei 16c pentru autorevizuire (docs/20 §7): ecranele noi de administrare (colecții, bannere, blog, întrebări,
 * mesaje, «Firmă») și vitrina (anunțul și bannerul de campanie, colecția, blogul, întrebările, contactul), la 390 și
 * 1440 px, în ambele teme. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală; la 390 px,
 * butoanele, câmpurile și selectoarele din admin au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const tag = randomBytes(3).toString("hex");
  const photo = join(process.cwd(), "local-data", "foto-hero", "piscina-exterior.webp");
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const SETTINGS = {
    "company.phone": "0722 000 000",
    "company.email": "contact@magazin.example",
    "company.address": {
      street: "Strada Exemplului 12, hala B",
      city: "Cluj-Napoca",
      county: "Cluj",
      postalCode: "400000",
      country: "RO",
    },
    "company.contactHours": "Luni–Vineri, 09:00–17:00",
  };
  const problems: string[] = [];
  let owner: Account;
  let ids: Awaited<ReturnType<typeof seedE2e16cCaptures>>;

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
    })(["cms", "storefront-chrome", "catalog"]);

  test.beforeAll(async ({ request, browser, baseURL }) => {
    const origin = baseURL as string;
    owner = await createAccount(request, origin, "owner");
    const context = await browser.newContext({ baseURL: origin });
    const page = await context.newPage();
    await login(page, owner, "/admin/media");
    const name = `piscina-${tag}.webp`;
    const data = existsSync(photo) ? readFileSync(photo) : solidPng(1600, 900, [30, 110, 170]);
    const response = await page.request.post(`${origin}/api/media`, {
      headers: { origin, "x-file-name": name },
      data,
    });
    expect(response.status(), await response.text()).toBe(201);
    await expect
      .poll(async () => (await readE2eMediaByName(name))?.status, { timeout: 120_000 })
      .toBe("ready");
    await context.close();
    const mediaId = (await readE2eMediaByName(name))?.id ?? "";
    const products = await seedE2eChosenProducts(tag, 3);
    const productIds: string[] = [];
    for (const product of products) productIds.push(await readE2eProductId(product.slug));
    ids = await seedE2e16cCaptures(tag, mediaId, productIds);
    await setE2eFeatureFlag("blog", true);
    await setE2eFeatureFlag("faq", true);
    await setE2eSettings(SETTINGS);
    await revalidate(origin);
  });

  test.afterAll(async ({ baseURL }) => {
    await setE2eFeatureFlag("blog", false);
    await setE2eFeatureFlag("faq", false);
    await clearE2eSettings(Object.keys(SETTINGS));
    await removeE2e16c(tag);
    await removeE2eProducts();
    await revalidate(baseURL as string);
  });

  async function settle(page: Page) {
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images]
          .filter((i) => i.getClientRects().length > 0 && !i.complete)
          .map((i) => new Promise((r) => (i.onload = i.onerror = r))),
      );
    });
  }

  async function shot(page: Page, name: string, options: { admin?: boolean; full?: boolean } = {}) {
    await settle(page);
    const width = page.viewportSize()?.width ?? 0;
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 0) problems.push(`${name}: derulare orizontală ${overflow} px`);
    if (options.admin && width === 390) {
      const small = await page.evaluate(() => {
        const scope = document.querySelector("dialog[open]") ? "dialog[open]" : "main";
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(
          `${scope} button, ${scope} input:not([type=hidden]):not([type=checkbox]):not([type=radio]), ${scope} select, ${scope} textarea`,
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
      });
      if (small.length > 0) problems.push(`${name}: ținte sub 44 px: ${small.join("; ")}`);
    }
    await page.screenshot({
      path: join(captureDir as string, `${name}.png`),
      fullPage: options.full ?? true,
    });
  }

  async function context(browser: Browser, origin: string, scheme: string, width: number) {
    const created = await browser.newContext({
      baseURL: origin,
      viewport: { width, height: width === 390 ? 844 : 900 },
      colorScheme: scheme as "light" | "dark",
      extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() },
    });
    await created.addInitScript(
      (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
      scheme,
    );
    return created;
  }

  test("admin: ecranele noi", async ({ browser, baseURL }) => {
    for (const scheme of SCHEMES) {
      for (const width of WIDTHS) {
        const created = await context(browser, baseURL as string, scheme, width);
        const page = await created.newPage();
        await login(page, owner, "/admin");
        const screens: [string, string, string][] = [
          ["colectii", "/admin/produse/colectii", `main`],
          [
            "colectie-editor",
            `/admin/produse/colectii/${ids.collectionId}`,
            "[data-product-chosen] li",
          ],
          ["bannere", "/admin/continut/bannere", "main"],
          ["banner-editor", `/admin/continut/bannere/${ids.bannerId}`, "[data-banner-status]"],
          ["banner-nou", "/admin/continut/bannere/nou", "#banner-name"],
          ["blog", "/admin/continut/blog", "[data-post-row]"],
          ["blog-articol", `/admin/continut/blog/${ids.postId}`, "[data-post-status]"],
          ["blog-categorii", "/admin/continut/blog/categorii", "[data-category-row]"],
          ["intrebari", "/admin/continut/intrebari-frecvente", "[data-faq-row]"],
          ["intrebare-editor", `/admin/continut/intrebari-frecvente/${ids.faqId}`, "#faq-question"],
          ["mesaje", "/admin/continut/mesaje", "[data-message-row]"],
          ["mesaj", `/admin/continut/mesaje/${ids.messageId}`, "[data-message-text]"],
          ["firma", "/admin/setari/firma", "[data-company-form]"],
        ];
        for (const [name, path, ready] of screens) {
          await page.goto(path);
          await expect(page.locator(ready).first()).toBeVisible();
          await shot(page, `${name}-${scheme}-${width}`, { admin: true });
        }
        await page.goto(`/admin/continut/mesaje/${ids.messageId}`);
        await page.getByRole("button", { name: "Șterge toate mesajele acestui email" }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await shot(page, `mesaj-dialog-${scheme}-${width}`, { admin: true, full: false });
        await created.close();
      }
    }
  });

  test("vitrina: bannere, colecție, blog, întrebări și contact", async ({ browser, baseURL }) => {
    for (const scheme of SCHEMES) {
      for (const width of WIDTHS) {
        const created = await context(browser, baseURL as string, scheme, width);
        const page = await created.newPage();
        const name = (screen: string) => `v-${screen}-${scheme}-${width}`;
        await page.goto("/");
        await expect(page.locator('[data-campaign-banner="home-top"]')).toBeVisible();
        await shot(page, name("acasa-bannere"));
        await page.goto(`/colectie/pregatirea-sezonului-${tag}`);
        await shot(page, name("colectie"));
        await page.goto("/blog");
        await shot(page, name("blog"));
        await page.goto(`/blog/${ids.postSlug}`);
        await shot(page, name("articol"));
        await page.goto("/intrebari-frecvente");
        await page.getByRole("button", { name: /Cât durează livrarea/ }).click();
        await shot(page, name("intrebari"));
        await page.goto("/contact");
        await expect(page.locator("[data-contact-form]")).toBeVisible();
        await shot(page, name("contact"));
        await page.getByRole("button", { name: "Trimite mesajul" }).click();
        await expect(page.getByText("Scrie numele.")).toBeVisible();
        await shot(page, name("contact-erori"));
        await created.close();
      }
    }
  });

  test("invarianții capturilor", () => {
    expect(problems).toEqual([]);
  });
}
