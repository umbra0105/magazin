import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  createE2eRole,
  removeE2eProducts,
  removeE2eRole,
  resetE2eAppearance,
  restoreE2eCms,
  seedE2eCartProduct,
  seedE2ePage,
  setE2eFeatureFlag,
  setE2eSetting,
  snapshotE2eCms,
  type E2eCmsSnapshot,
} from "../packages/core/test/e2e-support";
import { createDefaultBlockData } from "../packages/core/src/cms/blocks/content";
import { BLOCK_TYPES } from "../packages/core/src/cms/blocks/definitions";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { accessibilityReport } from "./support/a11y";
import { createAccount, login, type Account } from "./support/card-flow";
import { solidPng } from "./support/png";

/**
 * «Editor pe site» (mini-faza `editor-pagini`), cap-coadă, pe build de producție: ciorna nu se vede public, publicarea apare
 * imediat, renunțarea, revenirea la o variantă veche (și cu o fotografie ștearsă între timp), două editări simultane, fără
 * drept de scriere, ce nu se schimbă în pagină, butonul din magazin, telefonul și tema «Piatră și apă», cu verificarea
 * automată de accesibilitate a paginilor ei principale. Vizitatorii nu primesc nimic din editor.
 *
 * Verificările publice NU reîncearcă: «imediat după acțiune» dovedește invalidarea cache-ului. Schimbă pagina de start și
 * tema, comune întregii aplicații: le readuce la final (proiectul izolat, vezi test/support/e2e-projects.ts).
 */
const tag = randomBytes(3).toString("hex");
const READ_ROLE = "e2e-editor-citire";
const firstTitle = `Titlu editat ${tag}`;
const secondTitle = `Titlu aruncat ${tag}`;
const phoneTitle = `Titlu de pe telefon ${tag}`;
const stoneTitle = `Titlu în piatră ${tag}`;
const photoTitle = `Cu fotografie ${tag}`;
const oldPhoto = `veche-${tag}.png`;
const newPhoto = `noua-${tag}.png`;
const contentSlug = `e2e-editor-${tag}`;
const textSlug = `e2e-editor-text-${tag}`;

const APPLIED = "Salvat în pagina în lucru. Vizitatorii văd schimbarea după «Publică».";
const PUBLISHED = "Publicat. Vizitatorii văd acum varianta aceasta.";

/** Nimic din editor în ce primește un vizitator. */
const EDITING_TRACES = [
  "data-cms-",
  "cms-editor",
  "cms-frame",
  "magazin-editare",
  "data-staff-edit",
  "dupa-adresa",
];

test.describe.configure({ mode: "serial", timeout: 240_000 });
// o acțiune care nu găsește elementul pică repede, nu după tot timpul testului
test.use({ actionTimeout: 60_000 });

let owner: Account;
let reader: Account;
let snapshot: E2eCmsSnapshot;
let homeEditor = "";
let productSlug = "";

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
  await send(["cms", "storefront-chrome", "catalog"]);
}

test.beforeAll(async ({ request, baseURL }) => {
  const base = baseURL as string;
  snapshot = await snapshotE2eCms();
  await resetE2eAppearance();
  await createE2eRole(READ_ROLE, ["admin.access", "content.read"]);
  owner = await createAccount(request, base, "owner");
  reader = await createAccount(request, base, READ_ROLE);
  productSlug = (await seedE2eCartProduct(tag, "editor", { price: 12_300 })).slug;
  await revalidate(base);
});

test.afterAll(async ({ baseURL }) => {
  await restoreE2eCms(snapshot);
  await resetE2eAppearance();
  await setE2eFeatureFlag("portfolio", false);
  await removeE2eProducts();
  await removeE2eRole(READ_ROLE);
  await revalidate(baseURL as string);
});

const frame = (page: Page) => page.frameLocator("[data-editor-frame]");
const panel = (page: Page) => page.locator("[data-editor-panel]");
const outcome = (page: Page) => panel(page).getByRole("status");
const badge = (page: Page) => page.locator("[data-editor-state]");
const publishButton = (page: Page) => page.getByRole("button", { name: "Publică", exact: true });
const publicHtml = async (request: APIRequestContext, path = "/") =>
  (await request.get(path)).text();

async function openHome(page: Page, account: Account = owner) {
  await login(page, account, "/admin/editor");
  await page.getByRole("link", { name: "Editează pe pagină: Pagina de start" }).click();
  await expect(frame(page).locator("[data-cms-block]").first()).toBeVisible({ timeout: 60_000 });
  homeEditor = new URL(page.url()).pathname;
}

/** Apasă titlul mare în pagină, scrie altul și aplică; dovada e titlul nou din pagină. */
async function changeHeading(page: Page, value: string) {
  await frame(page).locator('[data-cms-type="hero"] [data-cms-field="title"]').click();
  // câmpul elementului apăsat primește focusul
  await expect(panel(page).getByLabel("Titlu", { exact: true })).toBeFocused();
  await panel(page).getByLabel("Titlu", { exact: true }).fill(value);
  await panel(page).getByRole("button", { name: "Aplică" }).click();
  await expect(outcome(page)).toHaveText(APPLIED);
  await expect(frame(page).getByRole("heading", { level: 1 })).toHaveText(value);
}

async function publish(page: Page) {
  await publishButton(page).click();
  await expect(outcome(page)).toHaveText(PUBLISHED);
  await expect(badge(page)).toHaveText("Totul e publicat");
}

async function addSection(page: Page, name: string) {
  const sections = panel(page).locator("li[data-section]");
  const before = await sections.count();
  await panel(page).getByLabel("Ce fel de secțiune").selectOption({ label: name });
  await panel(page).getByRole("button", { name: "Adaugă secțiune" }).click();
  await expect(panel(page).locator("[data-section-panel]")).toBeVisible();
  return before + 1;
}

/** Încarcă o imagine din selectorul deschis și o alege; dovada că s-a închis e dispariția dialogului. */
async function uploadAndPick(page: Page, name: string, color: [number, number, number]) {
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Încarcă imagini noi").click();
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: "image/png", buffer: solidPng(640, 480, color) });
  await expect(dialog.getByText("1 din 1 încărcate")).toBeVisible({ timeout: 60_000 });
  await dialog.getByLabel("Caută după nume, text alternativ sau tag").fill(name);
  await dialog.getByRole("button", { name: "Caută", exact: true }).click();
  await expect(dialog.locator("[data-media-card]")).toHaveCount(1, { timeout: 90_000 });
  await dialog.locator("[data-media-card]").click();
  await dialog.getByRole("button", { name: "Alege 1 imagine" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("ciorna nu se vede public; publicarea apare imediat; vizitatorul nu primește nimic din editor", async ({
  page,
  request,
  browser,
}) => {
  await openHome(page);
  await changeHeading(page, firstTitle);
  await expect(badge(page)).toHaveText("Are modificări nepublicate");
  expect(await publicHtml(request)).not.toContain(firstTitle);

  await publish(page);
  const response = await request.get("/");
  const html = await response.text();
  expect(html).toContain(firstTitle);
  for (const trace of EDITING_TRACES) expect(html, trace).not.toContain(trace);
  // pagina de start rămâne din cache, fără cookie de editare
  expect(response.headers()["cache-control"]).toContain("s-maxage");
  expect(response.headers()["set-cookie"] ?? "").not.toContain("__prerender_bypass");

  const visitor = await browser.newContext();
  const clean = await visitor.newPage();
  const asked: string[] = [];
  clean.on("request", (one) => asked.push(new URL(one.url()).pathname));
  await clean.goto("/");
  await expect(clean.getByRole("heading", { level: 1 })).toHaveText(firstTitle);
  await clean.waitForLoadState("networkidle");
  expect(asked.filter((path) => path.includes("/admin") || path.includes("editare"))).toEqual([]);
  await expect(clean.locator("[data-staff-edit]")).toHaveCount(0);
  await visitor.close();
});

test("renunțarea readuce ciorna la ce văd vizitatorii", async ({ page, request }) => {
  await openHome(page);
  await changeHeading(page, secondTitle);
  await page.getByRole("button", { name: "Renunț la modificări" }).click();
  await page.getByRole("button", { name: "Da, renunț" }).click();
  await expect(outcome(page)).toHaveText("Ai revenit la varianta publicată.");
  await expect(frame(page).getByRole("heading", { level: 1 })).toHaveText(firstTitle);
  await expect(badge(page)).toHaveText("Totul e publicat");
  expect(await publicHtml(request)).not.toContain(secondTitle);
});

test("secțiunile: se adaugă, se copiază, se ascund, se mută și se șterg; aspectul ales ajunge în pagină", async ({
  page,
}) => {
  await openHome(page);
  const sections = panel(page).locator("li[data-section]");
  const initial = await sections.count();
  const number = await addSection(page, "Text liber");
  await panel(page).getByRole("button", { name: "Aspect" }).click();
  await panel(page).getByLabel("Alinierea textului").selectOption({ label: "Centrat" });
  await panel(page).getByRole("button", { name: "Aplică" }).click();
  await expect(outcome(page)).toHaveText(APPLIED);
  await expect(frame(page).locator('[data-look-align="center"]')).toHaveCount(1);
  await panel(page).getByRole("button", { name: "Toate secțiunile" }).click();
  await expect(sections).toHaveCount(initial + 1);

  const name = `${number}. Text liber`;
  await panel(page)
    .getByRole("button", { name: `Copiază secțiunea: ${name}` })
    .click();
  await expect(sections).toHaveCount(initial + 2);
  await panel(page)
    .getByRole("button", { name: `Ascunde secțiunea: ${name}` })
    .click();
  await expect(sections.nth(number - 1)).toHaveAttribute("data-hidden", "");
  await expect(frame(page).locator('[data-cms-type="richText"]')).toHaveCount(1);
  await panel(page)
    .getByRole("button", { name: `Mută mai sus: ${name}` })
    .click();
  await expect(sections.nth(number - 2)).toHaveAttribute("data-section", "richText");

  // întâi originalul (mutat mai sus), apoi copia, care urcă pe locul lăsat liber
  for (const [position, left] of [
    [number - 1, initial + 1],
    [number, initial],
  ] as const) {
    await panel(page)
      .getByRole("button", { name: `Șterge secțiunea: ${position}. Text liber` })
      .click();
    await page.getByRole("button", { name: "Șterge secțiunea", exact: true }).click();
    await expect(sections).toHaveCount(left);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("o variantă veche se poate readuce, și spune care fotografie a fost ștearsă între timp", async ({
  page,
  request,
}) => {
  await openHome(page);
  await addSection(page, "Text cu imagine");
  await panel(page).getByLabel("Titlu", { exact: true }).fill(photoTitle);
  await panel(page).getByRole("button", { name: "Alege imaginea" }).click();
  await uploadAndPick(page, oldPhoto, [200, 40, 40]);
  await panel(page).getByLabel("Text alternativ (obligatoriu)").fill(`Veche ${tag}`);
  await panel(page).getByRole("button", { name: "Aplică" }).click();
  await expect(outcome(page)).toHaveText(APPLIED);
  await publish(page);

  await panel(page).getByRole("button", { name: "Schimbă imaginea" }).click();
  await uploadAndPick(page, newPhoto, [40, 90, 200]);
  await panel(page).getByLabel("Text alternativ (obligatoriu)").fill(`Nouă ${tag}`);
  await panel(page).getByRole("button", { name: "Aplică" }).click();
  await expect(outcome(page)).toHaveText(APPLIED);
  await publish(page);

  // fotografia veche nu mai e nici în ciornă, nici publicată: se poate șterge din bibliotecă
  await page.goto(`/admin/media?q=veche-${tag}`);
  await page.getByRole("button", { name: `Deschide ${oldPhoto}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Șterge…" }).click();
  await page.getByRole("button", { name: "Șterge definitiv" }).click();
  await expect(page.locator("[data-media-card]")).toHaveCount(0);

  await page.goto(homeEditor);
  await expect(frame(page).getByText(photoTitle)).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Variante vechi" }).click();
  const dialog = page.getByRole("dialog");
  const broken = dialog.locator("li[data-revision]", { hasText: oldPhoto });
  await expect(broken).toHaveCount(1);
  await broken.getByRole("button", { name: /^Încarcă varianta din / }).click();
  await dialog.getByRole("button", { name: "Încarc-o" }).click();
  await expect(outcome(page)).toContainText(oldPhoto);
  await expect(outcome(page)).toContainText("Text cu imagine");
  await expect(frame(page).getByText(photoTitle)).toBeVisible();
  // fără pagină stricată: nicio imagine care nu se încarcă
  const broke = await frame(page)
    .locator("img")
    .evaluateAll((images) =>
      images.filter((image) => {
        const one = image as HTMLImageElement;
        return one.complete && one.naturalWidth === 0;
      }),
    );
  expect(broke).toEqual([]);
  expect(await publicHtml(request)).toContain(`Nouă ${tag}`);

  await page.getByRole("button", { name: "Renunț la modificări" }).click();
  await page.getByRole("button", { name: "Da, renunț" }).click();
  await expect(outcome(page)).toHaveText("Ai revenit la varianta publicată.");
});

test("două editări simultane: a doua nu suprascrie pe tăcute, nici din formular", async ({
  page,
  context,
  request,
}) => {
  await openHome(page);
  const second = await context.newPage();
  await second.goto(homeEditor);
  await expect(frame(second).locator("[data-cms-block]").first()).toBeVisible({ timeout: 60_000 });
  const form = await context.newPage();
  await form.goto(homeEditor.replace("/admin/editor/", "/admin/continut/pagini/"));
  const hero = form.locator('li[data-block="hero"]');
  await expect(hero.getByLabel("Titlu", { exact: true })).toHaveValue(firstTitle);

  await changeHeading(page, secondTitle);

  await frame(second).locator('[data-cms-type="hero"] [data-cms-field="title"]').click();
  await panel(second).getByLabel("Titlu", { exact: true }).fill(`A doua fereastră ${tag}`);
  await panel(second).getByRole("button", { name: "Aplică" }).click();
  await expect(panel(second).getByRole("alert")).toContainText("schimbată între timp");
  await expect(panel(second).getByRole("button", { name: "Reîncarcă pagina" })).toBeVisible();

  await hero.getByLabel("Titlu", { exact: true }).fill(`Din formular ${tag}`);
  await form.getByRole("button", { name: "Salvează ciorna" }).click();
  await expect(form.locator("[data-save-bar]")).toContainText("schimbată între timp");

  await page.reload();
  await expect(frame(page).getByRole("heading", { level: 1 })).toHaveText(secondTitle, {
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "Renunț la modificări" }).click();
  await page.getByRole("button", { name: "Da, renunț" }).click();
  await expect(outcome(page)).toHaveText("Ai revenit la varianta publicată.");
  expect(await publicHtml(request)).not.toContain(`A doua fereastră ${tag}`);
});

test("ce nu se schimbă în pagină spune de unde se schimbă; elementele legale rămân", async ({
  page,
  request,
}) => {
  await openHome(page);
  await frame(page)
    .locator("footer")
    .click({ position: { x: 20, y: 20 } });
  const elsewhere = panel(page).locator('[data-elsewhere="footer"]');
  await expect(elsewhere).toContainText("Elementele legale nu se pot șterge sau ascunde");
  await expect(elsewhere.getByRole("link", { name: "Pagini legale" })).toHaveAttribute(
    "href",
    "/admin/continut/pagini-legale",
  );
  await expect(panel(page).getByRole("button", { name: /^Șterge/ })).toHaveCount(0);

  const html = await publicHtml(request);
  expect(html).toContain("Retrageți-vă din contract aici");
  expect(html).toContain('href="/garantie-legala"');
});

test("fără drept de scriere: se vede, dar nu se schimbă nimic și nu apare butonul din magazin", async ({
  page,
}) => {
  await openHome(page, reader);
  await expect(panel(page)).toContainText("nu ai dreptul să o schimbi");
  await expect(publishButton(page)).toBeDisabled();
  await expect(panel(page).getByRole("button", { name: "Adaugă secțiune" })).toHaveCount(0);
  await expect(panel(page).getByRole("button", { name: /^Ascunde secțiunea/ })).toHaveCount(0);

  const origin = new URL(page.url()).origin;
  const post = await page.request.post("/api/admin/magazin-editare", { headers: { origin } });
  expect(post.status()).toBe(403);
  const get = await page.request.get("/api/admin/magazin-editare?cale=/", { maxRedirects: 0 });
  expect(get.status()).toBe(403);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("[data-staff-edit]")).toHaveCount(0);
});

test("din magazin: «Editează pagina» duce la pagina de pe care s-a apăsat", async ({
  page,
  request,
}) => {
  await login(page, owner, "/admin/editor");
  await page.getByRole("link", { name: "Deschide magazinul în mod editare" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.locator("[data-consent-banner] [data-consent='reject']").click();
  await page.getByRole("link", { name: "Editează pagina" }).click();
  await page.waitForURL((url) => url.pathname === homeEditor);

  await page.goto(`/produs/${productSlug}`);
  await page.getByRole("link", { name: "Editează pagina" }).click();
  await page.waitForURL(/\/admin\/produse\//);

  await page.goto("/cos");
  await page.getByRole("link", { name: "Editează pagina" }).click();
  await page.waitForURL((url) => url.searchParams.get("alta") === "1");
  await expect(page.getByText("Pagina de pe care ai venit nu se editează aici.")).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "Ieși" }).click();
  await expect(page.locator("[data-staff-edit]")).toHaveCount(0);
  for (const trace of EDITING_TRACES) {
    expect(await publicHtml(request), trace).not.toContain(trace);
  }
});

test.describe("pe telefon", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("schimb un text, ascund și mut o secțiune și public", async ({ page, request }) => {
    await openHome(page);
    const sheet = page.getByRole("dialog");
    await frame(page).locator('[data-cms-type="hero"] [data-cms-field="title"]').tap();
    await sheet.getByLabel("Titlu", { exact: true }).fill(phoneTitle);
    await sheet.getByRole("button", { name: "Aplică" }).click();
    await expect(sheet.getByRole("status")).toHaveText(APPLIED);

    await sheet.getByRole("button", { name: "Toate secțiunile" }).click();
    const sections = sheet.locator("li[data-section]");
    const second = await sections.nth(1).getAttribute("data-section");
    await sheet.getByRole("button", { name: /^Mută mai sus: 2\./ }).click();
    await expect(sections.first()).toHaveAttribute("data-section", second ?? "");
    await sheet.getByRole("button", { name: /^Ascunde secțiunea: 1\./ }).click();
    await expect(sections.first()).toHaveAttribute("data-hidden", "");
    await sheet.getByRole("button", { name: "Închide" }).click();
    await expect(sheet).toHaveCount(0);

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    await publishButton(page).click();
    await expect(badge(page)).toHaveText("Totul e publicat");
    const html = await publicHtml(request);
    expect(html).toContain(phoneTitle);
  });
});

test.describe("tema «Piatră și apă»", () => {
  const section = (type: (typeof BLOCK_TYPES)[number], index: number) => ({
    id: `e2esectiune${String(index).padStart(3, "0")}`,
    type,
    data: createDefaultBlockData(type),
  });

  test.beforeAll(async ({ baseURL }) => {
    await restoreE2eCms(snapshot);
    await setE2eSetting("appearance.theme", "stone-water");
    await setE2eFeatureFlag("portfolio", true);
    const types = BLOCK_TYPES.filter((type) => type !== "pageContent");
    await seedE2ePage({
      slug: contentSlug,
      title: `Toate secțiunile ${tag}`,
      blocks: types.map(section),
    });
    // fără secțiune cu titlu mare: titlul paginii se vede sus și se poate apăsa
    await seedE2ePage({
      slug: textSlug,
      title: `Doar text ${tag}`,
      blocks: [section("richText", 90)],
    });
    await seedE2ePage({
      slug: `e2e-contact-${tag}`,
      title: "Contact",
      placement: "contact",
      blocks: [section("intro", 100), section("contactForm", 101)],
    });
    await revalidate(baseURL as string);
  });

  test("se editează la fel: titlul apăsat în pagină, secțiunea adăugată și titlul unei pagini", async ({
    page,
    request,
  }) => {
    await openHome(page);
    await expect(frame(page).locator('[data-theme="stone-water"]').first()).toBeAttached();
    await changeHeading(page, stoneTitle);
    await panel(page).getByRole("button", { name: "Toate secțiunile" }).click();
    await addSection(page, "Întrebări și răspunsuri");
    await publish(page);
    expect(await publicHtml(request)).toContain(stoneTitle);

    await page.goto("/admin/editor");
    await page.getByRole("link", { name: `Editează pe pagină: Doar text ${tag}` }).click();
    await frame(page).getByRole("heading", { level: 1 }).click();
    const input = page.locator("#editor-page-title");
    await expect(input).toBeFocused();
    await input.fill(`Pagină redenumită ${tag}`);
    await panel(page).getByRole("button", { name: "Aplică" }).click();
    await expect(outcome(page)).toHaveText(APPLIED);
    expect(await publicHtml(request, `/${textSlug}`)).not.toContain(`redenumită ${tag}`);
    await publish(page);
    expect(await publicHtml(request, `/${textSlug}`)).toContain(`redenumită ${tag}`);
  });

  test("pagina de contact: datele firmei se schimbă în setări, iar conținutul propriu nu se șterge", async ({
    page,
  }) => {
    await login(page, owner, "/admin/editor");
    await page.getByRole("link", { name: "Editează pe pagină: Contact" }).click();
    const content = frame(page).locator('[data-cms-type="contactForm"]');
    await expect(content).toBeVisible({ timeout: 60_000 });
    await frame(page)
      .locator("footer")
      .click({ position: { x: 20, y: 20 } });
    await expect(panel(page).locator('[data-elsewhere="footer"]')).toBeVisible();
  });

  for (const [screen, viewport] of [
    ["calculator", { width: 1280, height: 800 }],
    ["telefon", { width: 390, height: 844 }],
  ] as const) {
    test(`paginile principale sunt accesibile (${screen}), cu subsolul`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const report: string[] = [];
      let measured = 0;
      for (const path of [
        "/",
        `/${contentSlug}`,
        "/contact",
        "/lucrari",
        "/magazin",
        `/produs/${productSlug}`,
        "/cos",
      ]) {
        await page.goto(path);
        const reject = page.locator("[data-consent-banner] [data-consent='reject']");
        if (await reject.isVisible()) await reject.click();
        await page.waitForLoadState("networkidle");
        await expect(page.locator('[data-theme="stone-water"]').first()).toBeAttached();
        const result = await accessibilityReport(page);
        measured += result.measured;
        report.push(...result.problems.map((problem) => `${path} :: ${problem}`));
      }
      expect(report).toEqual([]);
      // verificarea prinde un text greu de citit (altfel «fără probleme» n-ar dovedi nimic)
      await page.evaluate(() => {
        const faint = document.createElement("p");
        faint.textContent = "text abia vizibil";
        faint.style.color = "rgb(120, 120, 120)";
        faint.style.backgroundColor = "rgb(135, 135, 135)";
        document.querySelector("main")?.append(faint);
      });
      expect((await accessibilityReport(page)).problems.join()).toContain("text abia vizibil");
      // verificarea chiar a măsurat texte, nu a sărit peste ele
      expect(measured).toBeGreaterThan(100);
    });
  }
});
