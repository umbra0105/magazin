import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  clearE2eSetting,
  placeE2eProductInCatalog,
  readE2eAuditByEntity,
  readE2eSetting,
  removeE2eCatalogRefs,
  removeE2eProducts,
  restoreE2eCms,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  setE2eSetting,
  snapshotE2eCms,
  type E2eCartProduct,
  type E2eCmsSnapshot,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Extensiile și actualizările (Faza 19), pe build de producție, cu fixture-urile de probă din `test/fixtures`:
 *  - extensiile de comportament (folderul `extensions-runtime`, montat prin `EXTENSIONS_DIR`): una validă, una stricată;
 *  - extensiile de interfață (folderul `extensions`, prezent la build): înlocuirea cardului de produs și un bloc CMS nou.
 * Ecranele «Sistem» sunt ale Owner-ului (permisiunea de securitate); un Admin nu le vede. Rulează în proiectul `chromium-orders`:
 * schimbă sloganul vitrinei (comun) și publică o pagină.
 */
const tag = randomBytes(3).toString("hex");
const SLOGAN_KEY = "general.storeTagline";
const pageSlug = `e2e-extensie-${tag}`;
const pageTitle = `Pagina cu bloc din extensie ${tag}`;
const blockTitle = `Promoție ${tag}`;

test.describe.configure({ mode: "serial", timeout: 120_000 });

let owner: Account;
let admin: Account;
let product: E2eCartProduct;
let previousSlogan: unknown;
let cms: E2eCmsSnapshot;

async function revalidate(appUrl: string, tags: string[]): Promise<void> {
  const remote = createRemoteRevalidator({
    appUrl,
    appKey: process.env["APP_KEY"] ?? "",
    logger: {
      warn: (detail, message) => {
        throw new Error(`${message}: ${JSON.stringify(detail)}`);
      },
    },
  });
  await remote(tags);
}

test.beforeAll(async ({ request, baseURL }) => {
  cms = await snapshotE2eCms();
  previousSlogan = await readE2eSetting(SLOGAN_KEY);
  await setE2eSetting(SLOGAN_KEY, "Piscine [[ext-proba]]");
  await seedE2eCatalogRefs(tag);
  product = await seedE2eCartProduct(tag, "extensie", { price: 19_900 });
  await placeE2eProductInCatalog(product.productId, { sortOrder: -2_000, tag });
  await revalidate(baseURL as string, ["storefront-chrome", "catalog"]);
  owner = await createAccount(request, baseURL as string, "owner");
  admin = await createAccount(request, baseURL as string, "admin");
});

test.afterAll(async ({ baseURL }) => {
  if (previousSlogan === undefined || previousSlogan === null) await clearE2eSetting(SLOGAN_KEY);
  else await setE2eSetting(SLOGAN_KEY, previousSlogan);
  await restoreE2eCms(cms);
  await removeE2eProducts();
  await removeE2eCatalogRefs();
  await revalidate(baseURL as string, ["storefront-chrome", "catalog", "cms"]);
});

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("Owner vede grupul «Sistem» cu «Extensii» și «Actualizări»; un Admin nu îl vede și nu intră", async ({
  page,
}) => {
  await login(page, owner, "/admin");
  const nav = page.getByRole("navigation", { name: "Navigare principală" });
  const group = nav.getByRole("button", { name: "Sistem" });
  await expect(group).toBeVisible();
  await group.click();
  await expect(nav.getByRole("link", { name: "Extensii" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Actualizări" })).toBeVisible();

  const second = await page.context().browser()!.newContext();
  const other = await second.newPage();
  await login(other, admin, "/admin");
  await expect(
    other
      .getByRole("navigation", { name: "Navigare principală" })
      .getByRole("button", { name: "Sistem" }),
  ).toHaveCount(0);
  await other.goto("/admin/sistem/extensii");
  await expect(other.getByRole("heading", { level: 1, name: "Extensii" })).toHaveCount(0);
  await other.goto("/admin/sistem/actualizari");
  await expect(other.getByRole("heading", { level: 1, name: "Actualizări" })).toHaveCount(0);
  await second.close();
});

test("«Sistem» → «Extensii»: extensia validă e încărcată, cea stricată e dezactivată cu motiv; doar citire", async ({
  page,
}) => {
  await login(page, owner, "/admin/sistem/extensii");
  await expect(page.getByRole("heading", { level: 1, name: "Extensii" })).toBeVisible();
  await expect(page.getByRole("note").first()).toContainText("drepturile procesului");
  await expect(page.getByText("Extensiile din folder au fost citite la pornire.")).toBeVisible();

  const loaded = page.locator("#ext-loaded-title").locator("xpath=ancestor::section[1]");
  await expect(loaded).toContainText("salut-proba");
  await expect(loaded).toContainText("Încărcată");
  await expect(loaded).toContainText("order.placed");
  await expect(loaded).toContainText("storefront.tagline");

  const disabled = page.locator("#ext-disabled-title").locator("xpath=ancestor::section[1]");
  await expect(disabled).toContainText("stricat-proba");
  await expect(disabled).toContainText("Dezactivată");
  await expect(disabled).toContainText("manifest invalid");

  // doar citire: nicio încărcare de fișiere, niciun câmp de fișier
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: /încarcă|adaugă extensie|șterge/i })).toHaveCount(
    0,
  );
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("modul sigur: se pornește și se oprește cu confirmare și audit; nu schimbă nimic imediat", async ({
  page,
}) => {
  await login(page, owner, "/admin/sistem/extensii");
  const status = page.locator("[data-safe-mode]");
  await expect(status).toHaveText("Modul sigur este oprit.");
  await page.getByRole("button", { name: "Pornește modul sigur" }).click();
  const dialog = page.getByRole("dialog", { name: "Pornești modul sigur?" });
  await dialog.getByRole("button", { name: "Anulează" }).click();
  await expect(status).toHaveText("Modul sigur este oprit.");

  await page.getByRole("button", { name: "Pornește modul sigur" }).click();
  await page
    .getByRole("dialog", { name: "Pornești modul sigur?" })
    .getByRole("button", { name: "Confirmă" })
    .click();
  await expect(status).toHaveText("Modul sigur este pornit.");
  await expect(page.locator("[data-safe-mode-result]")).toContainText(
    "Se aplică la următoarea repornire",
  );
  expect(await readE2eSetting("system.extensionsSafeMode")).toBe(true);
  const audit = await readE2eAuditByEntity(
    "system.extensions_safe_mode",
    "system.extensionsSafeMode",
  );
  expect(audit.length).toBeGreaterThan(0);
  expect(audit.every((row) => row.outcome === "success")).toBe(true);

  // îl readuc pe oprit (starea comună rămâne curată)
  await page.getByRole("button", { name: "Oprește modul sigur" }).click();
  await page
    .getByRole("dialog", { name: "Oprești modul sigur?" })
    .getByRole("button", { name: "Confirmă" })
    .click();
  await expect(status).toHaveText("Modul sigur este oprit.");
  expect(await readE2eSetting("system.extensionsSafeMode")).toBe(false);
});

test("«Sistem» → «Actualizări»: versiunea, jurnalul, istoricul gol și integritatea (doar avertisment)", async ({
  page,
}) => {
  await login(page, owner, "/admin/sistem/actualizari");
  await expect(page.getByRole("heading", { level: 1, name: "Actualizări" })).toBeVisible();
  await expect(page.locator("[data-installed-version]")).toHaveText(/^\d+\.\d+\.\d+/);
  const changelog = page.locator("#upd-changelog-title").locator("xpath=ancestor::section[1]");
  await expect(changelog).toContainText("Versiunea 0.1.0");
  await expect(changelog).toContainText("Prima versiune a pachetului");
  const history = page.locator("#upd-history-title").locator("xpath=ancestor::section[1]");
  await expect(history).toContainText(/Nicio actualizare încă|Reușită|Revenit|Eșuată|Refuzată/);

  // pe build-ul de test nu există manifest de integritate (îl generează imaginea de producție): avertisment, nu eroare
  const integrity = page.locator("[data-integrity-status]");
  await expect(integrity).toContainText(
    /Fără manifest|Niciun fișier modificat|Nu s-a verificat încă/,
  );
  await page.getByRole("button", { name: "Verifică acum" }).click();
  await expect(integrity).toContainText(/Verificat la/);
  await expect(page.getByRole("button", { name: "Verifică acum" })).toBeEnabled();
  const audit = await readE2eAuditByEntity("system.integrity_checked", "system.integrity");
  expect(audit.length).toBeGreaterThan(0);
  // nu există niciun buton care sună la exterior
  await expect(
    page.getByRole("button", { name: /verifică actualizări|caută actualizări/i }),
  ).toHaveCount(0);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("ecranele «Sistem» încap pe un telefon (390 px), fără derulare laterală", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, owner, "/admin/sistem/extensii");
  await expect(page.getByRole("heading", { level: 1, name: "Extensii" })).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.goto("/admin/sistem/actualizari");
  await expect(page.getByRole("heading", { level: 1, name: "Actualizări" })).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("filtru de extensie: sloganul din subsol e schimbat, iar textul din setări rămâne al magazinului", async ({
  page,
}) => {
  await page.goto("/");
  const footer = page.locator("footer");
  await expect(footer).toContainText("Piscine Slogan din extensie");
  await expect(footer).not.toContainText("[[ext-proba]]");
  expect(await readE2eSetting(SLOGAN_KEY)).toBe("Piscine [[ext-proba]]");
});

test("înlocuire de componentă: cardul de produs din extensia de interfață se vede în listă, cu cardul de bază intact", async ({
  page,
}) => {
  await page.goto("/magazin");
  const markers = page.locator('[data-ext-override="ProductCard"]');
  await expect(markers.first()).toBeAttached();
  const cards = page.locator('a[href^="/produs/"]');
  expect(await cards.count()).toBeGreaterThan(0);
  // marcajul e ascuns: nu schimbă aspectul
  await expect(markers.first()).toBeHidden();
});

test("bloc CMS din extensie: apare în editor, se salvează, se publică și se vede pe pagină; câmpurile sunt validate", async ({
  page,
  request,
}) => {
  await login(page, owner, "/admin/continut/pagini");
  await page.getByRole("link", { name: "Pagină nouă" }).click();
  await page.getByLabel("Titlu", { exact: true }).fill(pageTitle);
  await page.getByLabel("Adresă", { exact: true }).fill(pageSlug);
  await page.getByRole("button", { name: "Creează ciorna" }).click();
  await page.waitForURL(/\/admin\/continut\/pagini\/(?!nou$)[^/]+$/);

  await page.getByLabel("Tip de bloc").selectOption({ label: "Promoție (probă)" });
  await page.getByRole("button", { name: "Adaugă bloc" }).click();
  const block = page.locator('li[data-block="ext-promo-proba"]');
  await expect(block).toHaveCount(1);
  // formularul se desenează din câmpurile declarate: etichetele vin din declarație
  for (const label of ["Titlu", "Număr", "Ton", "Legătură", "Imagine", "Text"]) {
    await expect(block.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await block.getByLabel("Titlu", { exact: true }).fill(blockTitle);
  await block.getByLabel("Număr", { exact: true }).fill("5");
  await block.getByLabel("Ton", { exact: true }).selectOption("cald");

  // valoare invalidă (număr în afara intervalului): refuzată la salvare, cu mesajul la câmp
  await block.getByLabel("Număr", { exact: true }).fill("12");
  await page.getByRole("button", { name: "Salvează ciorna" }).click();
  await expect(block.getByText("Alege un număr între 1 și 9.")).toBeVisible();
  await block.getByLabel("Număr", { exact: true }).fill("5");

  await page.getByRole("button", { name: "Salvează ciorna" }).click();
  await expect(page.locator("[data-save-bar]").getByRole("status")).toHaveText(
    "Ciorna a fost salvată.",
  );
  await page.getByRole("button", { name: "Publică", exact: true }).click();
  await expect(page.locator("[data-save-bar]").getByRole("status")).toHaveText(
    "Pagina a fost publicată.",
  );

  await page.goto(`/${pageSlug}`);
  const published = page.locator('[data-ext-block="promo-proba"]');
  await expect(published).toBeVisible();
  await expect(published.getByRole("heading", { name: blockTitle })).toBeVisible();
  await expect(published.locator("[data-ext-count]")).toHaveText("5");
  await expect(published).toHaveAttribute("data-tone", "cald");
  const html = await (await request.get(`/${pageSlug}`)).text();
  expect(html).not.toMatch(/<script[^>]*>[^<]*alert/);
});

test("fără JavaScript greșit în pagină: niciun mesaj de CSP sau eroare din blocul de extensie", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`/${pageSlug}`);
  await expect(page.locator('[data-ext-block="promo-proba"]')).toBeVisible();
  expect(errors).toEqual([]);
});
