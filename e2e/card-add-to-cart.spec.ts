import { randomBytes } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  changeE2eCartProduct,
  clearE2eSettings,
  linkE2eProducts,
  placeE2eProductInCatalog,
  readE2eOrder,
  removeE2eCarts,
  removeE2eCatalogRefs,
  removeE2eCustomerGroups,
  removeE2eOrders,
  removeE2eProducts,
  removeE2eUnits,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  seedE2eCheckoutSettings,
  seedE2eCustomerGroup,
  seedE2eUnit,
  seedE2eVariants,
  setE2eEnergyClass,
  setE2eFeatureFlag,
  setE2eSettings,
  setE2eUserGroup,
  setE2eVariantCost,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { createAccount, login, step, toPayment, type Account } from "./support/card-flow";

/**
 * Butoanele de pe cardurile de produs (mini-faza `card-adauga-in-cos`), în build-ul de producție: «Adaugă în coș» pe pagina de
 * start și în liste (sertarul, contorul, cantitatea minimă, comanda dusă la capăt), «Alege opțiunile», produs indisponibil, prețul
 * clientului Partener (același pe card și în sertar, absent din HTML-ul din cache), tastatură, telefon și «Favorite» fără buton.
 * Rulează în proiectul `chromium-orders` (un fișier pe rând): schimbă stări comune (ordinea recomandată, flag-ul `wishlist`,
 * setările de checkout). Fiecare test are contextul lui, deci un coș propriu.
 */
const tag = randomBytes(3).toString("hex");
const unitCode = `e2e${tag}mp`;
const category = `/categorie/e2e-cat-${tag}`;
const CHECKOUT_KEYS = ["checkout.anafTimeoutMs"];

test.describe.configure({ mode: "serial" });

let simplu: E2eCartProduct; // 199,00 lei / buc, cu preț NIR 100,00 (partener: 135,52)
let pas: E2eCartProduct; // 123,45 lei / mp, cutie de 2,03 mp, minim 3 cutii
let variante: E2eCartProduct; // două variante
let epuizat: E2eCartProduct;
let partener: Account;

test.beforeAll(async ({ request, baseURL }) => {
  await seedE2eCheckoutSettings();
  await setE2eSettings({ "checkout.anafTimeoutMs": 500 });
  await seedE2eUnit({ code: unitCode, name: `Metru pătrat ${tag}`, symbol: "mp", decimals: 4 });
  await seedE2eCatalogRefs(tag);
  simplu = await seedE2eCartProduct(tag, "simplu", { price: 19_900 });
  pas = await seedE2eCartProduct(tag, "pas", {
    price: 12_345,
    unitCode,
    saleStep: 20_300,
    saleStepLabel: "cutie",
    minSteps: 3,
  });
  variante = await seedE2eCartProduct(tag, "variante", { price: 10_000 });
  await seedE2eVariants(variante.slug, [`${variante.sku}-B`]);
  epuizat = await seedE2eCartProduct(tag, "epuizat", { price: 4_500, stockStatus: "outofstock" });
  let order = -1_000;
  for (const product of [simplu, pas, variante, epuizat]) {
    await placeE2eProductInCatalog(product.productId, { sortOrder: order++, tag });
  }
  await linkE2eProducts(pas.productId, simplu.productId, "accessory");
  await setE2eEnergyClass(simplu.productId, "A");
  await setE2eVariantCost(simplu.sku, { minor: 10_000, day: "2030-01-01" });
  const group = await seedE2eCustomerGroup(tag, "partener", {
    name: `Partener ${tag}`,
    pricingType: "cost_plus",
    markupBps: 1200,
    earnsLoyaltyPoints: false,
  });
  partener = await createAccount(request, baseURL as string, "");
  await setE2eUserGroup(partener.email, group.id);
});

test.afterAll(async () => {
  await setE2eFeatureFlag("wishlist", false);
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
  await removeE2eCatalogRefs();
  await removeE2eUnits();
  await removeE2eCustomerGroups(tag);
  await clearE2eSettings(CHECKOUT_KEYS);
});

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

const cardOf = (page: Page, product: E2eCartProduct): Locator =>
  page.locator("article", { has: page.locator(`a[href="/produs/${product.slug}"]`) }).first();
const addButton = (page: Page, product: E2eCartProduct) =>
  cardOf(page, product).getByRole("button", { name: `Adaugă în coș: ${product.title}` });
const chooseLink = (page: Page, product: E2eCartProduct) =>
  cardOf(page, product).getByRole("link", { name: `Alege opțiunile: ${product.title}` });
const drawer = (page: Page) => page.locator("[data-cart-drawer]");
const lineOf = (page: Page, product: E2eCartProduct) =>
  drawer(page).locator(`[data-cart-line="${product.variantId}"]`);
const badge = (page: Page) => page.locator("[data-cart-badge]");

async function closeDrawer(page: Page) {
  await drawer(page).getByRole("button", { name: "Închide coșul" }).click();
  await expect(drawer(page)).toBeHidden();
}

/**
 * Lista vine din cache (60 s): produsele scrise direct în bază apar după regenerare. Se reîncarcă până apare cardul; e singura
 * așteptare legată de cache, iar după ea testul lucrează pe pagina deja încărcată.
 */
async function openList(page: Page, path: string, product: E2eCartProduct) {
  await expect(async () => {
    await page.goto(path);
    await expect(cardOf(page, product)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 150_000, intervals: [3_000] });
}

test("pagina de start: butonul stă sub preț; clic → sertarul cu produsul, contorul crește", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await openList(page, "/", simplu);
  await expect(badge(page)).toHaveCount(0);
  const card = cardOf(page, simplu);
  const price = await card.getByText("199,00").first().boundingBox();
  const button = await addButton(page, simplu).boundingBox();
  expect(button!.y).toBeGreaterThan(price!.y + price!.height);
  expect(button!.height).toBeGreaterThanOrEqual(44);

  await addButton(page, simplu).click();
  await expect(drawer(page)).toBeVisible();
  await expect(lineOf(page, simplu)).toContainText(simplu.title);
  await expect(lineOf(page, simplu).locator("[data-line-quantity]")).toHaveText("1 buc");
  await expect(lineOf(page, simplu).locator("[data-line-total]")).toContainText("199,00");
  await closeDrawer(page);
  await expect(badge(page)).toHaveText("1");
  // pagina a rămas lista: butonul nu a deschis produsul
  await expect(page).toHaveURL(/\/$/);

  // încă un clic: aceeași linie, cantitatea crește cu minimul
  await addButton(page, simplu).click();
  await expect(lineOf(page, simplu).locator("[data-line-quantity]")).toHaveText("2 buc");
  await closeDrawer(page);
  await expect(badge(page)).toHaveText("1");
});

test("magazinul: pasul de vânzare și minimul se respectă, apoi comanda se finalizează", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await openList(page, "/magazin", pas);
  await addButton(page, pas).click();
  await expect(lineOf(page, pas).locator("[data-line-quantity]")).toHaveText("6,09 mp");
  await expect(lineOf(page, pas).locator("[data-line-total]")).toContainText("751,81");
  await closeDrawer(page);
  await expect(badge(page)).toHaveText("1");
  await addButton(page, pas).click();
  await expect(lineOf(page, pas).locator("[data-line-quantity]")).toHaveText("12,18 mp");
  await closeDrawer(page);

  await addButton(page, simplu).click();
  await expect(lineOf(page, simplu).locator("[data-line-quantity]")).toHaveText("1 buc");
  await closeDrawer(page);
  await expect(badge(page)).toHaveText("2");

  await toPayment(page, `card-lista-${tag}${E2E_ORDER_EMAIL_DOMAIN}`);
  await step(page, "payment").locator('[data-method="cod"] input').check();
  await page.locator('[data-continue="payment"]').click();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-checkout-submit]").click();
  await expect(page).toHaveURL(/\/comanda\/confirmare$/);
  await expect(page.locator("[data-order-confirmation]")).toBeVisible();
  const number = /E2E-\d{6}/.exec(await page.locator("[data-order-number]").innerText())![0];
  const order = await readE2eOrder(number);
  const totals = Object.fromEntries(order!.lines.map((l) => [l.sku, l.lineTotalMinor]));
  // 6 cutii × 2,03 mp × 123,45 = 1.503,62 (o singură rotunjire pe linie); simplu: 199,00
  expect(totals).toEqual({ [pas.sku]: 150_362, [simplu.sku]: 19_900 });
});

test("categorie, marcă și căutare: aceleași trei situații peste tot", async ({ page }) => {
  test.setTimeout(240_000);
  for (const path of [category, `/brand/e2e-brand-${tag}`, `/cautare?q=${tag}`]) {
    await openList(page, path, simplu);
    await expect(addButton(page, simplu), path).toBeVisible();
    await expect(addButton(page, pas), path).toBeVisible();
    await expect(chooseLink(page, variante), path).toBeVisible();
    await expect(cardOf(page, variante).getByRole("button"), path).toHaveCount(0);
    const gone = cardOf(page, epuizat);
    await expect(gone, path).toContainText("Indisponibil");
    await expect(gone.getByRole("button"), path).toHaveCount(0);
    await expect(gone.locator("[data-card-choose]"), path).toHaveCount(0);
    await expect(gone.getByRole("link"), path).toHaveCount(1);
  }
});

test("«Alege opțiunile» duce pe pagina produsului și nu pune nimic în coș", async ({ page }) => {
  await openList(page, category, variante);
  await chooseLink(page, variante).click();
  await expect(page).toHaveURL(new RegExp(`/produs/${variante.slug}$`));
  await expect(page.getByRole("heading", { level: 1, name: variante.title })).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
});

test("titlul și butonul se apasă separat: titlul deschide produsul, tastatura trece de la titlu la buton", async ({
  page,
}) => {
  await openList(page, category, simplu);
  for (const [product, action] of [
    [simplu, addButton(page, simplu)],
    [variante, chooseLink(page, variante)],
  ] as const) {
    await cardOf(page, product).getByRole("heading").getByRole("link").focus();
    await page.keyboard.press("Tab");
    await expect(action).toBeFocused();
    expect(await action.evaluate((node) => getComputedStyle(node).boxShadow)).not.toBe("none");
  }
  // Enter pe buton adaugă în coș, fără navigare
  await addButton(page, simplu).focus();
  await page.keyboard.press("Enter");
  await expect(lineOf(page, simplu)).toBeVisible();
  await closeDrawer(page);
  await expect(page).toHaveURL(new RegExp(`${category}$`));
  // clic pe imaginea cardului (în afara butonului) deschide în continuare produsul
  await cardOf(page, simplu).getByRole("heading").getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/produs/${simplu.slug}$`));
});

test("al doilea clic cât se adaugă nu pune de două ori și nu deschide pagina produsului", async ({
  page,
}) => {
  await openList(page, category, simplu);
  await expect(badge(page)).toHaveCount(0);
  // acțiunile de server întârzie: al doilea clic cade sigur pe butonul dezactivat
  let delayed = 0;
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      delayed += 1;
      await new Promise((resolve) => setTimeout(resolve, 1_200));
    }
    await route.continue();
  });
  const button = addButton(page, simplu);
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.click(centre.x, centre.y);
  await expect(button).toBeDisabled();
  await page.mouse.click(centre.x, centre.y);
  await expect(lineOf(page, simplu).locator("[data-line-quantity]")).toHaveText("1 buc");
  await expect(page).toHaveURL(new RegExp(`${category}$`));
  expect(delayed).toBeGreaterThan(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.reload();
  await expect(badge(page)).toHaveText("1");
  await page.locator("[data-cart-button]").click();
  await expect(lineOf(page, simplu).locator("[data-line-quantity]")).toHaveText("1 buc");
});

test("refuzul de la «Adaugă în coș» se vede pe ecran, pe card și pe pagina produsului", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const scos = await seedE2eCartProduct(tag, "scos", { price: 5_000 });
  await placeE2eProductInCatalog(scos.productId, { sortOrder: -990, tag });
  await revalidateStorefront(baseURL as string);
  await openList(page, category, scos);
  // pagina din fața clientului spune «În stoc», iar stocul se termină între timp
  await changeE2eCartProduct(scos, { stockStatus: "outofstock" });
  await addButton(page, scos).click();
  const notice = page.locator("[data-cart-notice]");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("indisponibil");
  await expect(drawer(page)).toBeHidden();
  await notice.getByRole("button", { name: "Închide mesajul" }).click();
  await expect(notice).toHaveCount(0);

  await changeE2eCartProduct(scos, { stockStatus: "instock" });
  await revalidateStorefront(baseURL as string);
  const add = page
    .locator("[data-purchase-panel]")
    .getByRole("button", { name: "Adaugă în coș", exact: true })
    .first();
  await expect(async () => {
    await page.goto(`/produs/${scos.slug}`);
    await expect(add).toBeEnabled({ timeout: 2_000 });
  }).toPass({ timeout: 90_000, intervals: [3_000] });
  await changeE2eCartProduct(scos, { stockStatus: "outofstock" });
  await add.click();
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("indisponibil");
});

test("pe pagina coșului, produsele sugerate au butonul; adăugarea actualizează coșul", async ({
  page,
}) => {
  await openList(page, "/magazin", simplu);
  await expect(async () => {
    await page.goto("/cos");
    await expect(page.locator("main article").first()).toBeVisible({ timeout: 2_000 });
    await expect(addButton(page, simplu)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 90_000, intervals: [3_000] });
  await expect(page.locator("[data-cart-empty]")).toBeVisible();
  await addButton(page, simplu).click();
  await expect(drawer(page).locator("[data-cart-line]")).toHaveCount(1);
  await closeDrawer(page);
  await expect(
    page.locator(`[data-cart-panel='page'] [data-cart-line="${simplu.variantId}"]`),
  ).toBeVisible();
});

test("clientul Partener: prețul din sertar e cel de pe card, iar HTML-ul din cache are doar prețul public", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await login(page, partener, "/cont");
  await openList(page, category, simplu);
  const card = cardOf(page, simplu);
  await expect(card).toContainText("135,52");
  await expect(card.locator("[data-group-badge]")).toContainText("Preț partener");
  await addButton(page, simplu).click();
  await expect(lineOf(page, simplu).locator("[data-line-total]")).toContainText("135,52");
  await expect(drawer(page).locator("[data-cart-total]")).toContainText("135,52");

  // HTML-ul de pe server, cerut CU sesiunea partenerului: aceleași pagini, cu prețul public și fără urme de grup sau cost
  for (const path of ["/", category, `/produs/${pas.slug}`]) {
    const response = await page.request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    expect(html, path).toContain(`Adaugă în coș: ${simplu.title}`);
    expect(html, path).toContain("199,00");
    expect(html, path).not.toContain("135,52");
    expect(html, path).not.toContain("Preț partener");
    expect(html, path).not.toMatch(/costPrice|costNet|markupBps/);
  }
  // pagina de start și cea de produs rămân pagini din cache (ISR la 60 s), nu devin dinamice din cauza butonului
  for (const path of ["/", `/produs/${pas.slug}`]) {
    await page.request.get(path);
    const headers = (await page.request.get(path)).headers();
    expect(headers["cache-control"], path).toContain("s-maxage=60");
    expect(headers["x-nextjs-cache"], path).toMatch(/HIT|STALE/);
  }
});

test("telefon (390 px): butonul se vede, are cel puțin 44 px, nu iese din card și nu e acoperit", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await openList(page, category, simplu);

  const check = async (action: Locator, card: Locator, name: string) => {
    await action.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await expect(action, name).toBeVisible();
    const box = (await action.boundingBox())!;
    const frame = (await card.boundingBox())!;
    expect(box.height, name).toBeGreaterThanOrEqual(44);
    expect(box.x, name).toBeGreaterThanOrEqual(frame.x);
    expect(box.x + box.width, name).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
    expect(box.y + box.height, name).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
    // nimic deasupra lui (legătura cardului, bara lipicioasă, antetul)
    const onTop = await action.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return hit !== null && node.contains(hit);
    });
    expect(onTop, `${name}: butonul e deasupra`).toBe(true);
    // textul încape în buton
    expect(
      await action.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
      `${name}: textul încape`,
    ).toBe(true);
  };
  await check(addButton(page, simplu), cardOf(page, simplu), "adaugă");
  await check(chooseLink(page, variante), cardOf(page, variante), "alege");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);

  // pe pagina de produs, cu bara lipicioasă afișată, butonul de pe cardul asociat rămâne apăsabil
  await page.goto(`/produs/${pas.slug}`);
  const related = addButton(page, simplu);
  await related.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await expect(page.locator("[data-sticky-bar]")).toBeVisible();
  await check(related, cardOf(page, simplu), "asociat");
  await related.tap();
  await expect(lineOf(page, simplu)).toBeVisible();
  await context.close();
});

/** Clic adevărat de mouse în mijlocul elementului: ajunge la ce e deasupra acolo, ca la un cumpărător. */
async function clickCentre(page: Page, target: Locator) {
  await target.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const box = (await target.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** Funcția «favorite» (`wishlist`) PORNITĂ: butonul «inimă» pe cardurile din liste și pagina «Favorite». */
test.describe("cu funcția «favorite» pornită", () => {
  let client: Account;

  test.beforeAll(async ({ request, baseURL }) => {
    await setE2eFeatureFlag("wishlist", true);
    // cadrul vitrinei e în cache 5 minute: aceeași invalidare semnată pe care o folosește workerul
    await revalidateStorefront(baseURL as string);
    client = await createAccount(request, baseURL as string, "");
  });

  test.afterAll(async ({ baseURL }) => {
    await setE2eFeatureFlag("wishlist", false);
    await revalidateStorefront(baseURL as string);
  });

  test("în listă: inima adaugă la favorite fără să deschidă produsul; ea și «Adaugă în coș» merg separat", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await login(page, client, "/cont");
    await openList(page, category, simplu);
    const heart = cardOf(page, simplu).locator("[data-wishlist-button]");
    // inima își află starea după încărcare: se așteaptă răspunsul, altfel `aria-pressed` e doar valoarea de pornire
    await expect(async () => {
      const state = page.waitForResponse(
        (response) => response.url().includes("/api/account/wishlist-state"),
        { timeout: 5_000 },
      );
      await page.reload();
      await state;
      await expect(heart).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 90_000, intervals: [3_000] });
    await expect(heart).toHaveAttribute("aria-pressed", "false");

    await heart.click({ timeout: 10_000 });
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(new RegExp(`${category}$`));
    // inima nu pune nimic în coș
    await expect(badge(page)).toHaveCount(0);
    await expect(drawer(page)).toBeHidden();

    await addButton(page, simplu).click();
    await expect(lineOf(page, simplu).locator("[data-line-quantity]")).toHaveText("1 buc");
    await closeDrawer(page);
    await expect(badge(page)).toHaveText("1");
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(new RegExp(`${category}$`));

    // produsul a ajuns în «Favorite»
    await page.goto("/cont/favorite");
    await expect(page.locator("[data-favorites] article", { hasText: simplu.title })).toBeVisible();
  });

  test("imaginea, titlul și eticheta energetică deschid produsul, în listă și în «Favorite»", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await login(page, client, "/cont");
    await page.goto("/cont/favorite");
    const product = new RegExp(`/produs/${simplu.slug}$`);
    for (const path of [category, "/cont/favorite"]) {
      const card = () => page.locator("article", { hasText: simplu.title }).first();
      const open = async () => {
        if (path === category) await openList(page, path, simplu);
        else await page.goto(path);
      };
      const targets: [string, () => Locator][] = [
        ["imaginea", () => card().locator("> div").first()],
        ["titlul", () => card().getByRole("heading").getByRole("link")],
        ["eticheta energetică", () => card().locator("[data-energy]")],
      ];
      for (const [name, target] of targets) {
        await open();
        await expect(target(), `${path}: ${name}`).toBeVisible();
        await clickCentre(page, target());
        await expect(page, `${path}: ${name}`).toHaveURL(product);
      }
      // pe card eticheta nu primește mouse-ul, deci tooltipul ei nu apare
      await open();
      const tooltip = await card()
        .locator("[data-energy]")
        .evaluate((node) => {
          node.scrollIntoView({ block: "center" });
          const rect = node.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return hit?.closest("[title]")?.getAttribute("title") ?? null;
        });
      expect(tooltip, path).toBeNull();
    }
    // tooltipul rămâne pe pagina produsului
    await page.goto(`/produs/${simplu.slug}`);
    await expect(page.locator("main [data-energy]").first()).toHaveAttribute(
      "title",
      "Clasa energetică A",
    );
  });

  test("«Favorite»: cardurile nu au buton de coș, iar inima scoate produsul fără să deschidă pagina", async ({
    page,
  }) => {
    await login(page, client, "/cont/favorite");
    const card = page.locator("[data-favorites] article", { hasText: simplu.title });
    await expect(card).toBeVisible();
    await expect(
      card.locator("[data-quick-add], [data-card-choose], [data-card-footer]"),
    ).toHaveCount(0);
    const heart = card.locator("[data-wishlist-button]");
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    await heart.click({ timeout: 10_000 });
    // scos din favorite: lista rămâne goală (stare care apare doar după apăsare), fără navigare la produs
    await expect(page.locator("[data-favorites-empty]")).toBeVisible();
    await expect(page).toHaveURL(/\/cont\/favorite$/);
  });
});
