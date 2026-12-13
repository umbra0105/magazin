import { randomBytes } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  changeE2eCartProduct,
  clearE2eRateLimits,
  clearE2eSetting,
  clearE2eSettings,
  e2eGtin,
  makeE2eFeedEligible,
  placeE2eProductInCatalog,
  removeE2eCarts,
  removeE2eCatalogRefs,
  removeE2eFeedMedia,
  removeE2eOrders,
  removeE2eProducts,
  removeE2eReviewsOfProducts,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  seedE2eCheckoutSettings,
  seedE2eReview,
  setE2eFeatureFlag,
  setE2eProductSeo,
  setE2eSetting,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import {
  addToCart,
  createAccount,
  login,
  step,
  toPayment,
  type Account,
} from "./support/card-flow";

/**
 * SEO și marketing (Faza 17d), din browser, pe build de producție: feed-ul Google Merchant (XML valid, prețul din feed = prețul de pe
 * pagină, plafon, flag oprit), Google Analytics 4 (nimic înainte de acord, scriptul după «Acceptă», nimic după retragere, nimic în
 * administrare, UN purchase pe comandă), date structurate (AggregateRating cu și fără flag-ul recenziilor), sitemap, permisiuni și auditul
 * SEO. Rețeaua către Google e interceptată: se verifică ce ar pleca, nu pleacă nimic real. Pornește flag-urile `merchantFeed`, `analytics`
 * și `reviews` (comune întregii aplicații), deci stă în proiectul serial al fluxurilor de comenzi și le oprește la final.
 */
const tag = randomBytes(3).toString("hex");
const MEASUREMENT_ID = "G-E2EABC1234";
const ORDER_EMAIL = `seo-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const SETTING_KEYS = [
  "analytics.measurementId",
  "company.legalName",
  "company.bankName",
  "company.iban",
  "shipping.pickupEnabled",
  "checkout.orderNumberPrefix",
  "checkout.orderNumberDigits",
];

test.describe.configure({ mode: "serial", timeout: 150_000 });

let main: E2eCartProduct;
let pricey: E2eCartProduct;
let draft: E2eCartProduct;
let rated: E2eCartProduct;
let ratedOff: E2eCartProduct;
let bare: E2eCartProduct;
let manager: Account;
let warehouse: Account;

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
  await setE2eFeatureFlag("merchantFeed", true);
  await setE2eFeatureFlag("analytics", true);
  await setE2eFeatureFlag("reviews", true);
  await setE2eSetting("analytics.measurementId", MEASUREMENT_ID);
  await seedE2eCheckoutSettings();
  await seedE2eCatalogRefs(tag);
  const long = `<p>${"O pompă de probă, cu o descriere suficient de lungă pentru audit. ".repeat(3)}</p>`;
  main = await seedE2eCartProduct(tag, "feed", { price: 30_000 });
  pricey = await seedE2eCartProduct(tag, "scump", { price: 30_000 });
  draft = await seedE2eCartProduct(tag, "ciorna", { price: 1_000, status: "draft" });
  rated = await seedE2eCartProduct(tag, "recenzie", { price: 20_000 });
  ratedOff = await seedE2eCartProduct(tag, "recenzie-oprit", { price: 20_000 });
  bare = await seedE2eCartProduct(tag, "fara-seo", { price: 12_000 });
  let gtin = parseInt(tag, 16);
  for (const product of [main, pricey, rated, ratedOff, bare]) {
    await makeE2eFeedEligible(product, tag, e2eGtin(gtin++));
    await setE2eProductSeo(product.slug, {
      seoTitle: `Titlu SEO ${product.slug}`,
      seoDescription: `Descriere SEO ${product.slug}`,
      description: long,
    });
  }
  // produsul fără descriere SEO din audit: titlul începe cu «AAA» ca să fie primul în listă
  await setE2eProductSeo(bare.slug, { title: `AAA Audit ${tag}`, seoDescription: null });
  await placeE2eProductInCatalog(main.productId, { sortOrder: -2_000, tag });
  const url = baseURL as string;
  manager = await createAccount(request, url, "manager");
  warehouse = await createAccount(request, url, "warehouse");
  await seedE2eReview({
    productSlug: rated.slug,
    customerEmail: warehouse.email,
    rating: 5,
    title: "Excelentă",
    body: `Merge foarte bine. Marcaj ${tag}`,
    displayName: "Maria P.",
  });
  await seedE2eReview({
    productSlug: ratedOff.slug,
    customerEmail: warehouse.email,
    rating: 4,
    body: `Bună. Marcaj ${tag}-b`,
    displayName: "Ion V.",
  });
  await revalidateStorefront(url);
});

test.beforeEach(async () => {
  await clearE2eRateLimits();
});

test.afterAll(async () => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eReviewsOfProducts([rated.slug, ratedOff.slug]);
  await removeE2eProducts();
  await removeE2eFeedMedia(tag);
  await removeE2eCatalogRefs();
  await clearE2eSettings(SETTING_KEYS);
  await clearE2eSetting("feed.maxPriceMinor");
  await setE2eFeatureFlag("merchantFeed", false);
  await setE2eFeatureFlag("analytics", false);
  await setE2eFeatureFlag("reviews", false);
});

// ---------------------------------------------------------------- ajutoare

const money = (text: string): string => {
  const match = /(\d[\d.]*),(\d{2})/.exec(text);
  expect(match, text).not.toBeNull();
  return `${(match as RegExpExecArray)[1]?.replaceAll(".", "")}.${(match as RegExpExecArray)[2]}`;
};

/** Interceptează tot ce merge spre Google și ține minte adresele cerute. */
async function blockGoogle(context: BrowserContext): Promise<string[]> {
  const asked: string[] = [];
  await context.route(/(googletagmanager|google-analytics|doubleclick)\./, async (route) => {
    asked.push(route.request().url());
    await route.fulfill({ contentType: "application/javascript", body: "/* e2e */" });
  });
  return asked;
}

type Layer = unknown[][];
const dataLayer = (page: Page): Promise<Layer> =>
  page.evaluate(() =>
    ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).map((entry) =>
      Array.from(entry),
    ),
  );
const eventsOf = (layer: Layer, name: string) =>
  layer.filter((entry) => entry[0] === "event" && entry[1] === name);

const googleScripts = (page: Page) => page.locator("script[data-consent-script]");
const banner = (page: Page) => page.locator("[data-consent-banner]");

async function ldProducts(page: Page): Promise<Record<string, unknown>[]> {
  const texts = await page.locator('script[type="application/ld+json"]').allTextContents();
  return texts
    .flatMap((text) => {
      const parsed: unknown = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : [parsed];
    })
    .filter((item): item is Record<string, unknown> => item?.["@type"] === "Product");
}

// ---------------------------------------------------------------- feed

test("feed: XML valid, un rând pe produs cu SKU, EAN și preț, fără cookie-uri; fără ciorne", async ({
  page,
  request,
}) => {
  const response = await request.get("/feed/google.xml");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/xml");
  expect(response.headers()["set-cookie"]).toBeUndefined();
  const xml = await response.text();
  // aceeași analiză ca în browser: un feed nevalid ar arăta un element <parsererror>
  const parsed = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    return {
      error: doc.getElementsByTagName("parsererror").length,
      items: doc.getElementsByTagName("item").length,
    };
  }, xml);
  expect(parsed.error).toBe(0);
  expect(parsed.items).toBeGreaterThan(0);
  expect(xml).toContain(`<g:id>${main.sku}</g:id>`);
  expect(xml).toContain("<g:condition>new</g:condition>");
  expect(xml).toContain("<g:availability>in_stock</g:availability>");
  expect(xml).not.toContain(draft.sku);
  // niciun preț de achiziție sau câmp intern
  expect(xml).not.toMatch(/costPrice|cost_price|<g:cost/i);
});

test("feed: prețul din feed e prețul de pe pagina produsului", async ({ page, request }) => {
  await page.goto(`/produs/${main.slug}`);
  const onPage = money(await page.locator("[data-price]").innerText());
  const xml = await (await request.get("/feed/google.xml")).text();
  const row = new RegExp(`<g:id>${main.sku}</g:id>[\\s\\S]*?<g:price>([0-9.]+) RON</g:price>`).exec(
    xml,
  );
  expect(row, "rândul produsului în feed").not.toBeNull();
  expect(row?.[1]).toBe(onPage);
  expect(onPage).toBe("300.00");
});

test("admin: «Feed Merchant» arată adresa, cifrele și previzualizarea", async ({ page }) => {
  await login(page, manager, "/admin/marketing/feed-merchant");
  await expect(page.getByRole("heading", { name: "Feed Merchant" })).toBeVisible();
  await expect(page.locator("[data-feed-url]")).toContainText("/feed/google.xml");
  await expect(page.locator("[data-feed-figures]")).toBeVisible();
  await expect(page.locator("[data-feed-preview]")).toContainText(main.sku);
});

test("fără EAN produsul rămâne în feed cu identifier_exists=no, iar «Avertizări» îl arată cu legătură", async ({
  page,
  request,
}) => {
  const noEan = await seedE2eCartProduct(tag, "fara-ean", { price: 15_000 });
  await makeE2eFeedEligible(noEan, tag, null);
  await login(page, manager, "/admin/marketing/feed-merchant");
  await page.locator("[data-feed-refresh]").click();
  await expect(page.getByText("Feed-ul a fost regenerat.")).toBeVisible();
  const note = page.locator('[data-feed-barcode="no_gtin"]');
  await expect(note).toContainText("fără cod de bare");
  await note.getByRole("link", { name: "Vezi produsele" }).click();
  const row = page.locator('[data-feed-warning="no_gtin"]').filter({ hasText: `fara-ean ${tag}` });
  await expect(row.getByRole("link")).toHaveAttribute("href", `/admin/produse/${noEan.productId}`);

  const xml = await (await request.get("/feed/google.xml")).text();
  const item = xml.split("<item>").find((part) => part.includes(`/produs/${noEan.slug}<`)) ?? "";
  expect(item).toContain("<g:identifier_exists>no</g:identifier_exists>");
  expect(item).not.toContain("<g:gtin");
});

test("un produs cu preț peste plafon iese din feed și apare în «Excluse», cu alertă", async ({
  page,
  request,
}) => {
  await changeE2eCartProduct(pricey, { price: 6_000_000 });
  await login(page, manager, "/admin/marketing/feed-merchant");
  await page.locator("[data-feed-refresh]").click();
  await expect(page.getByText("Feed-ul a fost regenerat.")).toBeVisible();
  await expect(page.locator("[data-feed-over-cap]")).toBeVisible();
  const xml = await (await request.get("/feed/google.xml")).text();
  expect(xml).not.toContain(pricey.sku);
  expect(xml).toContain(main.sku);
  await page.goto("/admin/marketing/feed-merchant/excluse?motiv=over_cap");
  const row = page.locator('[data-feed-excluded="over_cap"]', { hasText: pricey.title });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Peste plafon");
  // revenit sub plafon, produsul se întoarce în feed după regenerare
  await changeE2eCartProduct(pricey, { price: 30_000 });
  await page.goto("/admin/marketing/feed-merchant");
  await page.locator("[data-feed-refresh]").click();
  await expect(page.getByText("Feed-ul a fost regenerat.")).toBeVisible();
  expect(await (await request.get("/feed/google.xml")).text()).toContain(pricey.sku);
});

test("corespondența categoriei cu categoria Google ajunge în feed", async ({ page, request }) => {
  await login(page, manager, "/admin/marketing/feed-merchant/categorii");
  const field = page.getByLabel(`Categoria Google pentru E2E Categorie ${tag}`);
  await field.fill("632");
  await field.locator("xpath=ancestor::form").getByRole("button", { name: "Salvează" }).click();
  await expect(page.getByText("Salvat", { exact: true })).toBeVisible();
  await page.goto("/admin/marketing/feed-merchant");
  await page.locator("[data-feed-refresh]").click();
  await expect(page.getByText("Feed-ul a fost regenerat.")).toBeVisible();
  const xml = await (await request.get("/feed/google.xml")).text();
  expect(xml).toMatch(
    new RegExp(
      `<g:id>${main.sku}</g:id>[\\s\\S]*?<g:google_product_category>632</g:google_product_category>`,
    ),
  );
});

test("cu flag-ul oprit, feed-ul și ecranul dau 404", async ({ page, request }) => {
  await setE2eFeatureFlag("merchantFeed", false);
  expect((await request.get("/feed/google.xml")).status()).toBe(404);
  await login(page, manager, "/admin");
  await expect(page.getByRole("link", { name: "Feed Merchant", exact: true })).toHaveCount(0);
  const response = await page.goto("/admin/marketing/feed-merchant");
  expect(response?.status()).toBe(404);
  await setE2eFeatureFlag("merchantFeed", true);
});

// ---------------------------------------------------------------- sitemap și date structurate

test("sitemap: produsul activ apare, ciorna nu", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  expect(xml).toContain(`/produs/${main.slug}`);
  expect(xml).not.toContain(`/produs/${draft.slug}`);
  expect(xml).not.toContain("priority");
});

test("pagina produsului cu o recenzie aprobată are AggregateRating, Review și politica de retur", async ({
  page,
}) => {
  await page.goto(`/produs/${rated.slug}`);
  const [product] = await ldProducts(page);
  expect(product?.["aggregateRating"]).toMatchObject({
    "@type": "AggregateRating",
    ratingValue: 5,
    reviewCount: 1,
  });
  const reviews = product?.["review"] as { author: { name: string }; reviewBody: string }[];
  expect(reviews).toHaveLength(1);
  expect(reviews[0]?.author.name).toBe("Maria P.");
  expect(reviews[0]?.reviewBody).toContain(`Marcaj ${tag}`);
  expect(JSON.stringify(product)).not.toContain(warehouse.email);
  expect(
    (product?.["offers"] as Record<string, unknown>)?.["hasMerchantReturnPolicy"],
  ).toMatchObject({
    "@type": "MerchantReturnPolicy",
  });
  // recenzia din datele structurate e și în pagină
  await expect(page.locator("main")).toContainText(`Marcaj ${tag}`);
});

test("cu flag-ul recenziilor oprit, pagina produsului nu are nicio dată de rating", async ({
  page,
}) => {
  await setE2eFeatureFlag("reviews", false);
  await page.goto(`/produs/${ratedOff.slug}`);
  const [product] = await ldProducts(page);
  expect(product).toBeDefined();
  expect(product).not.toHaveProperty("aggregateRating");
  expect(product).not.toHaveProperty("review");
  await expect(page.locator("main")).not.toContainText(`Marcaj ${tag}-b`);
  await setE2eFeatureFlag("reviews", true);
});

// ---------------------------------------------------------------- GA4

test("GA4: înainte de acord nu există script, cookie sau cerere către Google", async ({
  browser,
  request,
}) => {
  const context = await browser.newContext();
  const asked = await blockGoogle(context);
  const page = await context.newPage();
  await page.goto("/");
  await expect(banner(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  const html = await (await request.get("/")).text();
  // nicio etichetă <script> Google: adresa poate apărea doar ca text în datele paginii, pentru poarta consimțământului
  expect(html).not.toMatch(/<script[^>]*(googletagmanager|G-E2EABC1234)/i);
  expect(await googleScripts(page).count()).toBe(0);
  expect(asked).toEqual([]);
  expect((await context.cookies()).filter((cookie) => cookie.name.startsWith("_ga"))).toEqual([]);
  expect(eventsOf(await dataLayer(page), "page_view")).toEqual([]);
  await page.goto(`/produs/${main.slug}`);
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
  expect(eventsOf(await dataLayer(page), "view_item")).toEqual([]);
  await context.close();
});

test("GA4: după «Acceptă tot» pornește scriptul, cu semnalele Consent Mode înainte; page_view și view_item fără date personale", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const asked = await blockGoogle(context);
  const page = await context.newPage();
  await page.goto("/");
  await banner(page).getByRole("button", { name: "Acceptă tot", exact: true }).click();
  await expect(page.locator('script[data-consent-script="ga4-library"]')).toHaveCount(1);
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  expect(asked[0]).toContain(`id=${MEASUREMENT_ID}`);
  await expect
    .poll(async () => eventsOf(await dataLayer(page), "page_view").length, { timeout: 15_000 })
    .toBeGreaterThan(0);
  const layer = await dataLayer(page);
  const consent = layer.filter((entry) => entry[0] === "consent");
  expect(consent[0]?.[1]).toBe("default");
  expect(consent[0]?.[2]).toMatchObject({ analytics_storage: "denied", ad_storage: "denied" });
  expect(consent.some((entry) => entry[1] === "update")).toBe(true);
  const view = eventsOf(layer, "page_view")[0]?.[2] as Record<string, string>;
  expect(view["page_location"]).toBe(new URL(page.url()).origin + "/");

  await page.goto(`/produs/${main.slug}?utm=ion.popescu@exemplu.test`);
  await expect
    .poll(async () => eventsOf(await dataLayer(page), "view_item").length, { timeout: 15_000 })
    .toBe(1);
  const item = eventsOf(await dataLayer(page), "view_item")[0]?.[2] as {
    currency: string;
    value: number;
    items: { item_id: string; price: number }[];
    page_location: string;
  };
  expect(item.currency).toBe("RON");
  expect(item.value).toBe(300);
  expect(item.items[0]).toMatchObject({ item_id: main.sku, price: 300 });
  // adresa trimisă nu poartă interogarea (aici, un email scris de vizitator)
  expect(item.page_location).toBe(`${new URL(page.url()).origin}/produs/${main.slug}`);
  expect(JSON.stringify(await dataLayer(page))).not.toContain("exemplu.test");
  await context.close();
});

test("GA4: după retragerea acordului scriptul dispare și nu mai pleacă evenimente", async ({
  browser,
}) => {
  const context = await browser.newContext();
  await blockGoogle(context);
  const page = await context.newPage();
  await page.goto("/");
  await banner(page).getByRole("button", { name: "Acceptă tot", exact: true }).click();
  await expect(page.locator('script[data-consent-script="ga4-library"]')).toHaveCount(1);
  await page
    .getByRole("contentinfo")
    .getByRole("button", { name: "Setările cookie-urilor" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Preferințele pentru cookie-uri" });
  await dialog.getByRole("checkbox", { name: /Statistici/ }).uncheck();
  await dialog.getByRole("checkbox", { name: /Marketing/ }).uncheck();
  await dialog.getByRole("button", { name: "Salvează alegerea" }).click();
  await expect(googleScripts(page)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await page.goto(`/produs/${main.slug}`);
  await page.waitForLoadState("networkidle");
  expect(await googleScripts(page).count()).toBe(0);
  const layer = await dataLayer(page);
  expect(layer.filter((entry) => entry[0] === "event")).toEqual([]);
  expect((await context.cookies()).filter((cookie) => cookie.name.startsWith("_ga"))).toEqual([]);
  await context.close();
});

test("GA4: în administrare nu se încarcă nimic, nici cu acordul dat", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext();
  await context.addCookies([{ name: "ecom_consent", value: "v1.a1.m0", url: baseURL as string }]);
  const asked = await blockGoogle(context);
  const page = await context.newPage();
  await login(page, manager, "/admin/marketing/analytics");
  await expect(page.getByRole("heading", { name: "Analytics", exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  // adresa poate apărea ca text în datele paginii (pagina 404 a vitrinei are propria poartă de consimțământ), dar nu ca etichetă
  expect(await page.content()).not.toMatch(/<script[^>]*googletagmanager/i);
  expect(await googleScripts(page).count()).toBe(0);
  expect(asked).toEqual([]);
  expect(eventsOf(await dataLayer(page), "page_view")).toEqual([]);
  await context.close();
});

test("admin: ID-ul de măsurare se validează cu mesaj propriu și se salvează", async ({ page }) => {
  await login(page, manager, "/admin/marketing/analytics");
  const field = page.getByLabel("ID de măsurare");
  await field.fill("UA-12345-1");
  await page.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(page.getByText("ID-ul trebuie să aibă forma G-XXXXXXXXXX")).toBeVisible();
  await field.fill(MEASUREMENT_ID);
  await page.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(page.getByText("Setarea a fost salvată.")).toBeVisible();
  await expect(page.locator("[data-analytics-state]")).toContainText("Pornit");
});

test("o comandă plasată trimite UN purchase, cu numărul comenzii, fără date personale; reîncărcarea nu îl retrimite", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext();
  await context.addCookies([{ name: "ecom_consent", value: "v1.a1.m0", url: baseURL as string }]);
  await blockGoogle(context);
  const page = await context.newPage();
  await addToCart(page, main);
  await toPayment(page, ORDER_EMAIL);
  await step(page, "payment").locator('[data-method="cod"] input').check();
  await page.locator('[data-continue="payment"]').click();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-checkout-submit]").click();
  await expect(page.locator("[data-order-confirmation]")).toBeVisible();
  const number = /E2E-\d{6}/.exec(await page.locator("[data-order-number]").innerText())?.[0] ?? "";
  expect(number).not.toBe("");

  await expect
    .poll(async () => eventsOf(await dataLayer(page), "purchase").length, { timeout: 15_000 })
    .toBe(1);
  const purchase = eventsOf(await dataLayer(page), "purchase")[0]?.[2] as {
    transaction_id: string;
    value: number;
    currency: string;
    items: { item_id: string }[];
  };
  expect(purchase.transaction_id).toBe(number);
  expect(purchase.currency).toBe("RON");
  expect(purchase.value).toBeGreaterThanOrEqual(300);
  expect(purchase.items.map((item) => item.item_id)).toContain(main.sku);
  const text = JSON.stringify(await dataLayer(page));
  for (const forbidden of [
    ORDER_EMAIL,
    "e2e-comanda.invalid",
    "0722",
    "Ion Popescu",
    "Str. Exemplu",
  ]) {
    expect(text, forbidden).not.toContain(forbidden);
  }

  // reîncărcarea paginii (și o a doua filă) nu retrimit comanda
  await page.reload();
  await expect(page.locator("[data-order-confirmation]")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(eventsOf(await dataLayer(page), "purchase")).toEqual([]);
  const other = await context.newPage();
  await other.goto("/comanda/confirmare");
  await expect(other.locator("[data-order-confirmation]")).toBeVisible();
  await other.waitForLoadState("networkidle");
  expect(eventsOf(await dataLayer(other), "purchase")).toEqual([]);
  await context.close();
});

// ---------------------------------------------------------------- permisiuni și audit

test("un cont fără marketing.read nu vede «Feed Merchant», «Analytics» și «Audit SEO»; adresele dau «Acces interzis»", async ({
  page,
}) => {
  await login(page, warehouse, "/admin");
  for (const name of ["Feed Merchant", "Analytics", "Audit SEO"]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
  for (const path of [
    "/admin/marketing/feed-merchant",
    "/admin/marketing/analytics",
    "/admin/marketing/audit-seo",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/acces-interzis/);
  }
});

test("«Audit SEO» listează un produs creat în test fără descriere SEO, doar citire", async ({
  page,
}) => {
  await login(page, manager, "/admin/marketing/audit-seo?tip=no_seo_description");
  await expect(page.getByRole("heading", { name: "Audit SEO" })).toBeVisible();
  const row = page.locator('[data-audit-issue="no_seo_description"]', {
    hasText: `AAA Audit ${tag}`,
  });
  await expect(row).toBeVisible();
  await expect(row.getByRole("link", { name: `AAA Audit ${tag}` })).toHaveAttribute(
    "href",
    new RegExp(`/admin/produse/${bare.productId}$`),
  );
  await expect(page.locator('[data-audit-count="no_seo_description"]')).toBeVisible();
  // un produs cu titlu și descriere SEO nu apare la «fără descriere SEO»
  await expect(page.locator("main")).not.toContainText(main.title);
});
