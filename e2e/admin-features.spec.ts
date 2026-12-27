import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  disableE2eLoyalty,
  enableE2eLoyalty,
  readE2eLoyaltyBalance,
  readE2eUserId,
  removeE2eLoyaltyAccounts,
  setE2eFeatureFlag,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Ecranul «Setări» → «Funcții» (mini-faza `functii-optionale`), din browser: pornită, funcția răspunde și apare în meniuri; oprită,
 * pagina dă 404 și dispare din meniu și din sitemap; fără dreptul de a schimba setările nu se ajunge la ecran; punctele nu se pot
 * opri cât un client are sold, nici de pe un ecran încărcat înainte de a-l primi. Schimbă flag-uri comune întregii aplicații, deci
 * stă în proiectul izolat (vezi test/support/e2e-projects.ts) și le oprește la final.
 */
const FEATURES = "/admin/setari/functii";
const FLAGS = ["blog", "faq", "wishlist"] as const;

let owner: Account;
let support: Account;
let member: Account;

test.beforeAll(async ({ request, baseURL }) => {
  const url = baseURL as string;
  owner = await createAccount(request, url, "owner");
  support = await createAccount(request, url, "support");
  member = await createAccount(request, url, "");
  for (const key of FLAGS) await setE2eFeatureFlag(key, false);
});

test.afterAll(async () => {
  for (const key of FLAGS) await setE2eFeatureFlag(key, false);
  await removeE2eLoyaltyAccounts();
  await disableE2eLoyalty();
});

const sidebar = (page: Page) => page.getByRole("navigation", { name: "Navigare principală" });
const card = (page: Page, key: string) => page.locator(`[data-feature="${key}"]`);
const toggle = (page: Page, key: string) => card(page, key).getByRole("switch");
const status = (page: Page) => page.locator("[data-feature-status]");

async function turnOn(page: Page, key: string, name: string) {
  await expect(toggle(page, key)).not.toBeChecked();
  await toggle(page, key).click();
  await expect(status(page)).toHaveText(`Funcția «${name}» este pornită.`);
  await expect(toggle(page, key)).toBeChecked();
}

async function turnOff(page: Page, key: string, name: string) {
  await toggle(page, key).click();
  const dialog = page.getByRole("dialog", { name: `Oprești «${name}»?` });
  await dialog.getByRole("button", { name: "Oprește funcția" }).click();
  await expect(status(page)).toHaveText(`Funcția «${name}» este oprită.`);
  await expect(toggle(page, key)).not.toBeChecked();
}

const sitemap = async (page: Page) => (await page.request.get("/sitemap.xml")).text();
const statusOf = async (page: Page, path: string) => (await page.request.get(path)).status();

test("pornită: pagina răspunde și apare în meniu și sitemap; oprită: 404 și dispare", async ({
  page,
}) => {
  await login(page, owner, FEATURES);
  await expect(page.getByRole("heading", { level: 1, name: "Funcții" })).toBeVisible();
  await expect(sidebar(page).getByRole("link", { name: "Funcții", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator("[data-feature]")).toHaveCount(13);
  expect(await statusOf(page, "/blog")).toBe(404);
  expect(await statusOf(page, "/intrebari-frecvente")).toBe(404);

  await turnOn(page, "blog", "Blog");
  await turnOn(page, "faq", "Întrebări frecvente");
  await turnOn(page, "wishlist", "Listă de dorințe");
  expect(await statusOf(page, "/blog")).toBe(200);
  expect(await statusOf(page, "/intrebari-frecvente")).toBe(200);
  expect(await sitemap(page)).toContain("/blog");
  expect(await sitemap(page)).toContain("/intrebari-frecvente");
  await page.goto("/");
  await expect(page.locator('header a[href="/cont/favorite"]')).toBeVisible();
  await page.goto("/admin/continut/blog");
  await expect(sidebar(page).getByRole("link", { name: "Blog", exact: true })).toBeVisible();

  await page.goto(FEATURES);
  await turnOff(page, "blog", "Blog");
  await turnOff(page, "faq", "Întrebări frecvente");
  await turnOff(page, "wishlist", "Listă de dorințe");
  expect(await statusOf(page, "/blog")).toBe(404);
  expect(await statusOf(page, "/intrebari-frecvente")).toBe(404);
  expect(await sitemap(page)).not.toContain("/blog");
  expect(await sitemap(page)).not.toContain("/intrebari-frecvente");
  await page.goto("/");
  await expect(page.locator('header a[href="/cont/favorite"]')).toHaveCount(0);
  await page.goto("/admin/continut/pagini");
  await expect(sidebar(page).getByRole("link", { name: "Pagini", exact: true })).toBeVisible();
  await expect(sidebar(page).getByRole("link", { name: "Blog", exact: true })).toHaveCount(0);
  expect((await page.goto("/admin/continut/blog"))?.status()).toBe(404);
});

test("un angajat fără dreptul de a schimba setările nu ajunge la «Funcții»", async ({ page }) => {
  await login(page, support, "/admin");
  await expect(sidebar(page).getByRole("link", { name: "Funcții", exact: true })).toHaveCount(0);
  await page.goto(FEATURES);
  await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
  await expect(page.locator("[data-feature]")).toHaveCount(0);
});

test("punctele nu se pot opri cât un client are sold: refuzul e al serverului", async ({
  page,
  browser,
}) => {
  await removeE2eLoyaltyAccounts();
  await enableE2eLoyalty();
  await login(page, owner, FEATURES);
  // ecranul e încărcat ÎNAINTE ca punctele să existe, deci oferă încă oprirea
  await toggle(page, "loyalty").click();
  const confirm = page.getByRole("dialog", { name: "Oprești «Puncte de loialitate»?" });
  await expect(confirm.getByRole("button", { name: "Oprește funcția" })).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await login(other, owner, "/admin/clienti/puncte");
  const memberPage = `/admin/clienti/puncte/${await readE2eUserId(member.email)}`;
  await other.goto(memberPage);
  const adjust = other.locator("[data-adjust-form]");
  await adjust.getByLabel(/^Puncte/).fill("500");
  await adjust.getByLabel("Motivul").fill(`sold de test ${randomBytes(3).toString("hex")}`);
  await adjust.getByRole("button", { name: "Aplică ajustarea" }).click();
  await expect(adjust.locator("[data-adjust-status]")).toContainText("Sold nou: 500.");

  await confirm.getByRole("button", { name: "Oprește funcția" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "nu se poate opri" })).toBeVisible();
  await expect(toggle(page, "loyalty")).toBeChecked();
  expect(await readE2eLoyaltyBalance(member.email)).toBe(500);

  // după reîncărcare ecranul spune de ce, cu număr, și nu mai oferă oprirea
  await page.reload();
  await toggle(page, "loyalty").click();
  const blocked = page.getByRole("dialog", {
    name: "«Puncte de loialitate» nu se poate opri acum",
  });
  await expect(blocked).toContainText("un client cu 500 de puncte neexpirate");
  await expect(blocked.getByRole("button", { name: "Oprește funcția" })).toHaveCount(0);
  await blocked.getByRole("button", { name: "Închide" }).last().click();
  await expect(toggle(page, "loyalty")).toBeChecked();

  await other.goto("/admin/setari/puncte");
  await expect(other.locator("[data-loyalty-restart-warning]")).toContainText("expiră imediat");
  await other.context().close();
});
