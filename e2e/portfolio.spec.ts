import { randomBytes } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { removeE2ePortfolio, setE2eFeatureFlag } from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";
import { solidPng } from "./support/png";

/**
 * Modulul «Lucrări» (mini-faza `lucrari`), din browser, pe build de producție: funcția oprită dă 404; ciorna nu se vede public
 * în niciun fel; publicată, lucrarea apare cu fotografiile încărcate din editor; adresa schimbată redirecționează; fotografia
 * folosită nu se poate șterge; oprirea funcției ascunde tot. Schimbă un flag comun aplicației, deci stă în proiectul izolat
 * (vezi test/support/e2e-projects.ts) și îl oprește la final.
 */
const ADMIN = "/admin/continut/lucrari";
const tag = randomBytes(3).toString("hex");
const typeName = `Tip ${tag}`;
const title = `Lucrare ${tag}`;
const slug = `lucrare-${tag}`;
const newSlug = `lucrare-noua-${tag}`;
const coverFile = `coperta-${tag}.png`;
const photoFile = `galerie-${tag}.png`;

let owner: Account;
let support: Account;

test.describe.configure({ mode: "serial", timeout: 240_000 });

test.beforeAll(async ({ request, baseURL }) => {
  owner = await createAccount(request, baseURL as string, "owner");
  support = await createAccount(request, baseURL as string, "support");
  await setE2eFeatureFlag("portfolio", false);
});

test.afterAll(async () => {
  await setE2eFeatureFlag("portfolio", false);
  await removeE2ePortfolio(tag);
});

const statusOf = async (page: Page, path: string) =>
  (await page.request.get(path, { maxRedirects: 0 })).status();
const bodyOf = async (page: Page, path: string) => (await page.request.get(path)).text();
const badge = (page: Page) => page.locator("[data-work-status]");
const saveStatus = (page: Page, message: string) => page.getByText(message, { exact: true });

/** Încarcă o imagine din selectorul deschis și o alege; dovada că s-a închis e dispariția dialogului. */
async function uploadAndPick(page: Page, name: string, color: [number, number, number]) {
  const dialog: Locator = page.getByRole("dialog");
  await dialog.getByText("Încarcă imagini noi").click();
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: "image/png", buffer: solidPng(640, 480, color) });
  await expect(dialog.getByText("1 din 1 încărcate")).toBeVisible({ timeout: 60_000 });
  await dialog.getByLabel("Caută după nume, text alternativ sau tag").fill(name);
  await dialog.getByRole("button", { name: "Caută" }).click();
  await expect(dialog.locator("[data-media-card]")).toHaveCount(1, { timeout: 90_000 });
  await dialog.locator("[data-media-card]").click();
  await dialog.getByRole("button", { name: "Alege 1 imagine" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Toate imaginile din conținutul paginii s-au încărcat cu adevărat (nu doar există eticheta). */
async function expectImagesLoaded(page: Page, count: number) {
  const images = page.locator("article img");
  await expect(images).toHaveCount(count);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  }
}

test("cu funcția oprită nu există nici pagina, nici ecranul", async ({ page }) => {
  expect(await statusOf(page, "/lucrari")).toBe(404);
  await login(page, owner, "/admin/continut/pagini");
  await expect(page.getByRole("link", { name: "Lucrări", exact: true })).toHaveCount(0);
  expect((await page.goto(ADMIN))?.status()).toBe(404);
});

/** Pe telefon secțiunile formularului sunt închise: se deschid la atingerea titlului. */
async function openSections(page: Page) {
  const closed = page.locator('[data-collapsible-section] h2 button[aria-expanded="false"]');
  await expect(closed.first()).toBeVisible();
  while ((await closed.count()) > 0) await closed.first().click();
}

test("ciorna: se completează de pe telefon și nu se vede public în niciun fel", async ({
  page,
  browser,
  baseURL,
}) => {
  await setE2eFeatureFlag("portfolio", true);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, owner, `${ADMIN}/tipuri`);
  await page.getByRole("button", { name: "Tip nou" }).first().click();
  const typeDialog = page.getByRole("dialog");
  await typeDialog.getByLabel("Nume", { exact: true }).fill(typeName);
  await typeDialog.getByRole("button", { name: "Adaugă tipul" }).click();
  await expect(page.locator(`[data-type-row="${typeName}"]`)).toBeVisible();

  await page.goto(`${ADMIN}/nou`);
  await page.locator("#work-new-title").fill(title);
  await expect(page.locator("#work-new-slug")).toHaveValue(slug);
  await page.locator("form button[type=submit]").click();
  await expect(page.locator("[data-work-status]")).toHaveText("Ciornă");
  await openSections(page);

  await page.locator("#work-type").selectOption({ label: typeName });
  await page.locator("#work-locality").fill("Localitatea de probă");
  await page.locator('[data-image-field="Fotografia principală"] button').first().click();
  await uploadAndPick(page, coverFile, [10, 120, 160]);
  await page.locator("[data-gallery-field] > button").click();
  await uploadAndPick(page, photoFile, [180, 90, 40]);
  await expect(page.locator("[data-gallery-item]")).toHaveCount(1);
  // «Caută» din selector nu trimite formularul lucrării din spate: nimic nu se salvează fără «Salvează»
  await expect(saveStatus(page, "Lucrarea a fost salvată.")).toHaveCount(0);
  await expect(page.locator("[data-unsaved-mark]")).toBeVisible();
  await page
    .locator('[data-rich-field="clientRequest"] [contenteditable="true"]')
    .fill("Clientul a cerut o piscină mică.");
  const steps = page.locator('[data-list="steps"]');
  await steps.getByRole("button", { name: "Adaugă o etapă" }).click();
  await steps.getByRole("button", { name: "Adaugă o etapă" }).click();
  await steps.locator("input").nth(0).fill("Turnarea");
  await steps.locator("input").nth(1).fill("Măsurarea");
  await steps
    .getByRole("button", { name: /^Mută sus/ })
    .nth(1)
    .click();
  await expect(steps.locator("input").nth(0)).toHaveValue("Măsurarea");
  const equipment = page.locator('[data-list="equipment"]');
  await equipment.getByRole("button", { name: "Adaugă un echipament" }).click();
  await equipment.locator("input").fill("Pompă de probă");
  const faq = page.locator('[data-list="faq"]');
  await faq.getByRole("button", { name: "Adaugă o întrebare" }).click();
  await faq.locator("input").fill("Cât durează?");
  await faq.locator("textarea").fill("Depinde de teren.");

  // pe telefon nimic nu iese din ecran
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(saveStatus(page, "Lucrarea a fost salvată.")).toBeVisible();
  await expect(badge(page)).toHaveText("Ciornă");

  // previzualizarea arată ciorna doar celui cu drept de conținut
  const previewHref = await page
    .getByRole("link", { name: "Previzualizează" })
    .getAttribute("href");
  await page.goto(previewHref as string);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.locator("[data-preview-draft]")).toBeVisible();

  const visitor = await (await browser.newContext({ baseURL: baseURL as string })).newPage();
  await login(visitor, support, "/admin");
  await visitor.goto(previewHref as string);
  await expect(visitor).toHaveURL(/\/admin\/acces-interzis$/);
  await visitor.context().clearCookies();
  expect(await statusOf(visitor, `/lucrari/${slug}`)).toBe(404);
  expect(await statusOf(visitor, "/lucrari")).toBe(200);
  expect(await bodyOf(visitor, "/lucrari")).not.toContain(title);
  expect(await bodyOf(visitor, "/sitemap.xml")).not.toContain(slug);
  expect(await bodyOf(visitor, `/contact?lucrare=${slug}`)).not.toContain(title);
  await visitor.context().close();
});

test("publicată: pagina, lista, sitemap-ul, formularul de contact și redirecționarea", async ({
  page,
}) => {
  await login(page, owner, ADMIN);
  await page.getByRole("link", { name: title }).click();
  await page.getByRole("button", { name: "Publică" }).click();
  await expect(badge(page)).toHaveText("Publicată");

  await page.goto("/lucrari");
  await page.getByRole("link", { name: typeName }).click();
  await expect(page).toHaveURL(new RegExp(`/lucrari\\?tip=tip-${tag}$`));
  await page.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(new RegExp(`/lucrari/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText("Clientul a cerut o piscină mică.")).toBeVisible();
  await expect(page.locator('[data-work-section="steps"] h3')).toHaveText([
    "Măsurarea",
    "Turnarea",
  ]);
  await expect(page.locator('[data-work-section="equipment"]')).toContainText("Pompă de probă");
  // necompletate: secțiunile lipsesc cu totul
  await expect(page.locator('[data-work-section="beforeAfter"]')).toHaveCount(0);
  await expect(page.locator('[data-work-section="maintenance"]')).toHaveCount(0);
  await expectImagesLoaded(page, 2);
  const structured = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(structured.join()).toContain('"CreativeWork"');
  expect(structured.join()).toContain('"FAQPage"');
  expect(await bodyOf(page, "/sitemap.xml")).toContain(`/lucrari/${slug}`);

  await page.getByRole("link", { name: "Vreau ceva asemănător" }).click();
  await expect(page).toHaveURL(new RegExp(`/contact\\?lucrare=${slug}$`));
  await expect(page.locator('textarea[name="message"]')).toHaveValue(new RegExp(title));

  await page.goto(ADMIN);
  await page.getByRole("link", { name: title }).click();
  await page.locator("#work-slug").fill(newSlug);
  await page.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(saveStatus(page, "Lucrarea a fost salvată.")).toBeVisible();
  const old = await page.request.get(`/lucrari/${slug}`, { maxRedirects: 0 });
  expect(old.status()).toBe(308);
  expect(old.headers()["location"]).toContain(`/lucrari/${newSlug}`);
  expect(await statusOf(page, `/lucrari/${newSlug}`)).toBe(200);
});

test("fotografia folosită nu se poate șterge; oprită, funcția ascunde tot; ștergerea lucrării", async ({
  page,
}) => {
  await login(page, owner, `/admin/media?q=${coverFile}`);
  await page.getByRole("button", { name: `Deschide ${coverFile}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Șterge…" }).click();
  await page.getByRole("button", { name: "Șterge definitiv" }).click();
  const refusal = page.getByRole("dialog", { name: "Fișierul este folosit" });
  await expect(refusal.getByRole("link", { name: `Lucrare: ${title}` })).toBeVisible();

  await setE2eFeatureFlag("portfolio", false);
  expect(await statusOf(page, "/lucrari")).toBe(404);
  expect(await statusOf(page, `/lucrari/${newSlug}`)).toBe(404);
  expect(await statusOf(page, `/lucrari/${slug}`)).toBe(404);
  expect(await bodyOf(page, "/sitemap.xml")).not.toContain("/lucrari");

  await setE2eFeatureFlag("portfolio", true);
  await page.goto(ADMIN);
  await page.getByRole("link", { name: title }).click();
  await page.getByRole("button", { name: "Șterge lucrarea", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Șterge lucrarea", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`${ADMIN}$`));
  await expect(page.locator(`[data-work-row="${title}"]`)).toHaveCount(0);
  expect(await statusOf(page, `/lucrari/${newSlug}`)).toBe(404);
});
