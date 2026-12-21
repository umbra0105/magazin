import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  removeE2eCarts,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eAccountOrder,
  seedE2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * «Vânzări per grup» (Faza 20b): Managerul (`reports.read`) vede numărul comenzilor, nu și sumele; Contabilul și Owner-ul
 * (`reports.financial`) le văd. O comandă de probă face tabelul să apară; se șterge pe tag.
 */
const tag = randomBytes(3).toString("hex");
const PAGE = "/admin/clienti/vanzari";
const MONEY_COLUMNS = ["Valoare comenzi", "Avantaj acordat"];
const NOTICE = "Sumele cer permisiunea pentru rapoarte financiare.";

test.describe.configure({ mode: "serial", timeout: 120_000 });

let manager: Account;
let accountant: Account;
let owner: Account;

test.beforeAll(async ({ request, baseURL }) => {
  const base = baseURL as string;
  const product = await seedE2eCartProduct(tag, "grup", { price: 19_900 });
  const client = await createAccount(request, base, "");
  manager = await createAccount(request, base, "manager");
  accountant = await createAccount(request, base, "accountant");
  owner = await createAccount(request, base, "owner");
  await seedE2eAccountOrder({
    tag,
    key: "grup",
    customerEmail: client.email,
    variantSku: product.sku,
    unitPriceMinor: 19_900,
    deliveredDaysAgo: null,
  });
});

test.afterAll(async () => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
});

test("Managerul vede numerele, nu și sumele, și i se spune de ce", async ({ page }) => {
  await login(page, manager, PAGE);
  await expect(page.locator("[data-sales-total]")).toBeVisible();
  await expect(page.getByText(NOTICE)).toBeVisible();
  for (const name of MONEY_COLUMNS) {
    await expect(page.getByRole("columnheader", { name })).toHaveCount(0);
  }
  await expect(page.getByRole("columnheader", { name: "Comenzi" })).toHaveCount(1);
  await expect(page.getByRole("table")).not.toContainText("RON");
  // nici în răspunsul serverului (HTML și datele React), nu doar pe ecran
  expect(await page.content()).not.toMatch(/totalMinor|advantageMinor/);
});

for (const [label, account] of [
  ["Contabilul", () => accountant],
  ["Owner-ul", () => owner],
] as const) {
  test(`${label} vede sumele`, async ({ page }) => {
    await login(page, account(), PAGE);
    await expect(page.locator("[data-sales-total]")).toBeVisible();
    for (const name of MONEY_COLUMNS) {
      await expect(page.getByRole("columnheader", { name })).toHaveCount(1);
    }
    await expect(page.getByRole("table")).toContainText("RON");
    await expect(page.getByText(NOTICE)).toHaveCount(0);
  });
}
