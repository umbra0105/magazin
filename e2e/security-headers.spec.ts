import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eSettings,
  placeE2eProductInCatalog,
  removeE2eCarts,
  removeE2eCatalogRefs,
  removeE2eDemoPayments,
  removeE2eDemoProvider,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  seedE2eCheckoutSettings,
  seedE2eDemoPayments,
  seedE2eDigitalProduct,
  setE2eFeatureFlag,
  setE2eSettings,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { cspClassOf } from "../apps/web/src/lib/csp-routes";
import {
  addToCart,
  createAccount,
  demoScenario,
  login,
  step,
  toPayment,
  type Account,
} from "./support/card-flow";
import {
  currentDocument,
  directive,
  expectCachedPolicy,
  expectStrictPolicy,
  watchCsp,
  type CspWatch,
} from "./support/csp";
import { solidPng } from "./support/png";

/**
 * Antetele de securitate și politica de conținut (Faza 18a), pe build de producție, în browser, cu ascultarea încălcărilor.
 * Rulează în proiectul `chromium-orders` (un fișier pe rând): pune un produs primul pe pagina de start, scrie setări comune
 * (checkout, GA4, Sentry, furnizorul de card) și pornește flag-ul `analytics`, pe care le readuce la final.
 */
const tag = randomBytes(3).toString("hex");
const EMAIL = `csp-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const category = `/categorie/e2e-cat-${tag}`;
const MEASUREMENT_ID = "G-E2ECSP0001";
const SENTRY_ORIGIN = "https://sentry.e2e.invalid";
const SETTING_KEYS = ["checkout.anafTimeoutMs", "analytics.measurementId", "monitoring.sentryDsn"];

test.describe.configure({ mode: "serial", timeout: 150_000 });

let product: E2eCartProduct;
let owner: Account;

/** Invalidează cache-ul vitrinei prin ruta internă semnată (cea a workerului); un refuz pică testul. */
async function revalidateStorefront(appUrl: string): Promise<void> {
  const revalidate = createRemoteRevalidator({
    appUrl,
    appKey: process.env["APP_KEY"] ?? "",
    logger: {
      warn: (detail, message) => {
        throw new Error(`${message}: ${JSON.stringify(detail)}`);
      },
    },
  });
  await revalidate(["storefront-chrome", "catalog"]);
}

test.beforeAll(async ({ request, baseURL }) => {
  await seedE2eCheckoutSettings();
  await setE2eSettings({ "checkout.anafTimeoutMs": 500 });
  await seedE2eCatalogRefs(tag);
  product = await seedE2eCartProduct(tag, "antete", { price: 19_900 });
  await placeE2eProductInCatalog(product.productId, { sortOrder: -2_000, tag });
  await revalidateStorefront(baseURL as string);
  owner = await createAccount(request, baseURL as string, "owner");
  await seedE2eDemoPayments();
});

test.afterAll(async () => {
  await setE2eFeatureFlag("analytics", false);
  await removeE2eDemoPayments({ tag });
  await removeE2eDemoProvider();
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
  await removeE2eCatalogRefs();
  await clearE2eSettings(SETTING_KEYS);
});

/** Deschide o pagină (document nou) și verifică politica ei strictă. */
async function openStrict(page: Page, watch: CspWatch, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("load");
  expectStrictPolicy(currentDocument(watch).csp, path);
}

const productLink = (page: Page) => page.locator(`main a[href="/produs/${product.slug}"]`).first();

/** Antetul unei pagini, cerută din nou de fiecare dată (configurația politicii are un cache de o secundă). */
const headerOf = async (page: Page, path: string): Promise<string> =>
  (await page.request.get(path)).headers()["content-security-policy"] ?? "";

test("de la acasă prin produs, coș, finalizare și autentificare: fiecare pagină sensibilă se încarcă din nou, cu politica strictă", async ({
  context,
  page,
}) => {
  const watch = await watchCsp(context);

  // prima cerere după revalidare poate primi încă pagina veche
  await expect(async () => {
    await page.goto("/");
    await expect(productLink(page)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  expectCachedPolicy(currentDocument(watch).csp, "acasă");
  await productLink(page).click();
  await expect(page).toHaveURL(new RegExp(`/produs/${product.slug}$`));
  await page.locator("[data-add-button]").click();
  const drawer = page.locator("[data-cart-drawer]");
  await expect(drawer.locator("[data-cart-line]").first()).toBeVisible();

  /** Pagina curentă trebuie să fie ea însăși documentul încărcat (nu o navigare de client). */
  const expectLoadedStrict = async (path: string) => {
    await expect(page).toHaveURL((url) => url.pathname === path);
    await page.waitForLoadState("load");
    await expect.poll(() => currentDocument(watch).path, { message: path }).toBe(path);
    expect(currentDocument(watch).status).toBe(200);
    expectStrictPolicy(currentDocument(watch).csp, path);
  };

  await drawer.locator('a[href="/cos"]').click();
  await expectLoadedStrict("/cos");
  await page.locator("main [data-checkout]").click();
  await expectLoadedStrict("/checkout");
  await expect(page.getByRole("heading", { level: 1, name: "Finalizează comanda" })).toBeVisible();
  await page.locator('header a[href="/cos"]').click();
  await expectLoadedStrict("/cos");
  await page.locator('header a[href="/cont"]').click();
  await expectLoadedStrict("/autentificare");
  await page.locator('a[href^="/inregistrare"]').first().click();
  await expectLoadedStrict("/inregistrare");

  expect(watch.violations).toEqual([]);
});

test("antetele de pe răspunsuri reale, pe fiecare fel de pagină și pe rute care nu sunt pagini", async ({
  page,
}) => {
  const paths = [
    "/",
    `/produs/${product.slug}`,
    "/nu-exista-pagina",
    "/cos",
    "/autentificare",
    category,
  ];
  for (const path of [...paths, "/api/health", "/theme.css"]) {
    const headers = (await page.request.get(path)).headers();
    expect(headers["x-content-type-options"], path).toContain("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["x-frame-options"], path).toBe("SAMEORIGIN");
    expect(headers["permissions-policy"], path).toBe("camera=(), microphone=(), geolocation=()");
    // serverul de test e pe http: fără HSTS
    expect(headers["strict-transport-security"], path).toBeUndefined();
  }
  expectCachedPolicy(await headerOf(page, "/"), "/");
  expectCachedPolicy(await headerOf(page, `/produs/${product.slug}`), "produs");
  expectCachedPolicy(await headerOf(page, "/nu-exista-pagina"), "404");
  for (const path of [
    "/cos",
    "/autentificare",
    category,
    "/cautare?q=e2e",
    "/contact",
    "/magazin",
  ]) {
    const policy = await headerOf(page, path);
    expectStrictPolicy(policy, path);
    expect(policy, path).not.toMatch(/google|sentry/);
  }
  expect(await headerOf(page, "/api/health")).toBe("");

  const error = await page.request.get("/api/auth/error?error=X&error_description=TEXT-STRAIN", {
    maxRedirects: 0,
  });
  expect(error.status()).toBe(404);
  expect(await error.text()).not.toContain("TEXT-STRAIN");
});

test("în spatele unui proxy cu TLS (X-Forwarded-Proto: https): mentenanța funcționează, iar politica primește sursele din configurație", async ({
  page,
}) => {
  // Fără adresa internă a sondelor din middleware (INTERNAL_APP_ORIGIN), Next le-ar chema pe https://<HOSTNAME>:<PORT>, pe
  // care serverul nu o servește: mentenanța ar fi ignorată, iar sursele din configurație n-ar mai intra în politică.
  const proxied = { "x-forwarded-proto": "https" };
  const statusOf = async (headers: Record<string, string>) =>
    (await page.request.get("/", { headers, maxRedirects: 0 })).status();
  const policyOf = async (path: string) =>
    (await page.request.get(path, { headers: proxied })).headers()["content-security-policy"] ?? "";

  try {
    await setE2eSettings({ "maintenance.enabled": true });
    // sonda are un cache de 5 secunde: cererea cu antet și cea fără trebuie să dea același răspuns
    await expect.poll(() => statusOf(proxied), { timeout: 20_000 }).toBe(503);
    expect(await statusOf({})).toBe(503);
  } finally {
    await setE2eSettings({ "maintenance.enabled": false });
  }
  await expect.poll(() => statusOf(proxied), { timeout: 20_000 }).toBe(200);

  try {
    await setE2eSettings({ "monitoring.sentryDsn": "https://cheie@sentry.e2e.invalid/1" });
    await expect
      .poll(async () => directive(await policyOf("/cos"), "connect-src"), { timeout: 20_000 })
      .toContain(SENTRY_ORIGIN);
  } finally {
    await clearE2eSettings(["monitoring.sentryDsn"]);
  }
  await expect
    .poll(async () => directive(await policyOf("/cos"), "connect-src"), { timeout: 20_000 })
    .not.toContain(SENTRY_ORIGIN);
});

test("paginile pre-randate la build sunt doar cele din cache (una statică cu politică strictă ar fi blocată)", async () => {
  const manifest = JSON.parse(
    readFileSync(
      join(process.cwd(), "apps", "web", ".next-e2e", "prerender-manifest.json"),
      "utf8",
    ),
  ) as { routes: Record<string, unknown>; dynamicRoutes: Record<string, unknown> };
  const prerendered = [...Object.keys(manifest.routes), ...Object.keys(manifest.dynamicRoutes)].map(
    (route) => route.replace(/\[[^\]]+\]/g, "x1"),
  );
  expect(prerendered).toContain("/");
  expect(prerendered.filter((route) => cspClassOf(route) === "strict")).toEqual([]);
});

test("paginile dinamice de vitrină (categorie, căutare, contact, magazin) merg fără încălcări", async ({
  context,
  page,
}) => {
  const watch = await watchCsp(context);
  await openStrict(page, watch, category);
  await expect(productLink(page)).toBeVisible();
  await openStrict(page, watch, `/cautare?q=${encodeURIComponent(product.sku)}`);
  await openStrict(page, watch, "/contact");
  await openStrict(page, watch, "/magazin");
  // sugestiile de căutare (cerere din browser)
  await page.locator('header input[type="search"]').first().fill(product.sku);
  await expect(page.locator(`header a[href="/produs/${product.slug}"]`).first()).toBeVisible();
  expect(watch.violations).toEqual([]);
});

test("contul unui client autentificat: panoul contului, comenzile și datele personale, fără încălcări", async ({
  context,
  page,
  request,
  baseURL,
}) => {
  const watch = await watchCsp(context);
  const client = await createAccount(request, baseURL as string, "");
  await login(page, client, "/cont");
  await page.waitForLoadState("load");
  // după autentificare contul e un document nou, cu politica lui (încărcare completă)
  expect(currentDocument(watch).path).toBe("/cont");
  expectStrictPolicy(currentDocument(watch).csp, "/cont");
  for (const path of ["/cont/comenzi", "/cont/adrese", "/cont/date-personale"]) {
    await openStrict(page, watch, path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  expect(watch.violations).toEqual([]);
});

test("adminul: panou, editor de produs cu descriere, aspect cu previzualizare, Media și Setări", async ({
  context,
  page,
}) => {
  const watch = await watchCsp(context);
  // scriptul inline de temă (cu nonce) citește alegerea salvată
  await context.addInitScript(() => window.localStorage.setItem("ecom-admin-theme", "dark"));
  await login(page, owner, "/admin");
  await page.waitForLoadState("load");
  expectStrictPolicy(currentDocument(watch).csp, "/admin");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.colorScheme))
    .toBe("dark");

  await openStrict(page, watch, `/admin/produse/${product.productId}`);
  const editor = page.getByRole("textbox", { name: "Descriere", exact: true });
  await editor.click();
  await page.keyboard.type("Text de probă");
  await expect(editor).toContainText("Text de probă");

  await openStrict(page, watch, "/admin/media");
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: `csp-${tag}.png`, mimeType: "image/png", buffer: solidPng(320, 180, [40, 90, 160]) },
    ]);
  await expect(page.getByText("1 din 1 încărcate")).toBeVisible({ timeout: 60_000 });
  await openStrict(page, watch, `/admin/media?q=csp-${tag}`);
  const card = page.locator("[data-media-card]");
  await expect(card.getByText("Gata", { exact: true })).toHaveCount(1, { timeout: 90_000 });
  await expect
    .poll(() => card.locator("img").evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  await openStrict(page, watch, "/admin/setari/firma");
  await openStrict(page, watch, "/admin/setari/plati");
  // ultimul: rămâne cu modificări nesalvate
  await openStrict(page, watch, "/admin/setari/aspect");
  await page
    .getByRole("group", { name: "Tema deschisă" })
    .getByLabel("Acțiune", { exact: true })
    .fill("#123456");
  await expect
    .poll(() => page.locator("[data-appearance-preview] style").first().textContent())
    .toContain("--color-primary:#123456");
  expect(watch.violations).toEqual([]);
});

async function placeByCard(page: Page): Promise<void> {
  await addToCart(page, product);
  await toPayment(page, EMAIL);
  await step(page, "payment").locator('[data-method="card"] input').check();
  await step(page, "payment").locator('[data-continue="payment"]').click();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-checkout-submit]").click();
}

test("plata cu cardul prin DEMO se termină, fără încălcări", async ({ context, page }) => {
  const watch = await watchCsp(context);
  await placeByCard(page);
  await expect(page).toHaveURL(/\/plata-demo\//);
  await demoScenario(page, "paid");
  await expect(page).toHaveURL(/\/comanda\//);
  await expect(page.locator('[data-card-payment-state="paid"]')).toBeVisible();
  expect(watch.violations).toEqual([]);
});

test("adaptorul EuPlătesc: redirectul spre pagina procesatorului nu e blocat, iar originea lui e în form-action", async ({
  context,
  page,
}) => {
  const watch = await watchCsp(context);
  // procesatorul e interceptat: nu pleacă nimic real; cheile sunt de probă, generate aici
  await context.route("https://secure.euplatesc.ro/**", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: "<h1>Procesator de probă</h1>",
    }),
  );
  await login(page, owner, "/admin/setari/plati");
  const form = page.getByRole("form", { name: "EuPlătesc" });
  await form.getByLabel(/ID comerciant/).fill(`MID-${tag}`);
  await form.getByLabel(/Cheie secretă/).fill(randomBytes(16).toString("hex"));
  await form.getByLabel("Furnizor activ").check();
  await form.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(form.getByText("Configurarea a fost salvată.")).toBeVisible();
  await page.getByLabel("Furnizorul folosit").selectOption({ label: "EuPlătesc" });
  await page.getByRole("button", { name: "Salvează alegerea" }).click();
  await expect(page.getByText("Alegerea a fost salvată.")).toBeVisible();
  await expect
    .poll(async () => directive(await headerOf(page, "/cos"), "form-action"))
    .toContain("https://secure.euplatesc.ro");

  await context.clearCookies();
  await placeByCard(page);
  await expect(page).toHaveURL(/secure\.euplatesc\.ro/);
  await expect(page.getByRole("heading", { name: "Procesator de probă" })).toBeVisible();
  expect(watch.violations).toEqual([]);
});

/** Interceptează tot ce merge spre Google: nu pleacă nimic real. */
async function blockGoogle(context: BrowserContext): Promise<string[]> {
  const asked: string[] = [];
  await context.route(/(googletagmanager|google-analytics|doubleclick)\./, async (route) => {
    asked.push(route.request().url());
    await route.fulfill({ contentType: "application/javascript", body: "/* e2e */" });
  });
  return asked;
}

const configured = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).some(
      (entry) => Array.from(entry)[0] === "config",
    ),
  );

test("GA4: sursele apar doar când e configurat și activ, iar după acord scripturile rulează și pe paginile stricte", async ({
  context,
  page,
  baseURL,
}) => {
  const watch = await watchCsp(context);
  const asked = await blockGoogle(context);
  expect(await headerOf(page, category)).not.toContain("google");
  await setE2eSettings({ "analytics.measurementId": MEASUREMENT_ID });
  await setE2eFeatureFlag("analytics", true);
  await revalidateStorefront(baseURL as string);
  await expect
    .poll(async () => directive(await headerOf(page, category), "script-src"))
    .toContain("https://*.googletagmanager.com");

  const accept = page
    .locator("[data-consent-banner]")
    .getByRole("button", { name: "Acceptă tot", exact: true });
  await expect(async () => {
    await page.goto("/");
    await expect(accept).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await accept.click();
  await expect.poll(() => configured(page)).toBe(true);

  // pe o pagină strictă scriptul de configurare (inline, pus din aplicație) are nevoie de nonce-ul paginii
  await openStrict(page, watch, category);
  await expect.poll(() => configured(page)).toBe(true);
  expect(asked.some((url) => url.includes(MEASUREMENT_ID))).toBe(true);
  expect(watch.violations).toEqual([]);
  await setE2eFeatureFlag("analytics", false);
});

test("Sentry: originea DSN-ului intră în connect-src doar când e setat", async ({
  context,
  page,
}) => {
  const watch = await watchCsp(context);
  await context.route(`${SENTRY_ORIGIN}/**`, (route) => route.fulfill({ body: "{}" }));
  expect(await headerOf(page, "/cos")).not.toContain(SENTRY_ORIGIN);
  await setE2eSettings({ "monitoring.sentryDsn": "https://cheie@sentry.e2e.invalid/1" });
  await expect
    .poll(async () => directive(await headerOf(page, "/cos"), "connect-src"))
    .toContain(SENTRY_ORIGIN);
  await openStrict(page, watch, "/cos");
  await page.waitForLoadState("networkidle");
  expect(watch.violations).toEqual([]);
  await clearE2eSettings(["monitoring.sentryDsn"]);
});

test("videoul găzduit local: previzualizarea gratuită se încarcă în pagina de produs, fără încălcări", async ({
  context,
  page,
  baseURL,
}) => {
  const watch = await watchCsp(context);
  const course = await seedE2eDigitalProduct(tag, "curs", { maxDownloads: null });
  await login(page, owner, `/admin/produse/${course.productId}?tab=digital`);
  // octeții nu sunt un film real: politica decide înainte de redare dacă adresa poate fi cerută
  await page.locator("#dg-file").setInputFiles({
    name: `lectie-${tag}.mp4`,
    mimeType: "video/mp4",
    buffer: Buffer.from("proba"),
  });
  await page.locator("#dg-upload-name").fill(`Lecție ${tag}`);
  await page.locator("#dg-upload-preview").check();
  await page.getByRole("button", { name: "Încarcă", exact: true }).click();
  await expect(page.getByText("Modulul a fost încărcat.")).toBeVisible();
  await revalidateStorefront(baseURL as string);

  const play = page.locator("[data-digital-player] button").first();
  await expect(async () => {
    await page.goto(`/produs/${course.slug}`);
    await expect(play).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  const media = page.waitForResponse((response) => response.url().includes("/storage/signed/"));
  await play.click();
  await expect(page.locator("[data-digital-player] video")).toHaveCount(1);
  expect((await media).status()).toBeLessThan(400);
  expect(watch.violations).toEqual([]);
});
