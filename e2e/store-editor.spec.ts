import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import {
  createE2eRole,
  removeE2eRole,
  resetE2eAppearance,
  resetE2eStoreContent,
  restoreE2eCms,
  setE2eSetting,
  snapshotE2eCms,
  type E2eCmsSnapshot,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { accessibilityReport } from "./support/a11y";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Editorul magazinului (mini-faza `editor-magazin`), pe build de producție, pe ambele teme și pe telefon: ciorna nu se vede
 * public, publicarea apare imediat, renunțarea și revenirea la o variantă veche, textul cu variabilă, elementele cerute de
 * lege, meniurile schimbate între timp din alt ecran și lipsa permisiunii. Vizitatorii nu primesc nimic din editor.
 *
 * Verificările publice NU reîncearcă: «imediat după publicare» dovedește invalidarea cache-ului.
 */
const tag = randomBytes(3).toString("hex");
const READ_ROLE = "e2e-magazin-citire";
const emptyCart = `Coșul așteaptă ${tag}`;
const discarded = `Text aruncat ${tag}`;
const menuLabel = `Legătură ${tag}`;
const otherLabel = `Din Meniuri ${tag}`;
const footerIntro = `Subsol ${tag}`;
const phoneText = `Scris pe telefon ${tag}`;

const APPLIED = "Salvat în pagina în lucru. Vizitatorii văd schimbarea după «Publică».";
const PUBLISHED = "Publicat. Vizitatorii văd acum magazinul cu aceste modificări.";

/** Nimic din editor în ce primește un vizitator, nici semnele invizibile. */
const EDITING_TRACES = [
  "data-editor",
  "__editor",
  "magazin-editare",
  "data-staff-edit",
  "\u2063",
  "\u2064",
];

test.describe.configure({ mode: "serial", timeout: 240_000 });
test.use({ actionTimeout: 60_000 });

let owner: Account;
let reader: Account;
let snapshot: E2eCmsSnapshot;

async function revalidate(appUrl: string): Promise<void> {
  const send = createRemoteRevalidator({
    appUrl,
    appKey: process.env["APP_KEY"] ?? "",
    logger: {
      warn: (detail, message) => {
        throw new Error(`${message}: ${JSON.stringify(detail)}`);
      },
    },
  });
  await send(["cms", "storefront-chrome", "catalog", "store-texts"]);
}

test.beforeAll(async ({ request, baseURL }) => {
  const base = baseURL as string;
  snapshot = await snapshotE2eCms();
  await resetE2eAppearance();
  await resetE2eStoreContent();
  await createE2eRole(READ_ROLE, ["admin.access", "content.read"]);
  owner = await createAccount(request, base, "owner");
  reader = await createAccount(request, base, READ_ROLE);
  await revalidate(base);
});

test.afterAll(async ({ baseURL }) => {
  await restoreE2eCms(snapshot);
  await resetE2eStoreContent();
  await resetE2eAppearance();
  await removeE2eRole(READ_ROLE);
  await revalidate(baseURL as string);
});

const frame = (page: Page) => page.frameLocator("[data-editor-frame]");
const panel = (page: Page) => page.locator("[data-editor-panel]");
const outcome = (page: Page) => panel(page).getByRole("status").first();
const badge = (page: Page) => page.locator("[data-editor-state]");
const publishButton = (page: Page) => page.getByRole("button", { name: "Publică", exact: true });
const tabButton = (page: Page, name: string) =>
  panel(page).getByRole("button", { name, exact: true });
const publicHtml = async (request: APIRequestContext, path: string) =>
  (await request.get(path)).text();

/** Ce vede un vizitator nou pe pagină: titlul cerut, fără nimic din editor în ce s-a primit. */
async function visitorSees(browser: Browser, base: string, path: string, heading: string) {
  const context = await browser.newContext({ baseURL: base });
  const visitor = await context.newPage();
  await visitor.goto(path);
  await expect(visitor.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  const html = await visitor.content();
  for (const trace of EDITING_TRACES) expect(html).not.toContain(trace);
  await context.close();
}

async function openEditor(page: Page, account: Account = owner) {
  await login(page, account, "/admin/editor/magazin");
  await expect(frame(page).locator("[data-surface='storefront']").first()).toBeVisible({
    timeout: 60_000,
  });
}

/** Deschide o pagină în cadru și așteaptă previzualizarea ei. */
async function showPage(page: Page, label: string, ready: string) {
  await page.getByLabel("Pagina arătată").selectOption({ label });
  await expect(frame(page).getByText(ready).first()).toBeVisible({ timeout: 60_000 });
}

async function publish(page: Page) {
  await publishButton(page).click();
  await expect(outcome(page)).toHaveText(PUBLISHED);
  await expect(badge(page)).toHaveText("Totul e publicat");
}

async function chooseFromList(page: Page, query: string, original: string) {
  await tabButton(page, "Toate textele").click();
  await panel(page).getByLabel("Caută un text").fill(query);
  await panel(page)
    .getByRole("button", { name: `Schimbă: ${original}`, exact: true })
    .first()
    .click();
  await expect(panel(page).locator("[data-text-form]")).toBeVisible();
}

async function applyText(page: Page, value: string) {
  const form = panel(page).locator("[data-text-form]");
  await form.getByLabel("Textul").fill(value);
  await form.getByRole("button", { name: "Aplică" }).click();
  await expect(outcome(page)).toHaveText(APPLIED);
}

test("apăsarea pe un text din pagină îl schimbă; nimic public până la publicare", async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  await openEditor(page);
  await showPage(page, "Coșul", "Coșul tău este gol");
  await frame(page).getByRole("heading", { name: "Coșul tău este gol" }).click();
  await expect(panel(page).locator("[data-text-form]")).toBeVisible();
  await applyText(page, emptyCart);
  // cadrul arată ciorna, publicul nu
  await expect(frame(page).getByRole("heading", { name: emptyCart })).toBeVisible();
  expect(await publicHtml(request, "/cos")).not.toContain(emptyCart);
  await expect(badge(page)).toHaveText("Are modificări nepublicate");

  await publish(page);
  await visitorSees(browser, baseURL as string, "/cos", emptyCart);
});

test("un text cu variabilă o păstrează; elementele cerute de lege nu se editează", async ({
  page,
}) => {
  await openEditor(page);
  await chooseFromList(page, "Tot din", "Tot din {categorie}");
  const form = panel(page).locator("[data-text-form]");
  await form.getByLabel("Textul").fill("Tot ce e aici");
  await form.getByRole("button", { name: "Aplică" }).click();
  await expect(form.getByRole("alert")).toContainText("{categorie}");
  await expect(badge(page)).toHaveText("Totul e publicat");

  // ce e scris și neaplicat cere întâi confirmare
  await tabButton(page, "Toate textele").click();
  await panel(page).getByLabel("Caută un text").fill("Retrageți-vă");
  await panel(page)
    .getByRole("button", { name: "Schimbă: Retrageți-vă din contract aici", exact: true })
    .click();
  await page.getByRole("button", { name: "Renunț la ele" }).click();
  await expect(form.getByText("OUG 34/2014")).toBeVisible();
  await expect(form.getByLabel("Textul")).toHaveCount(0);
  await expect(form.getByRole("button", { name: "Aplică" })).toHaveCount(0);
});

test("renunțarea și variantele vechi", async ({ page, request, browser, baseURL }) => {
  await openEditor(page);
  await chooseFromList(page, emptyCart, emptyCart);
  await applyText(page, discarded);
  await page.getByRole("button", { name: "Renunț la modificări" }).click();
  await page.getByRole("button", { name: "Da, renunț" }).click();
  await expect(badge(page)).toHaveText("Totul e publicat");
  expect(await publicHtml(request, "/cos")).not.toContain(discarded);

  await page.getByRole("button", { name: "Variante vechi" }).click();
  const oldest = page.locator("[data-revision]").last();
  await oldest.getByRole("button", { name: /Încarcă varianta/ }).click();
  await page.locator("[data-confirm]").click();
  await expect(badge(page)).toHaveText("Are modificări nepublicate");
  await visitorSees(browser, baseURL as string, "/cos", emptyCart);
  await publish(page);
  await visitorSees(browser, baseURL as string, "/cos", "Coșul tău este gol");
  expect(await publicHtml(request, "/cos")).not.toContain(emptyCart);
});

test("meniul: o intrare nouă, iar o schimbare din «Meniuri» nu se suprascrie pe tăcute", async ({
  page,
  request,
  context,
}) => {
  await openEditor(page);
  await tabButton(page, "Meniuri").click();
  const menu = panel(page).locator('[data-menu="footer-info"]');
  await menu.getByRole("button", { name: "Adaugă element" }).click();
  const added = menu.locator("[data-menu-item]").last();
  await added.getByLabel("Etichetă", { exact: true }).fill(menuLabel);
  await added.getByLabel("Adresa", { exact: true }).fill("/contact");
  await menu.getByRole("button", { name: /Aplică meniul/ }).click();
  await expect(outcome(page)).toHaveText(APPLIED);
  await expect(
    frame(page).getByRole("contentinfo").getByRole("link", { name: menuLabel }),
  ).toBeVisible();
  expect(await publicHtml(request, "/")).not.toContain(menuLabel);

  // între timp, din ecranul «Meniuri», în altă filă
  const other = await context.newPage();
  await other.goto("/admin/continut/meniuri");
  const theirs = other.locator('[data-menu="footer-info"]');
  await theirs.getByRole("button", { name: "Adaugă element" }).click();
  const theirItem = theirs.locator("[data-menu-item]").last();
  await theirItem.getByLabel("Etichetă", { exact: true }).fill(otherLabel);
  await theirItem.getByLabel("Adresa", { exact: true }).fill("/magazin");
  await other.getByRole("button", { name: "Salvează meniurile" }).click();
  await expect(other.getByText("Meniurile au fost salvate.")).toBeVisible();
  await other.close();

  await publishButton(page).click();
  await expect(page.locator("[data-conflicts]")).toContainText("Meniu: Subsol: Informații");
  const untouched = await publicHtml(request, "/");
  expect(untouched).toContain(otherLabel);
  expect(untouched).not.toContain(menuLabel);
  await page.getByRole("button", { name: "Publică varianta mea" }).click();
  await expect(outcome(page)).toHaveText(PUBLISHED);
  const mine = await publicHtml(request, "/");
  expect(mine).toContain(menuLabel);
  expect(mine).not.toContain(otherLabel);
});

test("tema «Piatră și apă»: textele rămân, subsolul se schimbă de aici", async ({
  page,
  request,
  baseURL,
}) => {
  await setE2eSetting("appearance.theme", "stone-water");
  await revalidate(baseURL as string);
  await openEditor(page);
  await expect(frame(page).locator('[data-theme="stone-water"]').first()).toBeAttached();
  await tabButton(page, "Antet și subsol").click();
  const field = panel(page).locator('[data-chrome-field="footerIntro"]');
  await field.getByRole("textbox").fill(footerIntro);
  await field.getByRole("button", { name: /Aplică/ }).click();
  await expect(outcome(page)).toHaveText(APPLIED);
  await expect(frame(page).getByRole("contentinfo").getByText(footerIntro)).toBeVisible();
  expect(await publicHtml(request, "/")).not.toContain(footerIntro);
  await publish(page);
  const published = await publicHtml(request, "/");
  expect(published).toContain(footerIntro);
  // meniul publicat în tema de bază se vede și aici; elementele legale rămân
  expect(published).toContain(menuLabel);
  expect(published).toContain("/retragere");
  for (const trace of EDITING_TRACES) expect(published).not.toContain(trace);
  await page.goto("/");
  expect((await accessibilityReport(page)).problems).toEqual([]);
});

test("textele emailurilor se schimbă din același loc; cele cerute de lege nu sunt în listă", async ({
  page,
}) => {
  const block = `Comanda ta ${tag}`;
  await openEditor(page);
  await tabButton(page, "Toate textele").click();
  await panel(page).getByLabel("Zona").selectOption({ label: "Emailuri: comenzi și plăți" });
  await panel(page).getByLabel("Caută un text").fill("Formularul-model de retragere");
  await expect(panel(page).getByRole("status").last()).toHaveText("Niciun text nu se potrivește.");
  await chooseFromList(page, "Comanda ta", "Comanda ta");
  await applyText(page, block);
  await publish(page);

  await page.goto("/admin/comenzi/sabloane-email/order.confirmation");
  const preview = page.frameLocator("[data-email-preview]");
  await expect(preview.getByText(block, { exact: true })).toBeVisible();
});

test("pe telefon se editează la fel", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL: baseURL as string,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await openEditor(page);
  await showPage(page, "Coșul", "Coșul tău este gol");
  await frame(page).getByRole("heading", { name: "Coșul tău este gol" }).tap();
  await applyText(page, phoneText);
  await page.getByRole("button", { name: "Închide" }).click();
  await expect(frame(page).getByRole("heading", { name: phoneText })).toBeVisible();
  // cu foaia închisă, mesajul stă deasupra butoanelor de jos
  await publishButton(page).click();
  await expect(page.getByRole("status").filter({ hasText: PUBLISHED })).toBeVisible();
  await expect(badge(page)).toHaveText("Totul e publicat");
  await visitorSees(browser, baseURL as string, "/cos", phoneText);
  await context.close();
});

test("fără drept de scriere: textele se văd, nimic nu se schimbă", async ({ page }) => {
  await openEditor(page, reader);
  await expect(panel(page).getByText("nu ai dreptul să le schimbi")).toBeVisible();
  await expect(publishButton(page)).toBeDisabled();
  await chooseFromList(page, phoneText, phoneText);
  await expect(panel(page).getByRole("button", { name: "Aplică" })).toHaveCount(0);
});
