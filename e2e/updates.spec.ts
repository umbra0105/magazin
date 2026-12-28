import { expect, test, type Page } from "@playwright/test";
import {
  clearE2eSetting,
  readE2eAuditByEntity,
  readE2eSetting,
  setE2eSetting,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Actualizările (Faza 19), pe build de producție: «Actualizări» stă la «Setări», doar pentru Owner
 * (permisiunea de securitate); un Admin nu vede grupul și nu intră. Ecranul arată versiunea, jurnalul de modificări, istoricul
 * și integritatea fișierelor (doar avertisment) și încape pe un telefon. Singura scriere: rezultatul memorat al verificării
 * de integritate (`system.integrity`), pe care testul îl readuce la starea de dinainte.
 */
const INTEGRITY_KEY = "system.integrity";

test.describe.configure({ mode: "serial", timeout: 120_000 });

let owner: Account;
let admin: Account;
let previousIntegrity: unknown;

test.beforeAll(async ({ request, baseURL }) => {
  previousIntegrity = await readE2eSetting(INTEGRITY_KEY);
  owner = await createAccount(request, baseURL as string, "owner");
  admin = await createAccount(request, baseURL as string, "admin");
});

test.afterAll(async () => {
  if (previousIntegrity === undefined || previousIntegrity === null)
    await clearE2eSetting(INTEGRITY_KEY);
  else await setE2eSetting(INTEGRITY_KEY, previousIntegrity);
});

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("Owner vede «Actualizări» la «Setări»; un Admin nu îl vede și nu intră", async ({ page }) => {
  await login(page, owner, "/admin");
  const nav = page.getByRole("navigation", { name: "Navigare principală" });
  await page.waitForLoadState("networkidle");
  await nav.getByRole("button", { name: "Setări", exact: true }).click();
  await expect(nav.getByRole("link", { name: "Actualizări" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Extensii" })).toHaveCount(0);

  const second = await page.context().browser()!.newContext();
  const other = await second.newPage();
  await login(other, admin, "/admin");
  const otherNav = other.getByRole("navigation", { name: "Navigare principală" });
  await other.waitForLoadState("networkidle");
  await otherNav.getByRole("button", { name: "Setări", exact: true }).click();
  // grupul e deschis (are alte ecrane), dar fără «Actualizări»
  await expect(otherNav.locator('a[href="/admin/setari/cos"]')).toBeVisible();
  await expect(otherNav.getByRole("link", { name: "Actualizări" })).toHaveCount(0);
  await other.goto("/admin/sistem/actualizari");
  await expect(other.getByRole("heading", { level: 1, name: "Actualizări" })).toHaveCount(0);
  await second.close();
});

test("«Setări» → «Actualizări»: versiunea, jurnalul, istoricul gol și integritatea (doar avertisment)", async ({
  page,
}) => {
  await login(page, owner, "/admin/sistem/actualizari");
  await expect(page.getByRole("heading", { level: 1, name: "Actualizări" })).toBeVisible();
  await expect(page.locator("[data-installed-version]")).toHaveText(/^\d+\.\d+\.\d+/);
  const changelog = page.locator("#upd-changelog-title").locator("xpath=ancestor::section[1]");
  await expect(changelog).toContainText("Versiunea 0.1.0");
  await expect(changelog).toContainText("Prima versiune a pachetului");
  const history = page.locator("#upd-history-title").locator("xpath=ancestor::section[1]");
  await expect(history).toContainText(/Nicio actualizare încă|Reușită|Revenit|Eșuată|Refuzată/);

  // pe build-ul de test nu există manifest de integritate (îl generează imaginea de producție): avertisment, nu eroare
  const integrity = page.locator("[data-integrity-status]");
  await expect(integrity).toContainText(/Fără manifest|Niciun fișier modificat|Neverificat/);
  await page.getByRole("button", { name: "Verifică acum" }).click();
  await expect(integrity).toContainText(/Verificat la/);
  await expect(page.getByRole("button", { name: "Verifică acum" })).toBeEnabled();
  const audit = await readE2eAuditByEntity("system.integrity_checked", "system.integrity");
  expect(audit.length).toBeGreaterThan(0);
  // nu există niciun buton care sună la exterior
  await expect(
    page.getByRole("button", { name: /verifică actualizări|caută actualizări/i }),
  ).toHaveCount(0);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("ecranul «Actualizări» încape pe un telefon (390 px), fără derulare laterală", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, owner, "/admin/sistem/actualizari");
  await expect(page.getByRole("heading", { level: 1, name: "Actualizări" })).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
});
