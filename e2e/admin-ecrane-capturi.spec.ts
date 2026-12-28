import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "@playwright/test";
import { removeAdminScreens, seedAdminScreens, type SeededAdmin } from "./support/admin-screens";
import { login } from "./support/card-flow";

/**
 * Capturile mini-fazei `admin-ecrane` pentru autorevizuire (docs/20 §7): toate ecranele de administrare, cu date, la 1440 și
 * 390 px, în ambele teme. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`, pe build de producție și pe baza de test. Nu
 * verifică nimic (verificările sunt în `admin-ecrane.spec.ts`); ce depășește lățimea se scrie în `depasiri.txt`.
 * `CAPTURE_SCHEMES=light` și `CAPTURE_ONLY=<text>` restrâng rularea; `CAPTURE_KEEP=1` lasă datele pentru iterații.
 */
const captureDir = process.env["CAPTURE_DIR"];
const schemes = (process.env["CAPTURE_SCHEMES"] ?? "light,dark").split(",") as ("light" | "dark")[];
const only = process.env["CAPTURE_ONLY"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });

  let seeded: SeededAdmin;

  test.describe.configure({ mode: "serial", timeout: 1_800_000 });

  test.beforeAll(async ({ request, browser, baseURL }) => {
    test.setTimeout(600_000);
    seeded = await seedAdminScreens({ request, browser, baseURL: baseURL as string });
    writeFileSync(join(captureDir, "ecrane.json"), JSON.stringify(seeded, null, 2));
  });

  test.afterAll(async () => {
    if (process.env["CAPTURE_KEEP"] !== "1") await removeAdminScreens();
  });

  for (const width of [1440, 390]) {
    for (const scheme of schemes) {
      test(`capturi ${width} px, ${scheme}`, async ({ browser, baseURL }) => {
        const context = await browser.newContext({
          baseURL: baseURL as string,
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          ...(width === 390 ? { deviceScaleFactor: 1, hasTouch: true, isMobile: true } : {}),
        });
        await context.addInitScript(
          (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
          scheme,
        );
        const page = await context.newPage();
        await login(page, seeded.owner, "/admin");
        const problems: string[] = [];
        for (const screen of seeded.screens) {
          if (only && !screen.name.includes(only)) continue;
          await page.goto(screen.path);
          await page
            .locator("h1")
            .first()
            .waitFor({ timeout: 8_000 })
            .catch(() => problems.push(`${screen.name}: fără titlu`));
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          if (overflow > 0) problems.push(`${screen.name}: ${overflow} px`);
          await page.screenshot({
            path: join(captureDir, `${screen.name}-${width}-${scheme}.png`),
            fullPage: true,
          });
        }
        writeFileSync(join(captureDir, `depasiri-${width}-${scheme}.txt`), problems.join("\n"));
        await context.close();
      });
    }
  }
}
