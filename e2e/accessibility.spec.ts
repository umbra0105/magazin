import { randomBytes } from "node:crypto";
import { expect, test, type Locator } from "@playwright/test";
import {
  removeE2eCarts,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eAccountOrder,
  seedE2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Accesibilitate (Faza 20b, docs/ACCESIBILITATE.md): păzește reparațiile auditului axe, fără axe în dependențele repo-ului.
 * Ținte de atingere de cel puțin 44 px pe telefon, numele accesibil care conține textul vizibil, regiunea de tabel derulabilă
 * accesibilă de la tastatură și un singur `<main>` pe pagină.
 */
const tag = randomBytes(3).toString("hex");

test.describe.configure({ timeout: 120_000 });

let owner: Account;
let client: Account;
let slug: string;

test.beforeAll(async ({ request, baseURL }) => {
  const base = baseURL as string;
  const product = await seedE2eCartProduct(tag, "acces", { price: 19_900 });
  slug = product.slug;
  client = await createAccount(request, base, "");
  owner = await createAccount(request, base, "owner");
  await seedE2eAccountOrder({
    tag,
    key: "acces",
    customerEmail: client.email,
    variantSku: product.sku,
    unitPriceMinor: 19_900,
    deliveredDaysAgo: 3,
  });
});

test.afterAll(async () => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
});

async function expectTouchTarget(target: Locator) {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  expect(box!.height, await target.innerText()).toBeGreaterThanOrEqual(44);
}

test.describe("vitrină, telefon", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("numele magazinului, firimiturile și «Setările cookie-urilor» au cel puțin 44 px înălțime", async ({
    page,
  }) => {
    await page.goto(`/produs/${slug}`);
    await page.locator("[data-consent-banner] [data-consent='reject']").click();
    await expectTouchTarget(page.locator("header a[href='/']").first());
    for (const link of await page.locator("nav ol a:visible").all()) await expectTouchTarget(link);
    await expectTouchTarget(page.getByRole("button", { name: "Setările cookie-urilor" }));
  });

  test("autentificare: «Ai uitat parola?» și numele magazinului au cel puțin 44 px", async ({
    page,
  }) => {
    await page.goto("/autentificare");
    await expectTouchTarget(page.getByRole("link", { name: "Ai uitat parola?" }));
    await expectTouchTarget(page.locator("a[href='/']").first());
  });
});

test.describe("contul clientului, telefon", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("legăturile spre comenzi au cel puțin 44 px înălțime", async ({ page }) => {
    await login(page, client, "/cont");
    await expectTouchTarget(page.getByRole("link", { name: /^Comanda / }).first());
    await expectTouchTarget(page.getByRole("link", { name: "Toate comenzile" }));
    await page.goto("/cont/comenzi");
    await expectTouchTarget(page.getByRole("link", { name: /^Comanda / }).first());
  });
});

test("Panou: numele accesibil al cardurilor de stoc și al meniului de cont conține textul vizibil", async ({
  page,
}) => {
  await login(page, owner, "/admin");
  await expect(page.getByRole("link", { name: /Stoc mic.*Vezi variantele/ }).first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Sincronizare SmartBill.*Vezi starea în pagina Stoc/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: `Meniul utilizatorului: ${owner.email}` }),
  ).toBeVisible();
});

test.describe("administrare, telefon", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("raportul: regiunea tabelului se poate derula de la tastatură", async ({ page }) => {
    await login(page, owner, "/admin/rapoarte/vanzari");
    const region = page.locator("[data-report-table]").getByRole("region");
    await expect(region).toBeVisible();
    await region.focus();
    await expect(region).toBeFocused();
  });
});

test("Setări: previzualizarea aspectului nu adaugă un al doilea <main>", async ({ page }) => {
  await login(page, owner, "/admin/setari/aspect");
  await expect(page.locator("[data-theme-preview]").first()).toBeAttached();
  await expect(page.locator("main")).toHaveCount(1);
});
