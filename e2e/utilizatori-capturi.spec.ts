import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createAccount, login, type Account } from "./support/card-flow";
import { waitForEmail } from "./support/mailpit";

/**
 * Capturile mini-fazei utilizatori-roluri pentru autorevizuire (docs/20 §7), pe ecranele reale ale build-ului de producție,
 * la 390 și 1440 px, în ambele teme. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală;
 * la 390 px, butoanele și câmpurile au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const USERS = "/admin/setari/utilizatori";
  const ROLES = "/admin/setari/roluri";
  const problems: string[] = [];
  const invited = `e2e-${randomBytes(6).toString("hex")}@example.test`;
  let owner: Account;
  let link = "";

  test.describe.configure({ mode: "serial", timeout: 600_000 });

  test.beforeAll(async ({ request, baseURL }) => {
    owner = await createAccount(request, baseURL as string, "owner");
    await createAccount(request, baseURL as string, "manager");
    await createAccount(request, baseURL as string, "warehouse");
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

  async function everySize(
    browser: Browser,
    baseURL: string,
    run: (page: Page, suffix: string) => Promise<void>,
    options: { admin?: boolean } = {},
  ) {
    for (const width of WIDTHS) {
      for (const scheme of SCHEMES) {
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
        const page = await context.newPage();
        if (options.admin) await login(page, owner, USERS);
        await run(page, `${scheme}-${width}`);
        await context.close();
      }
    }
  }

  test("o invitație în așteptare, pentru capturi", async ({ page }) => {
    await login(page, owner, USERS);
    await page.getByRole("button", { name: "Invită", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Email").fill(invited);
    await dialog.getByLabel("Rol").selectOption({ label: "Suport clienți" });
    await dialog.getByRole("button", { name: "Trimite invitația" }).click();
    await expect(page.locator(`[data-invitation-row="${invited}"]`)).toBeVisible({
      timeout: 30_000,
    });
    const message = await waitForEmail(invited, { subject: /Invitație în administrare/ });
    link = /https?:\/\/[^\s\])"<>]+\/admin\/invitatie\/[A-Za-z0-9_-]+/.exec(message.text)![0];
  });

  test("utilizatori și dialogurile lor", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto(USERS);
        await shot(page, `utilizatori-${suffix}`, { touch: "main" });

        await page.getByRole("button", { name: "Invită", exact: true }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("button", { name: "Trimite invitația" }).click();
        await shot(page, `dialog-invita-${suffix}`, { full: false, touch: "dialog[open]" });
        await page.keyboard.press("Escape");

        await page.getByRole("button", { name: "Schimbă rolurile" }).first().click();
        await shot(page, `dialog-roluri-${suffix}`, { full: false, touch: "dialog[open]" });
        await page.keyboard.press("Escape");

        await page.getByRole("button", { name: "Retrage accesul" }).first().click();
        await shot(page, `dialog-retragere-${suffix}`, { full: false, touch: "dialog[open]" });
      },
      { admin: true },
    );
  });

  test("roluri: lista, rol nou și un rol de sistem", async ({ browser, baseURL }) => {
    await everySize(
      browser,
      baseURL as string,
      async (page, suffix) => {
        await page.goto(ROLES);
        await shot(page, `roluri-${suffix}`, { touch: "main" });
        await page.goto(`${ROLES}/nou`);
        await shot(page, `rol-nou-${suffix}`, { touch: "main" });
        await page.goto(ROLES);
        await page.getByRole("link", { name: "Depozit", exact: true }).click();
        await expect(page.locator("[data-role-permissions]")).toBeVisible();
        await shot(page, `rol-sistem-${suffix}`);
      },
      { admin: true },
    );
  });

  test("pagina invitației: formularul și linkul care nu mai merge", async ({
    browser,
    baseURL,
  }) => {
    await everySize(browser, baseURL as string, async (page, suffix) => {
      await page.goto(link);
      await page.getByRole("button", { name: "Creează contul" }).click();
      await shot(page, `invitatie-${suffix}`, { touch: "main" });
      await page.goto(`/admin/invitatie/${"x".repeat(43)}`);
      await shot(page, `invitatie-invalida-${suffix}`);
    });
    expect(problems).toEqual([]);
  });
}
