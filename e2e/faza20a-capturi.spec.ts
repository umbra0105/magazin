import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile Fazei 20a pentru autorevizuire (docs/20 §7), pe build de producție, la 390 și 1440 px, în ambele teme: Panoul cu indicatori
 * și graficul, rapoartele (Vânzări pe zile și pe produs, Stoc, Retururi, Cupoane și vouchere, TVA, Clienți, Colete întârziate) și
 * «Rapoarte programate». Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală a PAGINII (tabelele se
 * derulează în propriul container) și, la 390 px, butoanele și legăturile din conținut au cel puțin 44 px înălțime.
 */
const captureDir = process.env["CAPTURE_DIR"];

const PAGES: ReadonlyArray<[string, string]> = [
  ["panou", "/admin"],
  ["vanzari-zile", "/admin/rapoarte/vanzari?perioada=last30"],
  ["vanzari-produs", "/admin/rapoarte/vanzari?perioada=last30&grupare=product"],
  ["stoc", "/admin/rapoarte/stoc"],
  ["retururi", "/admin/rapoarte/retururi?perioada=last30"],
  ["reduceri", "/admin/rapoarte/reduceri?perioada=last30"],
  ["tva", "/admin/rapoarte/tva?perioada=lastMonth"],
  ["clienti", "/admin/rapoarte/clienti?perioada=last30"],
  ["colete", "/admin/rapoarte/colete-intarziate"],
  ["programate", "/admin/rapoarte/programate"],
  ["perioada-eroare", "/admin/rapoarte/vanzari?de=2020-01-01&pana=2024-01-01"],
];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  let owner: Account;

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    owner = await createAccount(request, baseURL as string, "owner");
  });

  async function shot(page: Page, name: string, width: number) {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${name}: derulare orizontală a paginii`).toBeLessThanOrEqual(0);
    if (width === 390) {
      const small = await page.locator("main a, main button").evaluateAll((elements) =>
        elements
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && box.height < 43.5;
          })
          .map((element) => (element.textContent ?? element.tagName).trim().slice(0, 40)),
      );
      expect(small, `${name}: ținte sub 44 px`).toEqual([]);
    }
    await page.screenshot({ path: join(captureDir as string, `${name}.png`), fullPage: true });
  }

  test("capturi: Panou și rapoarte, în ambele teme", async ({ browser, baseURL }) => {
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
        for (const [name, path] of PAGES) {
          await page.goto(path);
          await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
          await shot(page, `${name}-${scheme}-${width}`, width);
        }
        await context.close();
      }
    }
  });
}
