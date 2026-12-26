import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  holdE2eSettings,
  promoteE2eUser,
  removeE2e16c,
  removeE2eCarts,
  removeE2eProducts,
  resetE2eAppearance,
  restoreE2eCms,
  seedE2eChosenProducts,
  setE2eSettings,
  snapshotE2eCms,
  type E2eCmsSnapshot,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";

/**
 * Kitul de aspect (kit-1), pe telefon: se alege din «Aspect», cu textele separat; pagina de start, «Magazin», produsul,
 * coșul și formularul de ofertă arată și merg la 390 px, textele sunt în HTML și fără JavaScript, mișcarea se oprește la
 * «reducere mișcare», iar cu textele neutre nu rămâne nimic dintr-un domeniu anume. Specul schimbă tema, pagina de start și
 * meniurile, comune întregii aplicații: le readuce la final. Capturile se fac doar cu `CAPTURE_DIR`.
 */
interface Account {
  email: string;
  password: string;
}

const PHONE = { width: 390, height: 844 };
const captureDir = process.env["CAPTURE_DIR"];
const tag = randomBytes(3).toString("hex");

test.describe.configure({ mode: "serial", timeout: 180_000 });
test.use({ viewport: PHONE, hasTouch: true });

let owner: Account;
let snapshot: E2eCmsSnapshot;
let restoreSettings: () => Promise<void>;
let products: { slug: string; title: string }[];

async function createAccount(
  request: APIRequestContext,
  baseURL: string,
  roleKey: string,
): Promise<Account> {
  const email = `e2e-${randomBytes(5).toString("hex")}@example.test`;
  const password = randomBytes(18).toString("base64url");
  const response = await request.post(`${baseURL}/api/auth/sign-up/email`, {
    headers: { origin: baseURL, "x-forwarded-for": uniqueClientIp() },
    data: { name: "Cont E2E", email, password },
  });
  await expectResponseOk(response, "înregistrarea contului de test");
  await promoteE2eUser(email, roleKey);
  return { email, password };
}

async function login(page: Page, next: string) {
  await page.goto(`/autentificare?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Parolă", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: "Intră în cont" }).click();
  await page.waitForURL((url) => url.pathname !== "/autentificare");
}

async function revalidate(appUrl: string) {
  await createRemoteRevalidator({
    appUrl,
    appKey: process.env["APP_KEY"] ?? "",
    logger: {
      warn: (detail, message) => {
        throw new Error(`${message}: ${JSON.stringify(detail)}`);
      },
    },
  })(["cms", "storefront-chrome", "catalog", "branding"]);
}

/** Refuză cookie-urile, ca bannerul să nu stea peste bara de jos. */
async function refuseCookies(page: Page) {
  await page.locator('[data-consent="reject"]').click();
  await expect(page.locator("[data-consent-banner]")).toHaveCount(0);
}

async function capture(page: Page, name: string) {
  if (!captureDir) return;
  mkdirSync(captureDir, { recursive: true });
  const phone = page.viewportSize() ?? PHONE;
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : phone.height });
    // conținutul apare la derulare: se parcurge pagina înainte de captură
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      window.scrollTo(0, 0);
    });
    await page.screenshot({ path: join(captureDir, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize(phone);
}

async function applyKit(page: Page, texts: "Piscine și saune" | "Neutre") {
  await page.goto("/admin/setari/aspect");
  const panel = page.locator("[data-kit-panel]");
  await panel.getByRole("radio", { name: new RegExp(`^${texts}`) }).check();
  // la «Aplică din nou» rescrierea paginii de start nu e bifată
  await panel.getByRole("checkbox", { name: /Rescrie pagina de start/ }).check();
  await panel.getByRole("checkbox", { name: /Publică imediat/ }).check();
  await panel.getByRole("checkbox", { name: /Înlocuiește meniurile/ }).check();
  await panel.getByRole("button", { name: /^Aplică/ }).click();
  const dialog = page.locator('[data-surface="admin"] dialog[open]');
  // la schimbarea setului de texte se anunță și titlul paginii «Magazin»
  await expect(dialog.locator("[data-kit-changes] li")).toHaveCount(texts === "Neutre" ? 6 : 5);
  await dialog.getByRole("button", { name: "Aplică", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("Kitul a fost aplicat.");
}

test.beforeAll(async ({ request, baseURL }) => {
  await resetE2eAppearance();
  snapshot = await snapshotE2eCms();
  restoreSettings = await holdE2eSettings(["kit.", "company.phone", "general.storeName"]);
  await setE2eSettings({ "company.phone": "0700 000 000", "general.storeName": "Firma de Probă" });
  products = await seedE2eChosenProducts(tag, 4);
  owner = await createAccount(request, baseURL as string, "owner");
  await revalidate(baseURL as string);
});

test.afterAll(async ({ baseURL }) => {
  await restoreE2eCms(snapshot);
  await restoreSettings();
  await resetE2eAppearance();
  // coșul și cererea de ofertă rămase în bază ar strica testele care le numără
  await removeE2eCarts();
  await removeE2eProducts();
  await removeE2e16c(tag);
  await revalidate(baseURL as string);
});

test("fără kit ales, vitrina e cea de dinainte", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-kit]")).toHaveCount(0);
  await expect(page.locator("[data-kit-dock]")).toHaveCount(0);
});

test("kitul se aplică din «Aspect», după confirmare", async ({ page }) => {
  await login(page, "/admin/setari/aspect");
  await capture(page, "admin-aspect-inainte");
  await applyKit(page, "Piscine și saune");
  await capture(page, "admin-aspect-kit");
});

test("pagina de start pe telefon: un singur titlu, serviciile în pagină, bara de jos", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("[data-kit]")).toHaveCount(1);
  await refuseCookies(page);
  await expect(page.locator("h1")).toHaveCount(1);
  // antetul începe chiar sus: legătura ascunsă «Sari la conținut» nu ocupă loc
  expect((await page.locator("[data-kit-header]").boundingBox())!.y).toBe(0);
  await expect(page.locator('[data-block="serviceRing"] article')).toHaveCount(7);
  const dock = page.locator("[data-kit-dock]");
  await expect(dock.getByRole("link", { name: "Sună" })).toHaveAttribute("href", /^tel:/);
  await expect(dock.getByRole("link", { name: "Cere o ofertă" })).toHaveAttribute(
    "href",
    "/#oferta",
  );
  // ținte de atins de cel puțin 44 px
  for (const link of await dock.getByRole("link").all()) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // nimic nu iese din ecran pe lateral
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // ciornele nu au legături; secțiunea fără fotografii lipsește, fără imagine ruptă
  await expect(page.locator('a[href="/proiectare"]')).toHaveCount(0);
  await expect(page.locator('[data-block="gallery"]')).toHaveCount(0);
  await expect(page.locator("img:not([src])")).toHaveCount(0);
  await capture(page, "start");

  await page.getByRole("button", { name: "Deschide meniul" }).click();
  await expect(page.locator("[data-kit-menu]").getByRole("link", { name: "Saune" })).toBeVisible();
});

test("fără JavaScript textele rămân, iar formularul trimite la pagina de contact", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: PHONE,
    baseURL: baseURL as string,
  });
  const page = await context.newPage();
  await page.goto("/");
  for (const text of ["Proiect", "Borduri și plajă", "Întreținerea piscinelor", "Predare"]) {
    await expect(page.getByText(text).first()).toBeVisible();
  }
  await expect(page.locator("[data-quote-form]")).toBeHidden();
  await expect(page.locator('[data-block="quoteForm"] a[href="/contact"]')).toBeVisible();
  await context.close();
});

test("cu «reducere mișcare», cercul nu se mișcă singur și merge din săgeți", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await refuseCookies(page);
  const ring = page.locator('[data-block="serviceRing"]');
  await ring.scrollIntoViewIfNeeded();
  const active = () => ring.locator("article[data-active]").textContent();
  const before = await active();
  await page.waitForTimeout(4000);
  expect(await active()).toBe(before);
  await ring.getByRole("button", { name: "Serviciul următor" }).click();
  await expect.poll(active).not.toBe(before);
});

test("magazin, produs și coș, cu bara de cumpărare mereu jos", async ({ page }) => {
  await page.goto("/magazin");
  await refuseCookies(page);
  await expect(page.locator("h1")).toHaveText("Echipamente și accesorii pentru piscine și saune");
  await expect(page.locator("[data-kit-shop-tools] [role=search] input")).toBeVisible();
  await capture(page, "magazin");

  await page.goto(`/produs/${products[0]!.slug}`);
  await expect(page.locator("[data-sticky-bar]")).toBeVisible();
  await expect(page.locator("[data-kit-dock]")).toHaveCount(0);
  await capture(page, "produs");
  await page.locator("[data-sticky-add]").click();
  await expect(page.locator("[data-cart-badge]")).toHaveText("1");
  await page.goto("/cos");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("[data-kit-dock]")).toHaveCount(0);
  await capture(page, "cos");
});

test("formularul de ofertă cere telefonul și trimite cererea", async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueClientIp() });
  await page.goto("/#oferta");
  await refuseCookies(page);
  const form = page.locator("[data-quote-form]");
  await form.scrollIntoViewIfNeeded();
  await form.getByRole("button", { name: "Trimite cererea" }).click();
  await expect(form.getByText("Scrie numărul de telefon.")).toBeVisible();
  // focusul ajunge pe primul câmp greșit; abia apoi se scrie în altul
  await expect(form.getByLabel("Numele tău")).toBeFocused();
  await form.getByLabel("Telefon").fill("abc");
  await form.getByRole("button", { name: "Trimite cererea" }).click();
  await expect(form.getByText(/Scrie un număr de telefon valid/)).toBeVisible();
  await form.getByLabel("Numele tău").fill("Client de Probă");
  await form.getByLabel("Telefon").fill("0700 111 222");
  await form.getByLabel("Email").fill(`client-${tag}@example.test`);
  await form.getByLabel("Ce îți dorești?").fill("O ofertă de probă, vă rog.");
  await form.getByRole("checkbox").check();
  // apărarea contra spamului refuză un formular completat prea repede (jetonul cere câteva secunde)
  await page.waitForTimeout(3500);
  await form.getByRole("button", { name: "Trimite cererea" }).click();
  // confirmarea apare pe ecran, nu deasupra sau dedesubtul lui
  await expect(page.locator("[data-quote-sent]")).toBeInViewport();
});

test("o secțiune ascunsă din editor nu se mai vede în magazin", async ({ page }) => {
  await login(page, "/admin/continut/pagini");
  await page.locator('[data-page-row="home"]').getByRole("link").click();
  const band = page.locator('li[data-block="featureBand"]');
  await band.getByRole("button", { name: /^Ascunde în magazin/ }).click();
  await expect(band).toHaveAttribute("data-hidden", "true");
  await page.getByRole("button", { name: "Publică", exact: true }).click();
  await expect(page.locator("[data-save-bar]").getByRole("status")).toHaveText(
    "Pagina a fost publicată.",
  );
  await page.goto("/");
  await expect(page.locator('[data-block="featureBand"]')).toHaveCount(0);
  await expect(page.locator('[data-block="processSteps"]')).toHaveCount(1);
  // meniul nu trimite spre secțiunea ascunsă
  await expect(page.locator('[data-kit-header] a[href="/#special"]')).toHaveCount(0);
});

test("textele neutre și alte culori: nimic despre piscine, aspectul rămâne întreg", async ({
  page,
  baseURL,
}) => {
  await setE2eSettings({ "general.storeName": "Atelier de Probă" });
  await revalidate(baseURL as string);
  await login(page, "/admin/setari/aspect");
  await applyKit(page, "Neutre");
  const colors = page.getByRole("group", { name: "Culorile kitului" });
  await colors
    .getByRole("textbox", { name: "La atingere și la trecerea cu mouse-ul" })
    .fill("#8a2f62");
  await colors.getByRole("textbox", { name: "Subsol", exact: true }).fill("#2b1d3a");
  await page
    .getByRole("group", { name: "Tema deschisă" })
    .getByRole("textbox", { name: "Acțiune", exact: true })
    .fill("#4a2a5e");
  await page.getByRole("button", { name: "Salvează aspectul" }).click();
  await expect(page.getByText("Aspectul a fost salvat.")).toBeVisible();
  expect(await (await page.request.get("/theme.css")).text()).toContain("#8a2f62");

  await page.goto("/");
  await refuseCookies(page);
  const pool = /piscin|saun|bazin|jacuzzi/i;
  // secțiunile kitului (fără produsele catalogului de probă), antetul și meniul
  for (const part of await page
    .locator("[data-showcase], [data-kit-header], [data-kit-dock]")
    .allInnerTexts()) {
    expect(part).not.toMatch(pool);
  }
  expect(await page.title()).toBe("Atelier de Probă");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await capture(page, "neutru-start");
});

test("revenirea la aspectul standard scoate kitul", async ({ page }) => {
  await login(page, "/admin/setari/aspect");
  await page.getByRole("button", { name: "Revino la aspectul standard" }).click();
  await page
    .locator('[data-surface="admin"] dialog[open]')
    .getByRole("button", { name: "Revino", exact: true })
    .click();
  await expect(page.locator("[data-kit-panel] > p[role=status]")).toContainText(
    "aspectul standard",
  );
  await page.goto("/");
  await expect(page.locator("[data-kit]")).toHaveCount(0);
});
