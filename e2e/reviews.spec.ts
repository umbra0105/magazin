import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { issueUnsubscribeToken } from "../packages/core/src/reviews/review-unsubscribe";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import {
  clearE2eRateLimits,
  isE2eReviewOptedOut,
  placeE2eProductInCatalog,
  readE2eReview,
  readE2eReviewSummary,
  removeE2eCarts,
  removeE2eCatalogRefs,
  removeE2eOrders,
  removeE2eProducts,
  removeE2eReviewsOfProducts,
  seedE2eAccountOrder,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  seedE2eReviewRequest,
  setE2eFeatureFlag,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Recenziile de produs (Faza 17b), din browser, pe build de producție. Porneste flag-ul `reviews` (comun întregii aplicații:
 * meniul adminului, pagina produsului, cardurile), deci stă în proiectul serial al fluxurilor de comenzi. Totul poartă tag-ul
 * fișierului și se șterge doar de el; flag-ul se oprește la final. Serial: fiecare pas folosește rezultatul celui dinainte.
 */
const tag = randomBytes(3).toString("hex");
const BODY_VERIFIED = `Pompa merge excelent și e foarte liniștită. Marcaj ${tag}-a`;
const BODY_EDITED = `Am schimbat părerea după o lună de folosire. Marcaj ${tag}-b`;
const BODY_PLAIN = `Rezervor bun, dar prețul e mare. Marcaj ${tag}-c <script>window.__e2eXss=1</script>`;
const REPLY = `Mulțumim pentru părere! Marcaj ${tag}-r`;

test.describe.configure({ mode: "serial", timeout: 150_000 });

let produs: E2eCartProduct;
let proaspat: E2eCartProduct;
let manager: Account;
let warehouse: Account;
let buyer: Account;
let stranger: Account;
let orderNumber = "";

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
  await setE2eFeatureFlag("reviews", true);
  await seedE2eCatalogRefs(tag);
  produs = await seedE2eCartProduct(tag, "recenzie", { price: 30_000 });
  proaspat = await seedE2eCartProduct(tag, "proaspat", { price: 12_000 });
  let order = -2_000;
  for (const product of [produs, proaspat]) {
    await placeE2eProductInCatalog(product.productId, { sortOrder: order++, tag });
  }
  const url = baseURL as string;
  manager = await createAccount(request, url, "manager");
  warehouse = await createAccount(request, url, "warehouse");
  buyer = await createAccount(request, url, "");
  stranger = await createAccount(request, url, "");
  const seeded = await seedE2eAccountOrder({
    tag,
    key: "rec",
    customerEmail: buyer.email,
    variantSku: produs.sku,
    unitPriceMinor: 30_000,
    deliveredDaysAgo: 6,
  });
  orderNumber = seeded.orderNumber;
});

test.beforeEach(async () => {
  await clearE2eRateLimits();
});

test.afterAll(async () => {
  await removeE2eReviewsOfProducts([produs.slug, proaspat.slug]);
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
  await removeE2eCatalogRefs();
  await setE2eFeatureFlag("reviews", false);
});

async function as(page: Page, account: Account, next: string): Promise<void> {
  await page.context().clearCookies();
  await login(page, account, next);
}

/** Pagina produsului, anonim, reîncărcată până când condiția (pagina statică se regenerează după invalidare) e adevărată. */
async function publicProduct(page: Page, slug: string, check: () => Promise<void>): Promise<void> {
  await page.context().clearCookies();
  await expect(async () => {
    await page.goto(`/produs/${slug}`);
    await check();
  }).toPass({ timeout: 60_000, intervals: [1_500] });
}

async function openReviewInAdmin(page: Page, marker: string): Promise<void> {
  await page.goto("/admin/marketing/recenzii?stare=in-asteptare");
  await page
    .locator("[data-review-row]", { hasText: marker })
    .getByRole("link", { name: /.+/ })
    .first()
    .click();
  await expect(page.locator("[data-review-text]")).toContainText(marker);
}

async function write(page: Page, slug: string, stars: number, title: string, body: string) {
  await page.goto(`/cont/recenzii/nou?produs=${slug}`);
  await page
    .getByRole("radio", { name: `${stars} ${stars === 1 ? "stea" : "stele"} din 5`, exact: true })
    .check({ force: true });
  await page.getByLabel("Titlu (opțional)").fill(title);
  await page.getByLabel("Recenzia ta", { exact: true }).fill(body);
  await page.getByRole("button", { name: "Trimite recenzia" }).click();
  await page.waitForURL(/\/cont\/recenzii\?rezultat=noua/);
}

test("clientul cu o comandă livrată scrie o recenzie: apare «În așteptare» și NU se vede pe pagina produsului", async ({
  page,
}) => {
  await as(page, buyer, "/cont/recenzii");
  await expect(page.locator("[data-to-review]")).toContainText(produs.title);
  await write(page, produs.slug, 5, "Foarte bună", BODY_VERIFIED);
  await expect(page.locator("[data-own-review-status]")).toHaveText("În așteptare");
  await expect(page.locator("[data-review-result]")).toBeVisible();
  const row = await readE2eReview(buyer.email, produs.slug);
  expect(row).toMatchObject({ status: "pending", isVerified: true });
  await publicProduct(page, produs.slug, async () => {
    await expect(page.locator("[data-reviews-empty]")).toBeVisible();
    await expect(page.getByText(BODY_VERIFIED)).toHaveCount(0);
    await expect(page.locator("[data-review-average]")).toHaveCount(0);
  });
});

test("adminul aprobă: apare pe pagina produsului cu insigna, media și numărul, iar pe cardul din listă apar stelele", async ({
  page,
  baseURL,
}) => {
  await as(page, manager, "/admin");
  await openReviewInAdmin(page, `${tag}-a`);
  await expect(page.locator("[data-review-status]")).toHaveText("În așteptare");
  await page.locator("[data-approve]").click();
  await expect(page.locator("[data-review-status]")).toHaveText("Publicată");
  expect(await readE2eReviewSummary(produs.slug)).toEqual({ count: 1, sum: 5 });
  await publicProduct(page, produs.slug, async () => {
    await expect(page.locator("[data-review]")).toHaveCount(1);
    await expect(page.locator("[data-review-body]")).toContainText(BODY_VERIFIED);
    await expect(page.locator("[data-review-verified]")).toBeVisible();
    await expect(page.locator("[data-review-average]")).toHaveText("5,0");
    await expect(page.locator("[data-review-count]")).toContainText("1 recenzie");
  });
  // cardul din lista magazinului: stelele, cu text pentru cititoarele de ecran
  await page.context().clearCookies();
  await expect(async () => {
    await page.goto("/magazin");
    const card = page
      .locator("article", { has: page.locator(`a[href="/produs/${produs.slug}"]`) })
      .first();
    await expect(card.locator("[data-card-rating]")).toBeVisible({ timeout: 2_000 });
    await expect(card.getByRole("img", { name: /Evaluare 5,0 din 5, 1 recenzie/ })).toBeVisible();
  }).toPass({ timeout: 90_000, intervals: [3_000] });
  await revalidateStorefront(baseURL as string);
});

test("aceeași persoană editează: recenzia dispare din vitrină până la o nouă aprobare", async ({
  page,
}) => {
  await as(page, buyer, "/cont/recenzii");
  await page.getByRole("link", { name: "Editează" }).click();
  await page.getByLabel("Recenzia ta", { exact: true }).fill(BODY_EDITED);
  await page.getByRole("button", { name: "Salvează modificările" }).click();
  await page.waitForURL(/\/cont\/recenzii\?rezultat=editata/);
  await expect(page.locator("[data-own-review-status]")).toHaveText("În așteptare");
  expect(await readE2eReview(buyer.email, produs.slug)).toMatchObject({ status: "pending" });
  expect(await readE2eReviewSummary(produs.slug)).toEqual({ count: 0, sum: 0 });
  await publicProduct(page, produs.slug, async () => {
    await expect(page.locator("[data-review]")).toHaveCount(0);
    await expect(page.getByText(BODY_EDITED)).toHaveCount(0);
  });
});

test("adminul respinge cu motiv din lista fixă, iar clientul vede motivul; motivul e obligatoriu", async ({
  page,
}) => {
  await as(page, manager, "/admin");
  await openReviewInAdmin(page, `${tag}-b`);
  await page.locator("[data-reject]").click();
  await page.getByRole("button", { name: "Respinge recenzia" }).click();
  await expect(page.getByText("Alege un motiv din listă.")).toBeVisible();
  await page
    .getByLabel("Motivul (obligatoriu)")
    .selectOption({ label: "Este spam sau publicitate" });
  await page.getByRole("button", { name: "Respinge recenzia" }).click();
  await expect(page.locator("[data-review-status]")).toHaveText("Respinsă");
  expect(await readE2eReview(buyer.email, produs.slug)).toMatchObject({
    status: "rejected",
    rejectionReason: "spam",
  });
  await as(page, buyer, "/cont/recenzii");
  await expect(page.locator("[data-own-review-status]")).toHaveText("Respinsă");
  await expect(page.locator("[data-rejection-reason]")).toContainText("Este spam sau publicitate");
});

test("un client fără cumpărare scrie o recenzie de 1 stea cu text periculos: după aprobare apare FĂRĂ insignă, cu textul escapat", async ({
  page,
}) => {
  await as(page, stranger, "/cont/recenzii");
  await write(page, produs.slug, 1, "Nemulțumit", BODY_PLAIN);
  expect(await readE2eReview(stranger.email, produs.slug)).toMatchObject({
    status: "pending",
    isVerified: false,
  });
  await as(page, manager, "/admin");
  await openReviewInAdmin(page, `${tag}-c`);
  // textul din admin e doar text: eticheta apare vizibilă, nu rulează
  await expect(page.locator("[data-review-text]")).toContainText(
    "<script>window.__e2eXss=1</script>",
  );
  expect(
    await page.evaluate(() => (window as unknown as { __e2eXss?: number }).__e2eXss),
  ).toBeUndefined();
  await page.locator("[data-approve]").click();
  await expect(page.locator("[data-review-status]")).toHaveText("Publicată");
  await publicProduct(page, produs.slug, async () => {
    await expect(page.locator("[data-review]")).toHaveCount(1);
    await expect(page.locator("[data-review-body]")).toContainText(
      "<script>window.__e2eXss=1</script>",
    );
    await expect(page.locator("[data-review-verified]")).toHaveCount(0);
    await expect(page.locator("[data-review-average]")).toHaveText("1,0");
  });
  expect(
    await page.evaluate(() => (window as unknown as { __e2eXss?: number }).__e2eXss),
  ).toBeUndefined();
});

test("adminul răspunde public: răspunsul apare sub recenzie, etichetat cu numele magazinului", async ({
  page,
}) => {
  await as(page, manager, "/admin");
  await page.goto("/admin/marketing/recenzii?stare=publicate");
  await page
    .locator("[data-review-row]", { hasText: `${tag}-c` })
    .getByRole("link", { name: /.+/ })
    .first()
    .click();
  await page.getByLabel("Răspuns public").fill(REPLY);
  await page.locator("[data-save-reply]").click();
  await expect(page.getByRole("button", { name: "Salvează răspunsul" })).toBeVisible();
  await publicProduct(page, produs.slug, async () => {
    await expect(page.locator("[data-review-reply]")).toContainText(REPLY);
    await expect(page.locator("[data-review-reply]")).toContainText(/Răspunsul .+/);
  });
});

test("contul de Depozit nu vede «Recenzii» în meniu, iar adresa dă «Acces interzis»", async ({
  page,
}) => {
  await as(page, warehouse, "/admin");
  await expect(page.getByRole("link", { name: "Recenzii", exact: true })).toHaveCount(0);
  await page.goto("/admin/marketing/recenzii");
  await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
  await expect(page.getByText("Nu ai permisiunea necesară pentru această secțiune.")).toBeVisible();
});

test("adresa veche /admin/recenzii redirecționează permanent la noua adresă", async ({
  request,
  baseURL,
}) => {
  const response = await request.get(`${baseURL}/admin/recenzii`, { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  expect(response.headers()["location"]).toContain("/admin/marketing/recenzii");
});

test("dezabonarea din link funcționează, în pagină de confirmare, și cu flag oprit", async ({
  page,
}) => {
  const requestId = await seedE2eReviewRequest(orderNumber, buyer.email);
  const token = issueUnsubscribeToken(
    process.env["APP_KEY"] ?? "",
    requestId,
    new Date(Date.now() + 30 * 86_400_000),
  );
  await page.context().clearCookies();
  await page.goto(`/dezabonare-recenzii/${token}x`);
  await expect(page.locator("[data-review-unsubscribe]")).toHaveAttribute(
    "data-review-unsubscribe",
    "invalid",
  );
  expect(await isE2eReviewOptedOut(buyer.email)).toBe(false);
  // deschiderea linkului (ce face și un scaner de linkuri) arată butonul, fără să dezaboneze
  await page.goto(`/dezabonare-recenzii/${token}`);
  await expect(page.locator("[data-review-unsubscribe]")).toHaveAttribute(
    "data-review-unsubscribe",
    "ready",
  );
  expect(await isE2eReviewOptedOut(buyer.email)).toBe(false);
  const button = page.getByRole("button", { name: "Oprește cererile de recenzie" });
  await button.click();
  await expect(page.locator("[data-review-unsubscribe]")).toHaveAttribute(
    "data-review-unsubscribe",
    "done",
  );
  expect(await isE2eReviewOptedOut(buyer.email)).toBe(true);
  // încă o apăsare, din linkul deschis iar: același rezultat, nimic nou
  await page.goto(`/dezabonare-recenzii/${token}`);
  await button.click();
  await expect(page.locator("[data-review-unsubscribe]")).toHaveAttribute(
    "data-review-unsubscribe",
    "done",
  );
  // comutatorul din cont arată starea și o poate schimba
  await as(page, buyer, "/cont/recenzii");
  await expect(page.locator("[data-review-requests-state]")).toContainText(
    "Nu mai primești cereri",
  );
  await page.locator("[data-toggle-review-requests]").click();
  await expect(page.locator("[data-review-requests-state]")).toContainText(
    "Primești pe email cereri",
  );
  expect(await isE2eReviewOptedOut(buyer.email)).toBe(false);
});

test("clientul B nu poate edita recenzia clientului A (adresa dă 404)", async ({ page }) => {
  const mine = await readE2eReview(stranger.email, produs.slug);
  expect(mine).not.toBeNull();
  await as(page, buyer, "/cont/recenzii");
  const response = await page.goto(`/cont/recenzii/${mine?.id}`);
  expect(response?.status()).toBe(404);
});

test("cu flag-ul «reviews» oprit dispare tot: pagina produsului, cardurile, contul, meniul de admin; rutele dau 404", async ({
  page,
  baseURL,
}) => {
  await setE2eFeatureFlag("reviews", false);
  await revalidateStorefront(baseURL as string);
  await publicProduct(page, produs.slug, async () => {
    await expect(page.locator("[data-product-reviews]")).toHaveCount(0);
    await expect(page.locator("[data-rating-link]")).toHaveCount(0);
  });
  await publicProduct(page, proaspat.slug, async () => {
    await expect(page.locator("[data-product-reviews]")).toHaveCount(0);
  });
  await page.goto("/magazin");
  await expect(page.locator("[data-card-rating]")).toHaveCount(0);
  await as(page, buyer, "/cont");
  await expect(page.getByRole("link", { name: "Recenziile mele" })).toHaveCount(0);
  for (const path of ["/cont/recenzii", `/cont/recenzii/nou?produs=${produs.slug}`]) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
  await as(page, manager, "/admin");
  expect((await page.goto("/admin/marketing/recenzii"))?.status()).toBe(404);
});
