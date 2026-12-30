import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eSettings,
  promoteE2eUser,
  readE2eWithdrawals,
  removeE2eWithdrawals,
  setE2eSettings,
  acceptedTerms,
} from "../packages/core/test/e2e-support";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";

/**
 * Funcția de retragere din contract (OUG 34/2014 art. 11^1), cap-coadă, pe build de producție: legătura pe vitrină, doi pași
 * fără cont (și fără JavaScript), declarația în admin. Comanda scrisă nu există: se înregistrează oricum, marcată.
 */
const tag = randomBytes(3).toString("hex");
const LINK = "Retrageți-vă din contract aici";
const CONFIRM = "Confirmați retragerea";
const email = (who: string) => `retragere-${who}-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const SETTINGS = ["email.internalRecipients"];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await setE2eSettings({ "email.internalRecipients": [`echipa-${tag}@example.test`] });
});

test.afterAll(async () => {
  await removeE2eWithdrawals(tag);
  await clearE2eSettings(SETTINGS);
});

/** Fiecare test are IP-ul lui, ca limita pe adresa IP să nu se adune între reîncercări. */
test.use({ extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() } });

async function fill(page: Page, who: string, order = `INEXISTENT-${tag}`) {
  await page.getByLabel("Nume și prenume").fill("Ana Santinelă");
  await page.getByLabel("Numărul comenzii").fill(order);
  await page.getByLabel("Email pentru confirmare").fill(email(who));
  await page.getByLabel("Produsele de care te retragi (opțional)").fill("Pompa de 15 mc");
}

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("legătura de retragere e pe paginile vitrinei, la urmărire și la autentificare", async ({
  page,
}) => {
  for (const path of ["/", "/magazin", "/cos", "/contact", "/comanda/urmarire", "/autentificare"]) {
    await page.goto(path);
    const link = page.getByRole("link", { name: LINK }).first();
    await expect(link, path).toBeVisible();
    await expect(link, path).toHaveAttribute("href", "/retragere");
  }
});

test("fără cont, la 360 px: erori pe câmp, verificare, confirmare și înregistrare", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/retragere?comanda=1234");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Retragerea din contract");
  await expect(page.getByLabel("Numărul comenzii")).toHaveValue("1234");
  await page.getByLabel("Numărul comenzii").fill("");
  await page.getByRole("button", { name: "Continuă" }).click();
  await expect(page.getByText("Scrie numele și prenumele.")).toBeVisible();
  await expect(page.getByText("Scrie numărul comenzii.")).toBeVisible();
  await expect(page.getByText("Scrie adresa de email.")).toBeVisible();
  await expect(page.getByLabel("Nume și prenume")).toBeFocused();

  await fill(page, "telefon");
  await page.getByRole("button", { name: "Continuă" }).click();
  await expect(page.getByRole("button", { name: CONFIRM })).toBeVisible();
  await expect(page.locator("[data-withdrawal-summary]")).toContainText("Pompa de 15 mc");
  expect(await readE2eWithdrawals(tag)).toEqual([]);
  expect(await noSideScroll(page)).toBe(true);

  // «Modifică datele» păstrează ce s-a scris
  await page.getByRole("button", { name: "Modifică datele" }).click();
  await expect(page.getByLabel("Email pentru confirmare")).toHaveValue(email("telefon"));
  await page.getByRole("button", { name: "Continuă" }).click();

  await page.getByRole("button", { name: CONFIRM }).click();
  await expect(page.locator("[data-withdrawal-done]")).toBeVisible();
  await expect(page.locator("[data-withdrawal-number]")).not.toBeEmpty();
  await expect(page.locator("[data-withdrawal-time]")).toContainText(
    String(new Date().getFullYear()),
  );
  expect(await noSideScroll(page)).toBe(true);
  const saved = await readE2eWithdrawals(tag);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    email: email("telefon"),
    orderMatch: "not_found",
    templates: ["internal.withdrawal", "withdrawal.acknowledgment"],
  });
});

test("merge și fără JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL: baseURL ?? "",
    javaScriptEnabled: false,
    extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() },
  });
  const page = await context.newPage();
  await page.goto("/retragere");
  await fill(page, "fara-js");
  await page.getByRole("button", { name: "Continuă" }).click();
  await page.getByRole("button", { name: CONFIRM }).click();
  await expect(page.locator("[data-withdrawal-done]")).toBeVisible();
  expect((await readE2eWithdrawals(tag)).map((row) => row.email)).toContain(email("fara-js"));
  await context.close();
});

async function createOwner(request: APIRequestContext, baseURL: string) {
  const account = {
    email: `e2e-${randomBytes(5).toString("hex")}@example.test`,
    password: randomBytes(18).toString("base64url"),
  };
  const response = await request.post(`${baseURL}/api/auth/sign-up/email`, {
    headers: { origin: baseURL, "x-forwarded-for": uniqueClientIp() },
    data: { ...(await acceptedTerms()), name: "Cont E2E", ...account },
  });
  await expectResponseOk(response, "înregistrarea contului de test");
  await promoteE2eUser(account.email, "owner");
  return account;
}

test("adminul vede declarația, o deschide și o marchează ca prelucrată", async ({
  page,
  request,
  baseURL,
}) => {
  const owner = await createOwner(request, baseURL ?? "");
  await page.goto(`/autentificare?next=${encodeURIComponent("/admin/comenzi/retrageri")}`);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Parolă", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: "Intră în cont" }).click();
  await page.waitForURL((url) => url.pathname === "/admin/comenzi/retrageri");
  const [first] = await readE2eWithdrawals(`telefon-${tag}`);
  const row = page
    .locator("[data-withdrawal-row]")
    .filter({ has: page.getByRole("link", { name: String(first?.number), exact: true }) });
  await expect(row).toContainText("Comanda negăsită");
  await row.getByRole("link", { name: String(first?.number), exact: true }).click();
  await expect(page.locator("[data-admin-withdrawal]")).toContainText(email("telefon"));
  await page.getByLabel("Notă internă (opțional)").fill("Rambursare făcută");
  await page.getByRole("button", { name: "Marchează ca prelucrată" }).click();
  await expect(page.locator("[data-withdrawal-handled]")).toContainText("Rambursare făcută");
});
