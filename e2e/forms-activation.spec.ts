import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eRateLimits,
  clearE2eSettings,
  placeE2eProductInCatalog,
  removeE2eCarts,
  removeE2eCatalogRefs,
  removeE2eDemoPayments,
  removeE2eDemoProvider,
  removeE2eOrders,
  removeE2eProducts,
  removeE2eUserCart,
  seedE2eAccountOrder,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  seedE2eCheckoutSettings,
  seedE2eDemoPayments,
  seedE2eStaleOffer,
  setE2eFeatureFlag,
  setE2eSettings,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import {
  addToCart,
  createAccount,
  demoScenario,
  login,
  paymentState,
  placeWithCard,
  type Account,
} from "./support/card-flow";
import { waitForEmail } from "./support/mailpit";

/**
 * Formularele paginilor încărcate din nou (Faza 18a), pe build de producție, cu JavaScript-ul ȚINUT PE LOC: până când pagina
 * devine activă, niciun câmp și niciun buton din afara antetului nu primește interacțiune (și se vede că e inactiv), iar ce
 * acceptă pagina nu se pierde. Fără blocare, ce se scrie în acel interval dispare, un clic nu face nimic, iar un formular
 * fără `method` se trimite nativ, cu datele în adresă.
 * Rulează în proiectul `chromium-orders`: pornește flag-uri comune (`reviews`, `wishlist`, `newsletter`) și plasează comenzi.
 */
const tag = randomBytes(3).toString("hex");
const EMAIL = `activare-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const SETTING_KEYS = ["checkout.anafTimeoutMs"];
const FLAGS = ["reviews", "wishlist", "newsletter"];

test.describe.configure({ timeout: 150_000 });

let product: E2eCartProduct;
let buyer: Account;
let orderId = "";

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
  await clearE2eRateLimits();
  await seedE2eCheckoutSettings();
  await setE2eSettings({ "checkout.anafTimeoutMs": 500 });
  for (const flag of FLAGS) await setE2eFeatureFlag(flag, true);
  await seedE2eCatalogRefs(tag);
  product = await seedE2eCartProduct(tag, "activare", { price: 19_900 });
  await placeE2eProductInCatalog(product.productId, { sortOrder: -2_000, tag });
  await revalidateStorefront(baseURL as string);
  buyer = await createAccount(request, baseURL as string, "");
  const order = await seedE2eAccountOrder({
    tag,
    key: "act",
    customerEmail: buyer.email,
    variantSku: product.sku,
    unitPriceMinor: 19_900,
    deliveredDaysAgo: 2,
  });
  orderId = order.orderId;
  await seedE2eDemoPayments();
});

test.beforeEach(async () => {
  await clearE2eRateLimits();
});

test.afterAll(async () => {
  await removeE2eDemoPayments({ tag });
  await removeE2eDemoProvider();
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  if (buyer) await removeE2eUserCart(buyer.email);
  await removeE2eProducts();
  await removeE2eCatalogRefs();
  for (const flag of FLAGS) await setE2eFeatureFlag(flag, false);
  await clearE2eSettings(SETTING_KEYS);
});

const SCRIPTS = /\/_next\/static\/.*\.js/;

/** Ține pe loc JavaScript-ul paginilor cerute de acum; întoarce funcția care îl lasă să treacă. */
async function holdScripts(page: Page): Promise<() => Promise<void>> {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  await page.route(SCRIPTS, async (route) => {
    await gate;
    await route.continue();
  });
  return async () => {
    open();
    await page.waitForLoadState("networkidle");
    await page.unroute(SCRIPTS);
    // fără blocare nu există un semn de activare: se lasă hidratarea și efectele de la montare să treacă
    await page.waitForTimeout(700);
  };
}

const CONTROLS = "input:not([type=hidden]), select, textarea, button";

/** Câmpurile și butoanele vizibile din afara antetului: cele active și cele inactive care arată ca unele active. */
function inspectControls(page: Page) {
  return page.evaluate((selector) => {
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}[${el.getAttribute("name") ?? el.getAttribute("type") ?? ""}] ${(el.textContent ?? "").trim().slice(0, 30)}`;
    const opacity = (el: Element | null): number =>
      el ? Number(getComputedStyle(el).opacity) * opacity(el.parentElement) : 1;
    // un buton `popovertarget` îl execută browserul, fără scripturi (dovedit în «garantie-legala»): nu are ce aștepta
    const controls = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(
      (el) =>
        el.checkVisibility() &&
        !el.closest("header, [data-consent-settings]") &&
        !el.matches("button[popovertarget]"),
    );
    return {
      enabled: controls.filter((el) => !el.matches(":disabled")).map(name),
      lookingActive: controls
        .filter((el) => el.matches(":disabled") && opacity(el) > 0.9)
        .map(name),
    };
  }, CONTROLS);
}

const TEXT_FIELDS = [
  "input:not([type])",
  "input[type=text]",
  "input[type=email]",
  "input[type=password]",
  "input[type=tel]",
  "input[type=search]",
  "textarea",
].join(", ");

/** Încearcă să scrie, de la tastatură, în fiecare câmp de text din afara antetului; întoarce ce a rămas în fiecare. */
async function typeIntoFields(page: Page): Promise<string[]> {
  const count = await page.evaluate((selector) => {
    const fields = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(
      (el) => el.checkVisibility() && !el.closest("header"),
    );
    fields.forEach((el, index) => el.setAttribute("data-probe", String(index)));
    return fields.length;
  }, TEXT_FIELDS);
  for (let index = 0; index < count; index++) {
    await page.locator(`[data-probe="${index}"]`).click({ force: true });
    await page.keyboard.type("77");
  }
  return fieldValues(page, count);
}

const fieldValues = (page: Page, count: number): Promise<string[]> =>
  page.evaluate(
    (total) =>
      Array.from({ length: total }, (_, index) => {
        const el = document.querySelector<HTMLInputElement>(`[data-probe="${index}"]`);
        return el ? el.value : "(câmpul a dispărut)";
      }),
    count,
  );

/**
 * Deschide `path` cu JavaScript-ul ținut pe loc, verifică blocarea, apoi îl eliberează. `ready` e un element care există în
 * HTML-ul venit de la server.
 */
async function expectLockedUntilActive(page: Page, path: string, ready: string): Promise<void> {
  const release = await holdScripts(page);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator(ready).first()).toBeVisible();
  const { enabled, lookingActive } = await inspectControls(page);
  expect.soft(enabled, `${path}: active înainte de activare`).toEqual([]);
  expect.soft(lookingActive, `${path}: inactive, dar fără stare vizibilă`).toEqual([]);
  const typed = await typeIntoFields(page);
  await release();
  expect
    .soft(await fieldValues(page, typed.length), `${path}: ce s-a scris s-a schimbat`)
    .toEqual(typed);
}

/** După activare pagina răspunde: elementul e activ și nu a rămas nimic blocat. */
async function expectActive(page: Page, control: string): Promise<void> {
  await expect(page.locator(control).first()).toBeEnabled();
  await expect(page.locator("[data-activating]")).toHaveCount(0);
}

async function check(page: Page, path: string, control: string): Promise<void> {
  await expectLockedUntilActive(page, path, control);
  await expectActive(page, control);
}

test("autentificare", async ({ page }) => {
  await check(page, "/autentificare", "input[name=email]");
});

test("înregistrare", async ({ page }) => {
  await check(page, "/inregistrare", "input[name=name]");
});

test("recuperarea parolei", async ({ page }) => {
  await check(page, "/recuperare-parola", "input[name=email]");
});

test("resetarea parolei și verificarea emailului: formularul apare abia după activare", async ({
  page,
}) => {
  for (const path of [
    "/resetare-parola#token=jeton-de-proba-activare",
    "/verificare-email#token=jeton-de-proba-activare",
  ]) {
    const release = await holdScripts(page);
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.locator("main [role=status]").first()).toBeVisible();
    expect((await inspectControls(page)).enabled, path).toEqual([]);
    await release();
    await expectActive(page, "main button");
  }
});

test("urmărirea comenzii și newsletterul din subsol", async ({ page }) => {
  await check(page, "/comanda/urmarire", "[data-track-form] input[name=number]");
});

test("un clic înainte de activare nu trimite nimic în adresă (urmărire și newsletter)", async ({
  page,
}) => {
  for (const form of ["[data-track-form]", "[data-newsletter-form]"]) {
    const release = await holdScripts(page);
    await page.goto("/comanda/urmarire", { waitUntil: "domcontentloaded" });
    await expect(page.locator(`${form} input`).first()).toBeVisible();
    await page.locator(`${form} input[name=email]`).click({ force: true });
    await page.keyboard.type("proba@example.test");
    await page.locator(`${form} button[type=submit]`).click({ force: true, noWaitAfter: true });
    await page.waitForTimeout(700);
    expect.soft(new URL(page.url()).search, `${form}: datele au ajuns în adresă`).toBe("");
    await release();
  }
});

test("«Anunță-mă când revine»: inactiv până la activare, iar datele nu ajung în adresă", async ({
  page,
}) => {
  const soldOut = await seedE2eCartProduct(tag, "epuizat", {
    price: 19_900,
    stockStatus: "outofstock",
  });
  const release = await holdScripts(page);
  await page.goto(`/produs/${soldOut.slug}`, { waitUntil: "domcontentloaded" });
  const form = page.locator("#anunta-ma");
  await expect(form.locator("input[name=email]")).toBeVisible();
  for (const control of ["input[name=email]", "input[name=consent]", "button[type=submit]"]) {
    await expect.soft(form.locator(control)).toBeDisabled();
  }
  await form.locator("input[name=email]").click({ force: true });
  await page.keyboard.type("proba@example.test");
  await form.locator("button[type=submit]").click({ force: true, noWaitAfter: true });
  await page.waitForTimeout(700);
  expect.soft(new URL(page.url()).search, "datele au ajuns în adresă").toBe("");
  await release();
  await expectActive(page, "#anunta-ma input[name=email]");
});

test("contact: inactiv până la activare, iar datele nu ajung în adresă", async ({ page }) => {
  const release = await holdScripts(page);
  await page.goto("/contact", { waitUntil: "domcontentloaded" });
  const form = page.locator("[data-contact-form]");
  await expect(form.locator("input[name=name]")).toBeVisible();
  const { enabled, lookingActive } = await inspectControls(page);
  expect.soft(enabled, "/contact: active înainte de activare").toEqual([]);
  expect.soft(lookingActive, "/contact: inactive, dar fără stare vizibilă").toEqual([]);
  await form.locator("input[name=email]").click({ force: true });
  await page.keyboard.type("proba@example.test");
  await form.locator("button[type=submit]").click({ force: true, noWaitAfter: true });
  await page.waitForTimeout(700);
  expect.soft(new URL(page.url()).search, "datele au ajuns în adresă").toBe("");
  await release();
  await expectActive(page, "[data-contact-form] input[name=name]");
});

test("căutarea din antet păstrează ce s-a scris înainte de activare", async ({ page }) => {
  const release = await holdScripts(page);
  await page.goto("/comanda/urmarire", { waitUntil: "domcontentloaded" });
  const search = page.locator("header input[name=q]:visible").first();
  await search.click();
  await page.keyboard.type("pompa");
  await release();
  await expect(search).toHaveValue("pompa");
});

test("coșul: recomandările de pe pagină și coșul desenat în browser", async ({ page }) => {
  await check(page, "/cos", "main h1");
  await addToCart(page, product);
  await check(page, "/cos", "main h1");
});

test("finalizarea comenzii: nimic din ce se scrie nu se pierde", async ({ page }) => {
  await addToCart(page, product);
  await check(page, "/checkout", '[data-step="contact"] input');
  const contact = page.locator('[data-step="contact"]');
  await contact.getByLabel("Adresa de email").fill(EMAIL);
  await contact.getByLabel("Telefon").fill("0722 123 456");
  await page.locator('[data-continue="contact"]').click();
  await expect(page.locator('[data-step="delivery"]').getByLabel("Nume și prenume")).toBeVisible();
});

test("plata ofertei", async ({ page }) => {
  const offer = await seedE2eStaleOffer(tag, product);
  await check(page, `/oferta/${offer.token}`, "[data-offer-pay] button[type=submit]");
});

test("plata cu cardul eșuată și plata prin link", async ({ page }) => {
  await addToCart(page, product);
  await placeWithCard(page, product, EMAIL);
  await demoScenario(page, "failed");
  await expect(paymentState(page)).toHaveAttribute("data-card-payment-state", "failed", {
    timeout: 30_000,
  });
  const statusPage = new URL(page.url()).pathname;
  await check(page, statusPage, "[data-retry-payment]");

  const email = await waitForEmail(EMAIL, { subject: /nu a reușit/i, timeoutMs: 120_000 });
  const link = /\/comanda\/plateste\/[A-Za-z0-9_-]{20,100}/.exec(email.text)![0];
  await check(page, link, "main button");
});

test("contul: date personale, parolă și ștergerea contului", async ({ page }) => {
  await login(page, buyer, "/cont");
  await check(page, "/cont/date-personale", "[data-profile-form] input");
});

test("contul: adrese, comandă și favorite", async ({ page }) => {
  await login(page, buyer, "/cont");
  await check(page, "/cont/adrese", "[data-address-add]");
  await check(page, `/cont/comenzi/${orderId}`, "main button:visible");
  await page.goto(`/produs/${product.slug}`);
  const favorite = page.locator("main [data-wishlist-button]").first();
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await check(page, "/cont/favorite", "[data-favorites] button");
});

test("recenzii: scrierea și lista din cont", async ({ page }) => {
  await login(page, buyer, "/cont");
  await check(page, `/cont/recenzii/nou?produs=${product.slug}`, "[data-review-form] button");
  await check(page, "/cont/recenzii", "main button:visible");
});

test("retururi: cererea și anularea ei", async ({ page }) => {
  await login(page, buyer, "/cont");
  await check(page, `/cont/retururi/nou?comanda=${orderId}`, "main input[type=checkbox]");
  const line = page.locator("[data-return-line]").first();
  await line.getByRole("checkbox").check();
  await line.getByLabel("Motivul").selectOption("defective");
  await page.locator("main form button[type=submit]").click();
  await page.locator("[data-return-confirm]").click();
  await expect(page).toHaveURL(/\/cont\/retururi\/(?!nou)[^/?]+$/);
  await check(page, new URL(page.url()).pathname, "main button:visible");
});
