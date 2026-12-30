import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eSettings,
  disableE2eLoyalty,
  enableE2eLoyalty,
  ensureE2eSystemGroup,
  readE2eInvoices,
  readE2eLoyaltyBalance,
  readE2eOrder,
  readE2ePayments,
  readE2eUserId,
  removeE2eCarts,
  removeE2eOrders,
  removeE2ePaymentNotifications,
  removeE2eProducts,
  removeE2eTaggedAccounts,
  seedE2eCartProduct,
  seedE2eCheckoutSettings,
  setE2eSettings,
  setE2eUserVerified,
  type E2eCartProduct,
  acceptedTerms,
} from "../packages/core/test/e2e-support";
import { addToCart, createAccount, login, step, type Account } from "./support/card-flow";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";
import { pickOption } from "./support/pick";

/**
 * Mini-faza `ridicare-incasare`, din browser: punctele de primit sub totalul din checkout (de la deschiderea paginii, schimbate de
 * cursor; la oaspete, mesajul de cont), «Marchează ridicată și încasată» din secțiunea «Expediere» la ramburs cu ridicare, ce
 * arată apoi «Retururi», punctele în așteptare din cont, exportul datelor și rândul «Se întorc N puncte» de la rambursarea
 * returului. Specul pornește programul de puncte (stare comună), de aceea stă în proiectul comenzilor. Ceasul NU se mută.
 *
 * Cifre de mână: produs de 300,00 lei → 3 puncte; cu 100 de puncte folosite rămân 200,00 lei în bani pe produse → 2 puncte.
 */
const tag = randomBytes(3).toString("hex");
const emailOf = (name: string) => `ridicare-${name}-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;

test.describe.configure({ mode: "serial", timeout: 150_000 });

let produs: E2eCartProduct;
let manager: Account;
let warehouse: Account;
let member: Account;
let memberOrder = { number: "", id: "", totalMinor: 0 };
let guestOrder = { number: "", id: "", totalMinor: 0 };

const SETTING_KEYS = [
  "company.legalName",
  "company.bankName",
  "company.iban",
  "company.address",
  "shipping.pickupEnabled",
  "checkout.orderNumberPrefix",
  "checkout.orderNumberDigits",
  "checkout.anafTimeoutMs",
];

test.beforeAll(async ({ request, baseURL }) => {
  await seedE2eCheckoutSettings();
  await setE2eSettings({
    "checkout.anafTimeoutMs": 500,
    "company.address": {
      street: "Strada Magazinului 7",
      city: "Alba Iulia",
      county: "Alba",
      postalCode: "510000",
      country: "RO",
    },
  });
  await enableE2eLoyalty();
  await ensureE2eSystemGroup();
  produs = await seedE2eCartProduct(tag, "ridicare", { price: 30_000 });
  const url = baseURL as string;
  manager = await createAccount(request, url, "manager");
  warehouse = await createAccount(request, url, "warehouse");
  // contul clientului are emailul pe eticheta specului: comanda lui (cu acest contact) intră în curățarea pe tag
  member = { email: emailOf("membru"), password: randomBytes(18).toString("base64url") };
  const signUp = await request.post(url + "/api/auth/sign-up/email", {
    headers: { origin: url, "x-forwarded-for": uniqueClientIp() },
    data: {
      ...(await acceptedTerms()),
      name: "Client E2E",
      email: member.email,
      password: member.password,
    },
  });
  await expectResponseOk(signUp, "înregistrarea clientului de test");
  // comenzile din cont (și retururile lor) se văd și se cer cu emailul verificat
  await setE2eUserVerified(member.email, true);
});

test.afterAll(async () => {
  // suma diferită din al patrulea test lasă o notificare de plată: se șterge cât plățile comenzilor mai există
  await removeE2ePaymentNotifications({ tag });
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  // contul clientului are emailul pe etichetă, nu `@example.test`: îl șterge specul, cu punctele lui
  await removeE2eTaggedAccounts({ tag });
  await removeE2eProducts();
  await disableE2eLoyalty();
  await clearE2eSettings(SETTING_KEYS);
});

const pointsNote = (page: Page) => page.locator("[data-summary-points-note]");
/** Rândul punctelor stă IMEDIAT sub rândul totalului de plată. */
const noteUnderTotal = (page: Page) =>
  page.locator(
    "[data-checkout-summary] div:has(> [data-summary-total]) + [data-summary-points-note]",
  );
const section = (page: Page, id: string): Locator =>
  page.locator(`section[aria-labelledby="${id}-title"]`);

/** Coș → checkout, până la pasul de plată, cu ridicare personală. */
async function pickupToPayment(page: Page, email: string): Promise<void> {
  await step(page, "contact").getByLabel("Adresa de email").fill(email);
  await step(page, "contact").getByLabel("Telefon").fill("0722 123 456");
  await page.locator('[data-continue="contact"]').click();
  const delivery = step(page, "delivery");
  await delivery.getByLabel("Nume și prenume").fill("Ion Popescu");
  await pickOption(delivery.getByLabel("Județ"), "Alba");
  const locality = delivery.getByLabel("Localitate");
  await expect(locality).toBeEnabled();
  await pickOption(locality, "Alba Iulia");
  await delivery.getByLabel("Strada, numărul, blocul, apartamentul").fill("Str. Exemplu 1");
  await delivery.getByLabel("Cod poștal").fill("510005");
  await page.locator('[data-continue="delivery"]').click();
  await step(page, "shipping").locator('[data-offer="pickup"] input').check();
  await page.locator('[data-continue="shipping"]').click();
  await page.locator('[data-continue="billing"]').click();
  await expect(step(page, "payment").locator('[data-method="cod"]')).toBeVisible();
}

async function openCheckout(page: Page): Promise<void> {
  await addToCart(page, produs);
  await page.goto("/cos");
  await page.locator("main [data-checkout]").click();
  await expect(page).toHaveURL(/\/checkout$/);
}

/** Plasează cu ramburs și întoarce comanda. */
async function placeCod(page: Page) {
  await step(page, "payment").locator('[data-method="cod"] input').check();
  await page.locator('[data-continue="payment"]').click();
  await page.getByRole("checkbox", { name: /Am citit și sunt de acord/ }).check();
  await page.locator("[data-checkout-submit]").click();
  await expect(page.locator("[data-order-confirmation]")).toBeVisible();
  const match = /E2E-\d{6}/.exec(await page.locator("main").innerText());
  expect(match).not.toBeNull();
  const order = await readE2eOrder(match![0]);
  return { number: match![0], id: order!.id, totalMinor: order!.totalMinor };
}

const lei = (minor: number) => (minor / 100).toFixed(2).replace(".", ",");

async function adminPage(browser: Browser, account: Account, path: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await login(page, account, path);
  return page;
}

test("checkout: «Vei primi X puncte» sub total, de la deschidere, schimbat de cursor; ramburs cu ridicare", async ({
  page,
  browser,
}) => {
  const admin = await adminPage(
    browser,
    manager,
    `/admin/clienti/puncte/${await readE2eUserId(member.email)}`,
  );
  const form = admin.locator("[data-adjust-form]");
  await form.getByLabel(/^Puncte/).fill("200");
  await form.getByLabel("Motivul").fill(`motiv intern ${tag}`);
  await form.getByRole("button", { name: "Aplică ajustarea" }).click();
  await expect(form.locator("[data-adjust-status]")).toContainText("Sold nou: 200.");
  await admin.context().close();

  await login(page, member, "/cont");
  await openCheckout(page);
  // înainte de orice pas completat
  await expect(noteUnderTotal(page)).toHaveText("Vei primi 3 puncte");
  await pickupToPayment(page, member.email);
  const slider = page.locator('[data-points-choice] input[type="range"]');
  await slider.fill("100");
  await expect(page.locator("[data-points-applied]")).toContainText("Folosești 100 de puncte");
  await expect(pointsNote(page)).toHaveText("Vei primi 2 puncte");
  await slider.fill("0");
  await expect(pointsNote(page)).toHaveText("Vei primi 3 puncte");
  await slider.fill("100");
  await expect(pointsNote(page)).toHaveText("Vei primi 2 puncte");
  await expect(noteUnderTotal(page)).toHaveCount(1);
  memberOrder = await placeCod(page);
  expect(await readE2eLoyaltyBalance(member.email)).toBe(100);
});

test("admin: «Marchează ridicată și încasată» în Expediere; comanda plătită și livrată, «Retururi» arată fereastra", async ({
  page,
  browser,
}) => {
  const invoicesBefore = await readE2eInvoices(memberOrder.number);
  await login(page, manager, `/admin/comenzi/${memberOrder.id}`);
  const shipping = section(page, "shipping");
  const returns = section(page, "returns");
  const collect = shipping.locator("[data-pickup-collect-button]");
  await expect(collect).toHaveText("Marchează ridicată și încasată");
  // o singură acțiune, și nu în «Retururi»
  await expect(page.locator("[data-pickup-button]")).toHaveCount(0);
  await expect(returns.locator("[data-pickup-panel]")).toHaveCount(0);
  await expect(returns.getByRole("button")).toHaveCount(0);
  await expect(returns.locator("[data-order-return-window]")).toContainText(
    "Comanda nu e încă ridicată",
  );

  await collect.click();
  const dialog = page.getByRole("dialog");
  const amount = dialog.getByLabel("Suma încasată (lei)");
  await expect(amount).toHaveValue(lei(memberOrder.totalMinor));
  await expect(dialog.getByLabel("Referința din extras")).toHaveCount(0);
  await expect(dialog.locator("[data-pickup-difference]")).toHaveCount(0);
  // sumă diferită fără bifă: refuz de pe server, dialogul rămâne deschis
  await amount.fill(lei(memberOrder.totalMinor - 100));
  await expect(dialog.locator("[data-pickup-difference]")).toBeVisible();
  await dialog.getByRole("button", { name: "Marchează ridicată și încasată" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Suma diferă de totalul comenzii");
  expect((await readE2ePayments(memberOrder.number))!.payments.map((p) => p.status)).toEqual([
    "pending",
  ]);

  await amount.fill(lei(memberOrder.totalMinor));
  await expect(dialog.locator("[data-pickup-difference]")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Marchează ridicată și încasată" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(shipping.getByRole("status").last()).toHaveText(
    "Comanda a fost marcată ca ridicată și încasată.",
  );
  await expect(collect).toHaveCount(0);
  await expect(returns.locator("[data-order-return-window]")).toContainText(
    "Clientul poate cere retur până pe",
  );
  const paid = await readE2ePayments(memberOrder.number);
  expect(paid!.payments.map((p) => [p.status, p.amountMinor])).toEqual([
    ["paid", memberOrder.totalMinor],
  ]);
  const after = await readE2eOrder(memberOrder.number);
  expect(after).toMatchObject({ paymentStatus: "paid", fulfillmentStatus: "delivered" });
  // încasarea nu emite și nu stornează nimic
  expect(await readE2eInvoices(memberOrder.number)).toEqual(invoicesBefore);

  const client = await adminPage(browser, member, "/cont/puncte");
  await expect(client.locator("[data-points-pending]")).toContainText(
    `Comanda ${memberOrder.number}: 2 puncte, disponibile din `,
  );
  // în așteptare nu înseamnă acordat
  await expect(client.locator("[data-points-total]")).toHaveText("100");

  const download = await client.request.get("/api/account/export");
  expect(download.status()).toBe(200);
  const dump = (await download.json()) as {
    loyalty?: { balance: number; pending: Array<{ order: string; points: number }> };
  };
  expect(dump.loyalty?.balance).toBe(100);
  expect(dump.loyalty?.pending).toMatchObject([{ order: memberOrder.number, points: 2 }]);
  expect(JSON.stringify(dump)).not.toContain(`motiv intern ${tag}`);
  await client.context().close();
});

test("client fără cont: mesajul de cont sub total; Depozitul nu poate încasa la ridicare", async ({
  page,
  browser,
}) => {
  await openCheckout(page);
  await expect(noteUnderTotal(page)).toHaveText("Creează cont și primești 3 puncte");
  await pickupToPayment(page, emailOf("oaspete"));
  await step(page, "payment").locator('[data-method="cod"] input').check();
  await expect(pointsNote(page)).toHaveText("Creează cont și primești 3 puncte");
  guestOrder = await placeCod(page);

  const store = await adminPage(browser, warehouse, `/admin/comenzi/${guestOrder.id}`);
  await expect(store.locator("[data-pickup-needs-right]")).toBeVisible();
  await expect(store.locator("[data-pickup-collect-button]")).toHaveCount(0);
  await expect(store.locator("[data-pickup-button]")).toHaveCount(0);
  await store.context().close();
});

test("o sumă diferită, cu bifă: se înregistrează și comanda cere atenție", async ({ page }) => {
  await login(page, manager, `/admin/comenzi/${guestOrder.id}`);
  await page.locator("[data-pickup-collect-button]").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Suma încasată (lei)").fill(lei(guestOrder.totalMinor - 50));
  await dialog.getByLabel("Suma diferă de total: înregistrează totuși suma primită").check();
  await dialog.getByRole("button", { name: "Marchează ridicată și încasată" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#attention-title")).toContainText("Necesită atenție");
  await expect(page.locator("[data-pickup-collect-button]")).toHaveCount(0);
});

test("rambursarea returului: adminul vede înainte câte puncte se întorc", async ({
  page,
  browser,
}) => {
  const client = await adminPage(browser, member, `/cont/comenzi/${memberOrder.id}`);
  await client.getByRole("link", { name: "Solicită retur" }).click();
  await client.waitForURL(/\/cont\/retururi\/nou/);
  const line = client.locator("[data-return-line]").first();
  await line.getByRole("checkbox").check();
  await line.getByLabel(/Cantitate/).fill("1");
  await line.getByLabel("Motivul").selectOption("defective");
  await client.getByRole("button", { name: "Trimite cererea de retur" }).click();
  await client.locator("[data-return-confirm]").click();
  await client.waitForURL(/\/cont\/retururi\/(?!nou)[a-z0-9]+$/);
  const returnId = new URL(client.url()).pathname.split("/").pop() as string;
  await client.context().close();

  await login(page, manager, `/admin/comenzi/retururi/${returnId}`);
  await page.locator("[data-return-approve]").click();
  await page.locator("[data-return-confirm]").click();
  await page.getByLabel("Curier").fill("Curier Test");
  await page.getByLabel("Număr AWB").fill(`AWB-${tag}`);
  await page.locator("[data-return-awb-save]").click();
  await page.locator("[data-return-receive]").click();
  await page.locator("[data-return-confirm]").click();
  await expect(page.locator("[data-inspect-line]").first()).toBeVisible();
  await expect(page.locator("[data-return-points]")).toHaveCount(0);
  await page.locator("[data-return-inspect]").click();
  const points = page.locator("[data-return-points]");
  await expect(points).toContainText("Se întorc 100 de puncte clientului");
  await expect(points).toContainText("Reducerea din puncte aferentă: 100,00");
  // cu transport tastat, rândul se recere de la server și rămâne corect
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      (response.request().postData() ?? "").includes('"shipping":"1"'),
  );
  await page.getByLabel(/Transport rambursat manual/).fill("1");
  expect((await answered).status()).toBe(200);
});
