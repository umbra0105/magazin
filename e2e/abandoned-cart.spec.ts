import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  clearE2eRateLimits,
  clearE2eSettings,
  readE2eReminders,
  readE2eSubscriber,
  removeE2eCarts,
  removeE2eNewsletter,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eAbandonedCart,
  seedE2eAccountOrder,
  seedE2eCartProduct,
  seedE2eMarketingConsent,
  setE2eFeatureFlag,
  setE2eSettings,
  type E2eCartProduct,
} from "../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./support/card-flow";
import { expectNoEmailMatching, waitForEmail } from "./support/mailpit";

/**
 * Coșul abandonat (Faza 17c), din browser, pe build de producție, cu lucrătorul real al serverului de test și pași mici (în minute).
 * Pornește flag-ul `abandonedCart` (comun aplicației: meniul adminului) și îl oprește la final. Patru clienți: unul cu acord și coș
 * lăsat (primește), unul fără acord (nu primește), unul cu acord care a plasat o comandă după coș (nu primește) și unul care bifează
 * și apoi retrage acordul din contul lui (nu primește). Serial: fiecare pas folosește rezultatul celui dinainte.
 */
const tag = randomBytes(3).toString("hex");
/** Subiectele celor trei mementouri (un cont nou primește oricum emailul de verificare). */
const REMINDER = /Ai uitat ceva în coș|Produsele tale te așteaptă|Ultima reamintire/;
const SETTING_KEYS = [
  "abandonedCart.stepsMinutes",
  "abandonedCart.maxCartAgeDays",
  "abandonedCart.minDaysBetweenSeries",
];

test.describe.configure({ mode: "serial", timeout: 240_000 });

let produs: E2eCartProduct;
let sends: Account;
let noConsent: Account;
let ordered: Account;
let withdrew: Account;
let unsubscribeLink = "";

test.beforeAll(async ({ request, baseURL }) => {
  await setE2eFeatureFlag("abandonedCart", true);
  // pașii în minute: primul la 1 minut, restul departe, ca un coș lăsat de 2 minute să primească exact pasul 1
  await setE2eSettings({
    "abandonedCart.stepsMinutes": [1, 600, 1200],
    "abandonedCart.maxCartAgeDays": 14,
    "abandonedCart.minDaysBetweenSeries": 7,
  });
  produs = await seedE2eCartProduct(tag, "uitat", { price: 25_000 });
  const url = baseURL as string;
  sends = await createAccount(request, url, "");
  noConsent = await createAccount(request, url, "");
  ordered = await createAccount(request, url, "");
  withdrew = await createAccount(request, url, "");
});

test.beforeEach(async () => {
  await clearE2eRateLimits();
});

test.afterAll(async () => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eNewsletter({
    tag,
    emails: [sends.email, noConsent.email, ordered.email, withdrew.email],
  });
  await removeE2eProducts();
  await clearE2eSettings(SETTING_KEYS);
  await setE2eFeatureFlag("abandonedCart", false);
});

async function toggle(page: Page, checked: boolean): Promise<void> {
  await page.goto("/cont/date-personale");
  const box = page.locator("[data-marketing-toggle]");
  await expect(box).toBeVisible();
  if (checked) await box.check();
  else await box.uncheck();
  await expect(page.locator("[data-marketing-message]")).toContainText(
    "Preferința a fost salvată.",
  );
}

test("bifa din cont: textul acordului e cel salvat; bifat apoi debifat, abonatul rămâne în acord cu contul", async ({
  page,
}) => {
  await login(page, withdrew, "/cont/date-personale");
  await expect(page.locator("[data-marketing-toggle]")).not.toBeChecked();
  await toggle(page, true);
  await expect(page.locator("main")).toContainText("mementouri despre produsele rămase în coș");
  expect(await readE2eSubscriber(withdrew.email)).toMatchObject({
    status: "confirmed",
    source: "account",
  });
  await toggle(page, false);
  expect(await readE2eSubscriber(withdrew.email)).toMatchObject({ status: "unsubscribed" });
});

test("clientul cu acord și coș lăsat primește pasul 1; ceilalți nu primesc nimic", async ({
  page,
  baseURL,
}) => {
  await seedE2eMarketingConsent(sends.email);
  await seedE2eMarketingConsent(ordered.email);
  for (const account of [sends, noConsent, ordered, withdrew]) {
    await seedE2eAbandonedCart({ email: account.email, variantSku: produs.sku, idleMinutes: 2 });
  }
  // comandă plasată de al treilea client DUPĂ ultima modificare a coșului lui
  await seedE2eAccountOrder({
    tag,
    key: "dupacos",
    customerEmail: ordered.email,
    variantSku: produs.sku,
    unitPriceMinor: 25_000,
    deliveredDaysAgo: null,
  });

  const email = await waitForEmail(sends.email, {
    subject: /Ai uitat ceva în coș/,
    timeoutMs: 180_000,
  });
  expect(email.text).toContain(produs.title);
  expect(email.html).toContain(`${new URL(baseURL as string).origin}/cos`);
  // fără prețuri și fără cupon
  expect(email.text).not.toMatch(/\d[\d.]*,\d{2}\s*(RON|lei)/i);
  expect(email.text).not.toMatch(/cupon|reducere/i);
  const link = /https?:\/\/[^\s"'<>]*dezabonare-newsletter\/[\w.-]+/.exec(email.text);
  expect(link, email.text).not.toBeNull();
  unsubscribeLink = `${baseURL}${new URL(link![0]).pathname}`;

  expect(await readE2eReminders(sends.email)).toEqual([expect.objectContaining({ step: 1 })]);
  // al treilea: nimic trimis, episodul închis de comandă
  await expect(async () => {
    expect(await readE2eReminders(ordered.email)).toEqual([
      { step: 1, status: "skipped", skipReason: "order_placed" },
    ]);
  }).toPass({ timeout: 90_000, intervals: [3_000] });
  // fără acord sau cu acord retras: nimic scris, nimic trimis
  expect(await readE2eReminders(noConsent.email)).toEqual([]);
  expect(await readE2eReminders(withdrew.email)).toEqual([]);
  await expectNoEmailMatching(noConsent.email, REMINDER, 1_500);
  await expectNoEmailMatching(ordered.email, REMINDER, 1_500);
  await expectNoEmailMatching(withdrew.email, REMINDER, 1_500);
  void page;
});

test("dezabonarea din mementou oprește marketingul și retrage acordul din cont", async ({
  page,
}) => {
  await page.goto(unsubscribeLink);
  await page.getByRole("button", { name: "Mă dezabonez" }).click();
  await expect(page.getByRole("heading", { name: "Te-ai dezabonat" })).toBeVisible();
  expect(await readE2eSubscriber(sends.email)).toMatchObject({ status: "unsubscribed" });
  await login(page, sends, "/cont/date-personale");
  await expect(page.locator("[data-marketing-toggle]")).not.toBeChecked();
});

test("admin: «Coș abandonat» arată cifrele (doar numere) și setările; drepturile se respectă", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  const adminAccount = await createAccount(request, baseURL as string, "manager");
  await login(page, adminAccount, "/admin/marketing/cos-abandonat");
  await expect(async () => {
    await page.reload();
    await expect(page.locator('[data-figure="step-1"] ')).toBeVisible({ timeout: 2_000 });
    const text = await page.locator('[data-figure="step-1"]').innerText();
    expect(Number(text.replace(/\D/g, ""))).toBeGreaterThanOrEqual(1);
  }).toPass({ timeout: 120_000, intervals: [3_000] });
  await expect(
    page.locator("[data-abandoned-skipped] [data-skip-reason='order_placed']"),
  ).toBeVisible();
  await expect(page.locator("[data-abandoned-figures]")).not.toContainText(/RON|lei/);
  // setările: pașii se pot schimba din interfață, cu validare proprie
  await page.getByLabel(/Cele trei momente/).fill("5, 5, 9");
  await page.getByRole("button", { name: "Salvează setările" }).click();
  await expect(page.getByText("Corectează câmpurile marcate.")).toBeVisible();
  await page.getByLabel(/Cele trei momente/).fill("1, 600, 1200");
  await page.getByRole("button", { name: "Salvează setările" }).click();
  await expect(page.getByText("Setările au fost salvate.")).toBeVisible();

  // un cont de depozit nu vede nimic din marketing
  const warehouse = await createAccount(request, baseURL as string, "warehouse");
  const other = await (await browser.newContext()).newPage();
  await login(other, warehouse, "/admin");
  await expect(other.getByRole("link", { name: "Coș abandonat" })).toHaveCount(0);
  await other.goto("/admin/marketing/cos-abandonat");
  await expect(other).toHaveURL(/acces-interzis/);
  await other.context().close();
});

test("cu flag-ul oprit, ecranul dispare din meniu și adresa dă 404", async ({
  page,
  request,
  baseURL,
}) => {
  await setE2eFeatureFlag("abandonedCart", false);
  const adminAccount = await createAccount(request, baseURL as string, "manager");
  await login(page, adminAccount, "/admin");
  await expect(page.getByRole("link", { name: "Coș abandonat" })).toHaveCount(0);
  const response = await page.goto("/admin/marketing/cos-abandonat");
  expect(response?.status()).toBe(404);
});
