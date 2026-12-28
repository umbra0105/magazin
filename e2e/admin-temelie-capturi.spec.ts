import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser } from "@playwright/test";
import {
  removeE2eCarts,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eAccountOrder,
  seedE2eCartProduct,
  seedE2eProducts,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile mini-fazei `admin-temelie` pentru autorevizuire (docs/20 §7): Panou și Comenzi (implicit) sau, cu `CAPTURE_SET=toate`,
 * toate ecranele de administrare, la 1440 și 390 px, în ambele teme. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`, pe build de
 * producție și pe baza de test. Invariant: fără derulare orizontală a paginii.
 */
const captureDir = process.env["CAPTURE_DIR"];
const wholeAdmin = process.env["CAPTURE_SET"] === "toate";

const SCREENS: readonly (readonly [string, string])[] = [
  ["panou", "/admin"],
  ["comenzi", "/admin/comenzi"],
];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });

  const tag = randomBytes(3).toString("hex");
  let owner: Account;

  test.describe.configure({ mode: "serial", timeout: 900_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    const base = baseURL as string;
    const product = await seedE2eCartProduct(tag, "temelie", { price: 19_900 });
    await seedE2eProducts(tag, 6);
    const client = await createAccount(request, base, "");
    owner = await createAccount(request, base, "owner");
    for (const [key, deliveredDaysAgo] of [
      ["a", null],
      ["b", null],
      ["c", 3],
      ["d", 10],
    ] as const) {
      await seedE2eAccountOrder({
        tag,
        key,
        customerEmail: client.email,
        variantSku: product.sku,
        unitPriceMinor: 19_900,
        deliveredDaysAgo,
      });
    }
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
        const screens = [...SCREENS];
        if (wholeAdmin) {
          // toate legăturile din meniu (grupurile închise au lista ascunsă, dar legăturile există în pagină)
          const hrefs = await page
            .locator("#admin-sidebar a[href^='/admin']")
            .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
          for (const href of hrefs) {
            const name = href.replace(/^\/admin\/?/, "").replaceAll("/", "-") || "panou";
            if (!screens.some(([, known]) => known === href)) screens.push([name, href]);
          }
          screens.push(["contul-meu", "/admin/contul-meu"], ["produs-nou", "/admin/produse/nou"]);
        }
        const overflowing: string[] = [];
        for (const [name, href] of screens) {
          await page.goto(href);
          await expect(page.locator("main h1").first()).toBeVisible();
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          if (overflow > 0) overflowing.push(`${name}: ${overflow} px`);
          await page.screenshot({
            path: join(captureDir as string, `${name}-${width}-${scheme}.png`),
            fullPage: true,
          });
        }
        expect(overflowing, "ecrane cu derulare orizontală").toEqual([]);
        await context.close();
      });
    }
  }

  test("capturi: autentificarea, în ambele teme", async ({ browser, baseURL }) => {
    for (const width of [1440, 390]) {
      for (const scheme of ["light", "dark"] as const) {
        const { context, page } = await open(browser, baseURL as string, width, scheme);
        await page.goto("/autentificare");
        await expect(page.getByRole("button", { name: "Intră în cont" })).toBeVisible();
        await page.screenshot({
          path: join(captureDir as string, `autentificare-${width}-${scheme}.png`),
          fullPage: true,
        });
        await context.close();
      }
    }
  });
}
