import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  clearE2eSettings,
  placeE2eProductInCatalog,
  removeE2eCarts,
  removeE2eCatalogRefs,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  seedE2eCheckoutSettings,
  setE2eSettings,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { currentDocument, expectCachedPolicy, expectStrictPolicy, watchCsp } from "./support/csp";

/**
 * Antetele de securitate și politica de conținut (Faza 18a), pe build de producție, în browser, cu ascultarea încălcărilor.
 * Rulează în proiectul `chromium-orders` (un fișier pe rând): pune un produs primul pe pagina de start și scrie setările de
 * checkout, comune întregii aplicații.
 */
const tag = randomBytes(3).toString("hex");
const CHECKOUT_KEYS = ["checkout.anafTimeoutMs"];

test.describe.configure({ mode: "serial" });

let product: E2eCartProduct;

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

test.beforeAll(async ({ baseURL }) => {
  await seedE2eCheckoutSettings();
  await setE2eSettings({ "checkout.anafTimeoutMs": 500 });
  await seedE2eCatalogRefs(tag);
  product = await seedE2eCartProduct(tag, "antete", { price: 19_900 });
  await placeE2eProductInCatalog(product.productId, { sortOrder: -2_000, tag });
  await revalidateStorefront(baseURL as string);
});

test.afterAll(async () => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
  await removeE2eCatalogRefs();
  await clearE2eSettings(CHECKOUT_KEYS);
});

test("de la acasă prin produs, coș, finalizare și autentificare: fiecare pagină sensibilă se încarcă din nou, cu politica strictă", async ({
  context,
  page,
}) => {
  const watch = await watchCsp(context);

  // prima cerere după revalidare poate primi încă pagina veche
  await expect(async () => {
    await page.goto("/");
    await expect(page.locator(`main a[href="/produs/${product.slug}"]`).first()).toBeVisible({
      timeout: 1_000,
    });
  }).toPass({ timeout: 30_000 });
  expectCachedPolicy(currentDocument(watch).csp, "acasă");
  await page.locator(`main a[href="/produs/${product.slug}"]`).first().click();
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
