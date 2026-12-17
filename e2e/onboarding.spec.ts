import { expect, test, type Page } from "@playwright/test";
import {
  clearE2eSettings,
  readE2eAuditByEntity,
  readE2eSetting,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";
import { watchCsp } from "./support/csp";

/**
 * Checklistul «Primii pași» din Panou (Faza 18d), pe build de producție. Rulează în proiectul `chromium-orders` (un fișier
 * pe rând): ascunderea listei și memento-ul `APP_KEY` sunt setări comune întregii aplicații (Panoul oricui), deci specul le
 * șterge la început și la final. Stările pașilor depind de baza de test comună, așa că aserțiunile se leagă de structură
 * (pași, legături, permisiuni, ce se schimbă după o acțiune), nu de câți pași sunt făcuți.
 */
const KEYS = ["onboarding.hidden", "onboarding.appKeySavedAt"] as const;

test.describe.configure({ mode: "serial" });

let owner: Account;
let admin: Account;
let support: Account;

test.beforeAll(async ({ request, baseURL }) => {
  await clearE2eSettings(KEYS);
  owner = await createAccount(request, baseURL as string, "owner");
  admin = await createAccount(request, baseURL as string, "admin");
  support = await createAccount(request, baseURL as string, "support");
});

test.afterAll(async () => {
  await clearE2eSettings(KEYS);
});

const card = (page: Page) => page.locator("[data-onboarding]");
const stepOf = (page: Page, id: string) => page.locator(`[data-onboarding-step="${id}"]`);
const STATUS = /^(Făcut|De făcut|Nu se poate verifica acum)$/;

test("Owner: cardul cu pașii, starea scrisă și legături spre ecranele existente", async ({
  context,
  page,
}) => {
  const watch = await watchCsp(context);
  await login(page, owner, "/admin");
  await expect(card(page).getByRole("heading", { level: 2, name: "Primii pași" })).toBeVisible();
  await expect(card(page).locator("[data-onboarding-progress]")).toContainText("obligatori");

  // pașii cu ecran: legătura duce la adresa din meniu
  const links: Record<string, string> = {
    company: "/admin/setari/firma",
    logo: "/admin/setari/aspect",
    email: "/admin/setari/email",
    legal: "/admin/continut/pagini-legale",
    products: "/admin/produse",
    shipping: "/admin/setari/livrare",
    invoicing: "/admin/setari/facturare",
    security: "/admin/setari/securitate",
  };
  for (const [id, href] of Object.entries(links)) {
    await expect(stepOf(page, id).getByRole("link")).toHaveAttribute("href", href);
    // starea e scrisă, nu doar colorată
    await expect(
      stepOf(page, id).locator("span").filter({ hasText: STATUS }).first(),
    ).toBeVisible();
  }
  await expect(stepOf(page, "appKey")).toBeVisible();

  // legătura duce într-adevăr la ecranul datelor firmei
  await stepOf(page, "company").getByRole("link").click();
  await page.waitForURL((url) => url.pathname === "/admin/setari/firma");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(watch.violations).toEqual([]);
});

test("memento-ul APP_KEY: «Am salvat-o» îl face făcut, o singură dată, cu audit", async ({
  page,
}) => {
  const before = (await readE2eAuditByEntity("onboarding.appkey_saved", "onboarding.appKeySavedAt"))
    .length;
  await login(page, owner, "/admin");
  await expect(stepOf(page, "appKey")).toHaveAttribute("data-status", "todo");
  await page.getByRole("button", { name: "Am salvat-o" }).click();
  // abia după salvare pasul devine «Făcut» și butonul dispare
  await expect(stepOf(page, "appKey")).toHaveAttribute("data-status", "done");
  await expect(page.getByRole("button", { name: "Am salvat-o" })).toHaveCount(0);

  expect(typeof (await readE2eSetting("onboarding.appKeySavedAt"))).toBe("string");
  const rows = await readE2eAuditByEntity("onboarding.appkey_saved", "onboarding.appKeySavedAt");
  expect(rows).toHaveLength(before + 1);
  expect(rows.at(-1)).toMatchObject({ outcome: "success", after: { confirmed: true } });

  await page.reload();
  await expect(stepOf(page, "appKey")).toHaveAttribute("data-status", "done");
});

test("Admin (fără Owner): vede doar pașii ecranelor lui, fără memento și fără «Ascunde lista»", async ({
  page,
}) => {
  await login(page, admin, "/admin");
  await expect(card(page)).toBeVisible();
  for (const id of ["company", "logo", "legal", "products", "shipping", "invite"]) {
    await expect(stepOf(page, id)).toBeVisible();
  }
  // ecranele cerute de permisiuni pe care Admin nu le are nu apar deloc
  for (const id of ["email", "payments", "invoicing", "security", "appKey"]) {
    await expect(stepOf(page, id)).toHaveCount(0);
  }
  await expect(page.getByRole("button", { name: "Ascunde lista" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Am salvat-o" })).toHaveCount(0);
});

test("Suport clienți: niciun ecran de configurare, deci niciun card; Panoul rămâne întreg", async ({
  page,
}) => {
  await login(page, support, "/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Panou de control" })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("nicio valoare din setări în pagină (nici în datele trimise componentelor), și fără derulare laterală la 390 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await login(page, owner, "/admin");
  await expect(card(page)).toBeVisible();
  const html = await page.content();
  for (const key of ["company.iban", "company.phone", "company.email", "company.legalName"]) {
    const value = await readE2eSetting(key);
    if (typeof value === "string" && value.trim().length > 5) {
      expect(html, key).not.toContain(value);
    }
  }
  // fără cuvinte din zona secretelor în datele cardului
  const cardHtml = await card(page).innerHTML();
  expect(cardHtml).not.toMatch(/password|secret|credentials|iban/i);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("Owner: «Ascunde lista» cere confirmare, apoi cardul dispare pentru toți, cu audit", async ({
  browser,
  page,
}) => {
  const before = (await readE2eAuditByEntity("onboarding.hide", "onboarding.hidden")).length;
  await login(page, owner, "/admin");
  await page.getByRole("button", { name: "Ascunde lista" }).click();
  const dialog = page.getByRole("dialog", { name: "Ascunzi lista «Primii pași»?" });
  await expect(dialog).toBeVisible();
  // «Anulează» nu schimbă nimic
  await dialog.getByRole("button", { name: "Anulează" }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page)).toBeVisible();
  expect(await readE2eSetting("onboarding.hidden")).toBeUndefined();

  await page.getByRole("button", { name: "Ascunde lista" }).click();
  await page
    .getByRole("dialog", { name: "Ascunzi lista «Primii pași»?" })
    .getByRole("button", { name: "Ascunde lista" })
    .click();
  // abia după ascundere cardul dispare din Panou
  await expect(card(page)).toHaveCount(0);
  expect(await readE2eSetting("onboarding.hidden")).toBe(true);
  const rows = await readE2eAuditByEntity("onboarding.hide", "onboarding.hidden");
  expect(rows).toHaveLength(before + 1);
  expect(rows.at(-1)).toMatchObject({ outcome: "success", after: { hidden: true } });

  await page.reload();
  await expect(card(page)).toHaveCount(0);

  // pentru ceilalți administratori e ascunsă la fel
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await login(otherPage, admin, "/admin");
  await expect(
    otherPage.getByRole("heading", { level: 1, name: "Panou de control" }),
  ).toBeVisible();
  await expect(card(otherPage)).toHaveCount(0);
  await other.close();
});
