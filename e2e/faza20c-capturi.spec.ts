import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { clearE2eSettings, setE2eSettings } from "../packages/core/test/e2e-support";
import { totpSecretFromUri } from "../packages/core/src/test-utils/totp";
import { totpCodeAt, totpStepAt } from "../packages/core/src/auth/totp";
import { addUnprocessableMediaJob } from "../packages/jobs/src/test-utils/failed-job";
import { assertTestRedis } from "../test/support/test-env";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Capturile Fazei 20c pentru autorevizuire (docs/20 §7), pe build de producție, la 390 și 1440 px, în ambele teme: «Contul
 * meu» și configurarea (QR, cheie, coduri de rezervă), pasul de cod, poarta obligatorie, comutatorul, lista de utilizatori,
 * jurnalul (listă și detaliu) și panoul de cozi. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>` (conturi de test).
 * Invarianți: fără derulare orizontală a paginii și, la 390 px, butoanele din conținut au cel puțin 44 px înălțime.
 */
const captureDir = process.env["CAPTURE_DIR"];
const SETTING = "auth.requireAdminTwoFactor";

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });

  test.describe.configure({ mode: "serial", timeout: 900_000 });

  test.afterAll(async () => {
    await clearE2eSettings([SETTING]);
  });

  async function shot(page: Page, name: string, width: number) {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect.soft(overflow, `${name}: derulare orizontală a paginii`).toBeLessThanOrEqual(0);
    if (width === 390) {
      const small = await page.locator("main button").evaluateAll((elements) =>
        elements
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return box.width > 30 && box.height > 0 && box.height < 43.5;
          })
          .map((element) => (element.textContent ?? element.tagName).trim().slice(0, 40)),
      );
      expect.soft(small, `${name}: ținte sub 44 px`).toEqual([]);
    }
    // dialogul se vede în fereastră, nu în pagina întreagă
    await page.screenshot({
      path: join(captureDir as string, `${name}.png`),
      fullPage: !name.startsWith("cozi-confirmare"),
    });
  }

  async function open(browser: Browser, baseURL: string, width: number, scheme: "light" | "dark") {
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
    return { context, page: await context.newPage() };
  }

  async function enroll(page: Page, account: Account, shoot: (name: string) => Promise<void>) {
    await shoot("contul-oprit");
    await page.getByLabel("Parola contului").fill(account.password);
    await page.getByRole("button", { name: "Configurează" }).click();
    await expect(page.locator("[data-two-factor-qr]")).toBeVisible();
    const key = (await page.locator("[data-two-factor-key]").innerText()).replace(/\s/g, "");
    const secret = totpSecretFromUri(`otpauth://totp/e2e?secret=${key}`);
    await shoot("configurare-qr");
    await page
      .getByLabel("Codul de 6 cifre din aplicație")
      .fill(totpCodeAt(secret, totpStepAt(Date.now())));
    await page.getByRole("button", { name: "Activează" }).click();
    await expect(page.locator("[data-backup-code]")).toHaveCount(10);
    await shoot("coduri-de-rezerva");
    await page.getByRole("button", { name: "Am păstrat codurile" }).click();
  }

  test("capturi: 2FA, jurnal și cozi, în ambele teme", async ({ browser, baseURL, request }) => {
    const url = process.env["TEST_REDIS_URL"];
    assertTestRedis(url);
    const jobId = `media-captura-${randomUUID().slice(0, 8)}`;
    const probe = await addUnprocessableMediaJob({
      redisUrl: url as string,
      jobId,
      marker: "captura",
    });
    try {
      for (const width of [390, 1440]) {
        for (const scheme of ["light", "dark"] as const) {
          const suffix = `${scheme}-${width}`;
          // conturi noi la fiecare trecere: activarea se vede de la început
          const owner = await createAccount(request, baseURL as string, "owner");
          const manager = await createAccount(request, baseURL as string, "manager");
          const { context, page } = await open(browser, baseURL as string, width, scheme);
          const shoot = (name: string) => shot(page, `${name}-${suffix}`, width);

          await login(page, owner, "/admin/contul-meu");
          await enroll(page, owner, shoot);
          await expect(page.locator("[data-two-factor-state]")).toHaveText("Activă");
          await shoot("contul-activ");

          await page.goto("/admin/setari/securitate");
          await shoot("comutator");
          await page.goto("/admin/setari/utilizatori");
          await shoot("utilizatori");

          await page.goto("/admin/jurnal");
          await shoot("jurnal");
          await page.locator("[data-audit-row] a").first().click();
          await page.waitForURL((u) => u.pathname.startsWith("/admin/jurnal/"));
          await shoot("jurnal-detaliu");

          await page.goto("/admin/sistem/cozi");
          await expect(page.locator(`[data-failed-job="${jobId}"]`)).toBeVisible();
          await shoot("cozi");
          await page.getByRole("button", { name: `Reîncearcă lucrarea ${jobId}` }).click();
          await expect(page.getByRole("dialog")).toBeVisible();
          await shoot("cozi-confirmare");
          await context.close();

          // pasul de cod la conectare
          const login2 = await open(browser, baseURL as string, width, scheme);
          await login2.page.goto("/autentificare?next=%2Fadmin");
          await login2.page.getByLabel("Email").fill(owner.email);
          await login2.page.getByLabel("Parolă", { exact: true }).fill(owner.password);
          await login2.page.getByRole("button", { name: "Intră în cont" }).click();
          await expect(login2.page.locator("[data-two-factor-step]")).toBeVisible();
          await shot(login2.page, `pas-de-cod-${suffix}`, width);
          await login2.context.close();

          // poarta obligatorie
          const gate = await open(browser, baseURL as string, width, scheme);
          await login(gate.page, manager, "/admin");
          await setE2eSettings({ [SETTING]: true });
          await gate.page.goto("/admin");
          await gate.page.waitForURL((u) => u.pathname === "/admin/doi-pasi");
          await shot(gate.page, `poarta-${suffix}`, width);
          await clearE2eSettings([SETTING]);
          await gate.context.close();
        }
      }
    } finally {
      await probe.dispose();
    }
  });
}
