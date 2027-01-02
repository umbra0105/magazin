import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { issueNewsletterUnsubscribeToken } from "../packages/core/src/marketing/newsletter-tokens";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eRateLimits,
  clearE2eSettings,
  e2eNewsletterEmail,
  readE2eSubscriber,
  readE2eWelcomeCouponCode,
  removeE2eCarts,
  removeE2eDiscounts,
  removeE2eNewsletter,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eCartProduct,
  seedE2eCheckoutSettings,
  seedE2eSubscriber,
  setE2eFeatureFlag,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import {
  addToCart,
  createAccount,
  login,
  step,
  toPayment,
  type Account,
} from "./support/card-flow";
import { waitForEmail } from "./support/mailpit";

/**
 * Newsletterul cu dublu opt-in (Faza 17c), din browser, pe build de producție. Pornește flag-ul `newsletter` (comun întregii
 * aplicații: subsolul vitrinei, meniul adminului, checkout-ul), deci stă în proiectul serial al fluxurilor de comenzi și îl oprește
 * la final. Totul poartă tag-ul fișierului și se șterge doar de el. Serial: fiecare pas folosește rezultatul celui dinainte.
 */
const tag = randomBytes(3).toString("hex");
const SUBSCRIBER = e2eNewsletterEmail("abonat", tag);
const GONE = e2eNewsletterEmail("oprit", tag);
const ORDER_EMAIL = `nlorder-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const ORDER_EMAIL_2 = `nlorder2-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const UNAVAILABLE = "Codul nu poate fi folosit.";
const SETTING_KEYS = [
  "newsletter.welcomePercentBps",
  "newsletter.welcomeMinSubtotalMinor",
  "company.legalName",
  "company.bankName",
  "company.iban",
  "shipping.pickupEnabled",
  "checkout.orderNumberPrefix",
  "checkout.orderNumberDigits",
];

test.describe.configure({ mode: "serial", timeout: 150_000 });

let produs: E2eCartProduct;
let manager: Account;
let warehouse: Account;
let confirmLink = "";
let unsubscribeLink = "";
let code = "";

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
  await setE2eFeatureFlag("newsletter", true);
  await seedE2eCheckoutSettings();
  produs = await seedE2eCartProduct(tag, "bunvenit", { price: 30_000 });
  manager = await createAccount(request, baseURL as string, "manager");
  warehouse = await createAccount(request, baseURL as string, "warehouse");
  await revalidateStorefront(baseURL as string);
});

test.beforeEach(async () => {
  await clearE2eRateLimits();
});

test.afterAll(async () => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eNewsletter({ tag });
  await removeE2eDiscounts({ tag });
  await removeE2eProducts();
  await clearE2eSettings(SETTING_KEYS);
  await setE2eFeatureFlag("newsletter", false);
});

const linkOf = (text: string, path: string): string => {
  const match = new RegExp(`https?://[^\\s"'<>]*${path}/[\\w.-]+`).exec(text);
  expect(match, text).not.toBeNull();
  return match![0];
};

/** O adresă din email, deschisă pe aplicația de test (portul poate diferi de APP_URL). */
const local = (url: string, baseURL: string): string => `${baseURL}${new URL(url).pathname}`;

test("subsol: înscrierea dă răspunsul generic, abonatul e «În așteptare» în admin și vine emailul de confirmare", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/");
  const form = page.locator("[data-newsletter-form]");
  await expect(form).toBeVisible();
  // textul acordului e exact cel salvat
  await expect(form.locator("[data-newsletter-consent]")).toContainText(
    "mementouri despre produsele rămase în coș",
  );
  // o adresă greșită: mesaj propriu, nu cel al browserului
  await form.getByLabel("Adresa ta de email").fill("nu-e-email");
  await form.getByRole("button", { name: "Mă abonez" }).click();
  await expect(form.getByText("Scrie o adresă de email validă")).toBeVisible();
  await form.getByLabel("Adresa ta de email").fill(SUBSCRIBER.toUpperCase());
  await form.getByRole("button", { name: "Mă abonez" }).click();
  await expect(form.locator("[data-newsletter-sent]")).toContainText("Dacă adresa e validă");
  expect(await readE2eSubscriber(SUBSCRIBER)).toMatchObject({
    status: "pending",
    source: "footer",
  });

  const email = await waitForEmail(SUBSCRIBER, {
    subject: /Confirmă abonarea/,
    timeoutMs: 90_000,
  });
  confirmLink = local(linkOf(email.text, "confirmare-newsletter"), baseURL as string);
  // emailul de confirmare nu e marketing: fără link de dezabonare
  expect(email.html).not.toMatch(/href="[^"]*dezabonare/);

  const admin = await (await browser.newContext()).newPage();
  await login(admin, manager, "/admin/marketing/abonati");
  const row = admin.locator("[data-subscriber-row]", { hasText: SUBSCRIBER });
  await expect(row.locator("[data-subscriber-status]")).toHaveText("În așteptare");
  await admin.context().close();
});

test("o a doua înscriere cu aceeași adresă dă exact același răspuns", async ({ page }) => {
  await page.goto("/");
  const form = page.locator("[data-newsletter-form]");
  await form.getByLabel("Adresa ta de email").fill(SUBSCRIBER);
  await form.getByRole("button", { name: "Mă abonez" }).click();
  await expect(form.locator("[data-newsletter-sent]")).toContainText("Dacă adresa e validă");
});

test("deschiderea linkului de confirmare NU confirmă; confirmarea se face la apăsarea butonului și aduce emailul de bun venit cu cod", async ({
  page,
  baseURL,
}) => {
  await page.goto(confirmLink);
  await expect(page.locator("[data-newsletter-confirm-page]")).toBeVisible();
  expect((await readE2eSubscriber(SUBSCRIBER))?.status).toBe("pending");
  await page.getByRole("button", { name: "Confirmă abonarea" }).click();
  await expect(page.locator("[data-newsletter-result]")).toHaveAttribute(
    "data-newsletter-result",
    "confirmare:confirmat",
  );
  await expect(page.getByRole("heading", { name: "Abonarea e confirmată" })).toBeVisible();
  expect(await readE2eSubscriber(SUBSCRIBER)).toMatchObject({
    status: "confirmed",
    hasCoupon: true,
  });

  const welcome = await waitForEmail(SUBSCRIBER, { subject: /Bine ai venit/, timeoutMs: 90_000 });
  const match = /BV-[A-Z0-9]{12}/.exec(welcome.text);
  expect(match, welcome.text).not.toBeNull();
  code = match![0];
  expect(code).toBe(await readE2eWelcomeCouponCode(SUBSCRIBER));
  unsubscribeLink = local(linkOf(welcome.text, "dezabonare-newsletter"), baseURL as string);
  // linkul din email a fost deja folosit o dată: a doua deschidere + apăsare nu strică nimic și nu dă al doilea cupon
  await page.goto(confirmLink);
  await page.getByRole("button", { name: "Confirmă abonarea" }).click();
  await expect(page.locator("[data-newsletter-result]")).toHaveAttribute(
    "data-newsletter-result",
    "confirmare:deja",
  );
});

test("admin: abonatul e «Confirmat»; codul cuponului nu apare în listă", async ({ page }) => {
  await login(page, manager, "/admin/marketing/abonati");
  const row = page.locator("[data-subscriber-row]", { hasText: SUBSCRIBER });
  await expect(row.locator("[data-subscriber-status]")).toHaveText("Confirmat");
  await expect(page.locator("main")).not.toContainText(code);
});

test("codul de bun venit reduce prima comandă; a doua folosire e refuzată", async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  await addToCart(first, produs);
  await first.goto("/cos");
  await first.getByLabel("Codul cuponului").fill(code);
  await first.locator("[data-coupon-apply]").click();
  await expect(first.locator('[data-coupon-status="applied"]')).toBeVisible();
  await toPayment(first, ORDER_EMAIL);
  const summary = first.locator("[data-checkout-summary]");
  await expect(summary.locator("[data-summary-coupon]")).toBeVisible();
  await step(first, "payment").locator('[data-method="cod"] input').check();
  await first.locator('[data-continue="payment"]').click();
  await first.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await first.locator("[data-checkout-submit]").click();
  await expect(first.locator("[data-order-confirmation]")).toBeVisible();
  await first.context().close();

  const second = await (await browser.newContext()).newPage();
  await addToCart(second, produs);
  await second.goto("/cos");
  await second.getByLabel("Codul cuponului").fill(code);
  await second.locator("[data-coupon-apply]").click();
  await expect(second.locator("[data-coupon-error]")).toHaveText(UNAVAILABLE);
  await second.context().close();
});

test("checkout: bifa «oferte și noutăți» există, e NEPREBIFATĂ și poartă textul acordului", async ({
  page,
}) => {
  await addToCart(page, produs);
  await toPayment(page, ORDER_EMAIL_2);
  await step(page, "payment").locator('[data-method="cod"] input').check();
  await page.locator('[data-continue="payment"]').click();
  const optin = page.locator("[data-newsletter-optin]");
  await expect(optin).toBeVisible();
  await expect(optin.getByRole("checkbox")).not.toBeChecked();
  await expect(optin.locator("[data-newsletter-optin-text]")).toContainText(
    "mementouri despre produsele rămase în coș",
  );
});

test("export: lista abonaților se descarcă în UTF-16LE cu BOM, doar cu dreptul potrivit", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await login(page, manager, "/admin/marketing/abonati");
  const response = await page.request.get("/api/admin/newsletter/export?scop=confirmati");
  expect(response.status()).toBe(200);
  const bytes = await response.body();
  expect([bytes[0], bytes[1]]).toEqual([0xff, 0xfe]);
  const text = bytes.toString("utf16le");
  expect(text).toContain(SUBSCRIBER);
  expect(text.split("\n")[0]).toContain("Email\tStare");
  expect(text).not.toContain("sep=");
  await page.context().close();
});

test("admin: setările newsletterului se salvează cu validare proprie și rămân după reîncărcare", async ({
  page,
}) => {
  await login(page, manager, "/admin/marketing/abonati/setari");
  await expect(page.getByLabel(/Reducerea cuponului/)).toHaveValue("1000");
  await page.getByLabel(/Reducerea cuponului/).fill("0");
  await page.getByRole("button", { name: "Salvează setările" }).click();
  await expect(page.getByText("Valoare invalidă.").first()).toBeVisible();
  // După o salvare respinsă, pagina mută focusul pe câmpul greșit, iar bara de salvare îl mai verifică în cadrul de animație
  // următor. Se așteaptă ambele: altfel mutarea poate cădea în timpul completării altui câmp, iar textul ajunge în cel greșit.
  await expect(page.getByLabel(/Reducerea cuponului/)).toBeFocused();
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.getByLabel(/Reducerea cuponului/).fill("1500");
  await page.getByLabel(/Valoarea minimă a produselor/).fill("300,50");
  await page.getByRole("button", { name: "Salvează setările" }).click();
  await expect(page.getByText("Setările au fost salvate.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/Reducerea cuponului/)).toHaveValue("1500");
  await expect(page.getByLabel(/Valoarea minimă a produselor/)).toHaveValue("300,50");
});

test("drepturi: un cont fără marketing.read nu vede «Abonați» în meniu și adresa dă «Acces interzis»", async ({
  page,
}) => {
  await login(page, warehouse, "/admin");
  await expect(page.getByRole("link", { name: "Abonați" })).toHaveCount(0);
  await page.goto("/admin/marketing/abonati");
  await expect(page).toHaveURL(/acces-interzis/);
  const denied = await page.request.get("/api/admin/newsletter/export?scop=toti");
  expect(denied.status()).toBe(403);
});

test("dezabonare din email: deschiderea linkului arată butonul, apăsarea dezabonează, în admin apare «Dezabonat»", async ({
  page,
  browser,
}) => {
  await page.goto(unsubscribeLink);
  await expect(page.locator("[data-newsletter-unsubscribe='ready']")).toBeVisible();
  // pagina explică separat cererile de recenzie
  await expect(page.locator("main")).toContainText("Cererile de recenzie");
  expect((await readE2eSubscriber(SUBSCRIBER))?.status).toBe("confirmed");
  await page.getByRole("button", { name: "Mă dezabonez" }).click();
  await expect(page.getByRole("heading", { name: "Te-ai dezabonat" })).toBeVisible();
  expect((await readE2eSubscriber(SUBSCRIBER))?.status).toBe("unsubscribed");

  const admin = await (await browser.newContext()).newPage();
  await login(admin, manager, "/admin/marketing/abonati?stare=dezabonati");
  await expect(
    admin
      .locator("[data-subscriber-row]", { hasText: SUBSCRIBER })
      .locator("[data-subscriber-status]"),
  ).toHaveText("Dezabonat");
  await admin.context().close();
});

test("cu flag-ul oprit dispare tot ce ține de înscriere, dar linkul de dezabonare din emailuri merge în continuare", async ({
  page,
  baseURL,
  request,
}) => {
  const gone = await seedE2eSubscriber(GONE, "confirmed");
  const token = issueNewsletterUnsubscribeToken(process.env["APP_KEY"] ?? "", gone.id);
  await setE2eFeatureFlag("newsletter", false);
  await revalidateStorefront(baseURL as string);

  await expect(async () => {
    await page.goto("/");
    await expect(page.locator("[data-newsletter-form]")).toHaveCount(0);
  }).toPass({ timeout: 60_000, intervals: [2_000] });

  const post = await request.post("/api/newsletter", {
    headers: { origin: baseURL as string },
    data: { email: e2eNewsletterEmail("nou", tag) },
  });
  expect(post.status()).toBe(404);
  const confirm = await page.goto(`/confirmare-newsletter/${token}`);
  expect(confirm?.status()).toBe(404);

  // dezabonarea funcționează ÎNTOTDEAUNA
  await page.goto(`/dezabonare-newsletter/${token}`);
  await page.getByRole("button", { name: "Mă dezabonez" }).click();
  await expect(page.getByRole("heading", { name: "Te-ai dezabonat" })).toBeVisible();
  expect((await readE2eSubscriber(GONE))?.status).toBe("unsubscribed");
  const oneClick = await request.post(`/api/dezabonare-newsletter/${token}`);
  expect(oneClick.status()).toBe(200);
  const getOnly = await request.get(`/api/dezabonare-newsletter/${token}`);
  expect(getOnly.status()).toBe(405);

  // meniul adminului nu mai are «Abonați»
  const admin = await page.context().browser()!.newContext();
  const adminPage = await admin.newPage();
  await login(adminPage, manager, "/admin");
  await expect(adminPage.getByRole("link", { name: "Abonați" })).toHaveCount(0);
  await admin.close();
});
