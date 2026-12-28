import { expect, test, type Page } from "@playwright/test";
import {
  clearE2eSettings,
  readE2eAuditByEntity,
  readE2eSetting,
  setE2eSettings,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";
import { watchCsp } from "./support/csp";

/**
 * Ecranul «Setări» → «Securitate» și permisiunea lui (Faza 18a), pe build de producție. Rulează în proiectul
 * `chromium-orders` (un fișier pe rând): schimbă setări de autentificare comune întregii suite și le readuce la final
 * (`auth.trustedProxyHops` = 1, cum îl pune `global-setup`).
 */
const PATH = "/admin/setari/securitate";

test.describe.configure({ mode: "serial" });

let owner: Account;
let admin: Account;

test.beforeAll(async ({ request, baseURL }) => {
  owner = await createAccount(request, baseURL as string, "owner");
  admin = await createAccount(request, baseURL as string, "admin");
});

test.afterAll(async () => {
  await setE2eSettings({ "auth.trustedProxyHops": 1 });
  await clearE2eSettings(["auth.adminInviteRetentionDays", "auth.loginMaxAttempts"]);
  await clearE2eSettings(["imageImport.allowedHosts"]);
});

const field = (page: Page, key: string) => page.locator(`[data-setting="${key}"]`);
const save = (page: Page) => page.getByRole("button", { name: "Salvează", exact: true });
const saved = (page: Page) =>
  page.getByRole("status").filter({ hasText: "Setările de securitate au fost salvate." });
const warning = (page: Page) => page.locator("[data-proxy-warning]");
const settingsGroup = (page: Page) => page.locator('[data-nav-group="settings"]');

test("Owner: intrarea din meniu, salvarea cu jurnal și avertismentul despre proxy", async ({
  context,
  page,
}) => {
  const watch = await watchCsp(context);
  await login(page, owner, PATH);
  await expect(page.getByRole("heading", { level: 1, name: "Securitate" })).toBeVisible();
  await expect(settingsGroup(page).getByRole("link", { name: "Securitate" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // suita rulează cu un proxy de încredere: fără avertisment
  await expect(field(page, "auth.trustedProxyHops")).toHaveValue("1");
  await expect(warning(page)).toHaveCount(0);

  await field(page, "auth.trustedProxyHops").fill("0");
  await field(page, "auth.adminInviteRetentionDays").fill("45");
  await save(page).click();
  await expect(saved(page)).toBeVisible();
  await expect(warning(page)).toContainText("Aplicația nu vede adresa vizitatorilor");
  expect(await readE2eSetting("auth.adminInviteRetentionDays")).toBe(45);

  await field(page, "auth.trustedProxyHops").fill("1");
  await save(page).click();
  await expect(warning(page)).toHaveCount(0);

  const rows = await readE2eAuditByEntity("settings.update", "auth.trustedProxyHops");
  expect(rows.slice(-2).map((row) => [row.outcome, row.after])).toEqual([
    ["success", { value: 0 }],
    ["success", { value: 1 }],
  ]);
  expect(watch.violations).toEqual([]);
});

test("o limită de încercări nu poate fi 0: mesaj, focus pe câmp, nimic salvat", async ({
  page,
}) => {
  await login(page, owner, PATH);
  const before = await readE2eSetting("auth.loginMaxAttempts");
  await field(page, "auth.loginMaxAttempts").fill("0");
  await save(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Scrie un număr întreg între 1 și 100." }),
  ).toBeVisible();
  await expect(field(page, "auth.loginMaxAttempts")).toBeFocused();
  expect(await readE2eSetting("auth.loginMaxAttempts")).toEqual(before);
});

test("domeniile permise pentru poze se editează aici: cel greșit e numit, cele bune se normalizează", async ({
  page,
}) => {
  await clearE2eSettings(["imageImport.allowedHosts"]);
  await login(page, owner, PATH);
  const hosts = field(page, "imageImport.allowedHosts");
  await expect(hosts).toHaveValue("");

  await hosts.fill("cdn.exemplu.ro\nhttps://alt.exemplu.ro");
  await save(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Nu sunt nume de domeniu: https://alt.exemplu.ro." }),
  ).toBeVisible();
  await expect(hosts).toBeFocused();
  expect(await readE2eSetting("imageImport.allowedHosts")).toBeFalsy();

  await hosts.fill("CDN.exemplu.ro\nmagazin-vechi.exemplu.ro");
  await save(page).click();
  await expect(saved(page)).toBeVisible();
  expect(await readE2eSetting("imageImport.allowedHosts")).toEqual([
    "cdn.exemplu.ro",
    "magazin-vechi.exemplu.ro",
  ]);
});

test("Admin, fără permisiunea nouă: nu vede intrarea și nu deschide ecranul", async ({ page }) => {
  await login(page, admin, "/admin");
  await page.goto("/admin/setari/aspect");
  await expect(
    page.locator('[data-nav-group="content"]').getByRole("link", { name: "Aspect și temă" }),
  ).toBeVisible();
  // pe un ecran de setări grupul e deschis: se văd celelalte ecrane, nu și «Securitate»
  await page.goto("/admin/setari/cos");
  await expect(settingsGroup(page).locator('a[href="/admin/setari/cos"]')).toBeVisible();
  await expect(settingsGroup(page).getByRole("link", { name: "Securitate" })).toHaveCount(0);
  await page.goto(PATH);
  await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
});

test("Owner o poate da unui rol personalizat din ecranul Roluri", async ({ page }) => {
  await login(page, owner, "/admin/setari/roluri");
  await page.getByRole("link", { name: "Rol nou" }).click();
  await expect(
    page.locator('[data-permission="settings.security.write"] input[type="checkbox"]'),
  ).toBeEnabled();
});
