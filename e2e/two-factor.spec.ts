import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { clearE2eSettings, readE2eSetting } from "../packages/core/test/e2e-support";
import { totpSecretFromUri } from "../packages/core/src/test-utils/totp";
import { totpCodeAt, totpStepAt } from "../packages/core/src/auth/totp";
import { createAccount, login, type Account } from "./support/card-flow";
import { watchCsp } from "./support/csp";

/**
 * Autentificarea în doi pași a administratorilor (Faza 20c), pe build de producție: activare, conectare cu cod, cod greșit,
 * cod de rezervă (o singură dată), dispozitiv de încredere, comutatorul «obligatorie», resetarea de către Owner și
 * dezactivarea. Rulează în proiectul `chromium-orders` (un fișier pe rând): comutatorul e comun întregii suite, iar pornit
 * ar trimite la configurare orice alt cont de admin din teste. La final revine la valoarea implicită.
 */
const SETTING = "auth.requireAdminTwoFactor";
const ACCOUNT_PAGE = "/admin/contul-meu";
const GATE = "/admin/doi-pasi";

test.describe.configure({ mode: "serial", timeout: 180_000 });

interface Enrolled {
  account: Account;
  secret: string;
  codes: string[];
  /** Ultimul pas TOTP folosit: un cod nu merge a doua oară. */
  usedStep: number;
}

let owner: Enrolled;
let manager: Enrolled;
let ownerContext: BrowserContext;

test.beforeAll(async ({ request, baseURL, browser }) => {
  const enrolled = async (role: string): Promise<Enrolled> => ({
    account: await createAccount(request, baseURL as string, role),
    secret: "",
    codes: [],
    usedStep: 0,
  });
  owner = await enrolled("owner");
  manager = await enrolled("manager");
  ownerContext = await browser.newContext({ baseURL: baseURL as string });
});

test.afterAll(async () => {
  await clearE2eSettings([SETTING]);
  await ownerContext?.close();
});

/**
 * Următorul cod nefolosit din fereastra acceptată de server (pasul curent ± 1). Așteaptă doar dacă toate sunt folosite;
 * pasul anterior nu se folosește în ultimele secunde, ca să nu iasă din fereastră până ajunge la server.
 */
async function nextCode(page: Page, user: Enrolled): Promise<string> {
  for (;;) {
    const now = Date.now();
    const current = totpStepAt(now);
    const earliest = 30_000 - (now % 30_000) > 8_000 ? current - 1 : current;
    const step = Math.max(earliest, user.usedStep + 1);
    if (step <= current + 1) {
      user.usedStep = step;
      return totpCodeAt(user.secret, step);
    }
    await page.waitForTimeout(1_000);
  }
}

/** Un cod de 6 cifre care sigur nu e valabil acum. */
function wrongCode(user: Enrolled): string {
  const current = totpStepAt(Date.now());
  const valid = [-2, -1, 0, 1, 2].map((offset) => totpCodeAt(user.secret, current + offset));
  return ["000000", "111111", "222222", "333333", "444444", "555555"].find(
    (code) => !valid.includes(code),
  )!;
}

async function submitPassword(page: Page, account: Account, next: string): Promise<void> {
  await page.goto(`/autentificare?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Parolă", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Intră în cont" }).click();
}

const codeStep = (page: Page) => page.locator("[data-two-factor-step]");
const verify = (page: Page) => page.getByRole("button", { name: "Verifică", exact: true });
const atPath = (path: string) => (url: URL) => url.pathname === path;

async function useBackupCode(page: Page, code: string): Promise<void> {
  await page.getByRole("button", { name: "Folosește un cod de rezervă" }).click();
  await codeStep(page).getByLabel("Cod de rezervă").fill(code);
  await verify(page).click();
}

/** Configurarea din pagina curentă: parolă, secretul afișat, un cod corect, codurile de rezervă. */
async function enroll(page: Page, user: Enrolled): Promise<void> {
  await page.getByLabel("Parola contului").fill(user.account.password);
  await page.getByRole("button", { name: "Configurează" }).click();
  await expect(page.locator("[data-two-factor-qr]")).toBeVisible();
  const key = (await page.locator("[data-two-factor-key]").innerText()).replace(/\s/g, "");
  user.secret = totpSecretFromUri(`otpauth://totp/e2e?secret=${key}`);

  const activate = page.getByRole("button", { name: "Activează" });
  await page.getByLabel("Codul de 6 cifre din aplicație").fill(wrongCode(user));
  await activate.click();
  await expect(page.locator("[data-problem]")).toContainText("Codul nu e corect");
  await page.getByLabel("Codul de 6 cifre din aplicație").fill(await nextCode(page, user));
  await activate.click();
  await expect(page.locator("[data-backup-code]")).toHaveCount(10);
  user.codes = await page.locator("[data-backup-code]").allInnerTexts();
}

async function freshContext(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL });
  return { context, page: await context.newPage() };
}

test("activarea cere parola și un cod corect; codurile de rezervă apar o singură dată", async () => {
  const watch = await watchCsp(ownerContext);
  const page = await ownerContext.newPage();
  await login(page, owner.account, ACCOUNT_PAGE);
  await expect(page.getByRole("heading", { level: 1, name: "Contul meu" })).toBeVisible();
  const state = page.locator("[data-two-factor-state]");
  await expect(state).toHaveText("Oprită");

  await page.getByLabel("Parola contului").fill("parola-gresita-123");
  await page.getByRole("button", { name: "Configurează" }).click();
  await expect(page.locator("[data-problem]")).toContainText("Parola nu e corectă.");

  await enroll(page, owner);
  await page.getByRole("button", { name: "Am păstrat codurile" }).click();
  await expect(state).toHaveText("Activă");
  await expect(page.locator("[data-backup-code]")).toHaveCount(0);
  await page.reload();
  await expect(state).toHaveText("Activă");
  await expect(page.locator("[data-backup-code]")).toHaveCount(0);
  await expect(page.locator("[data-two-factor-key]")).toHaveCount(0);
  expect(watch.violations).toEqual([]);
  await page.close();
});

test("conectarea cere codul: fără el nu există sesiune, un cod greșit e refuzat", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await freshContext(browser, baseURL as string);
  await submitPassword(page, owner.account, "/admin");
  await expect(codeStep(page)).toBeVisible();

  // fără cod nu există sesiune: adminul trimite la conectare
  const other = await context.newPage();
  await other.goto("/admin");
  await expect(other).toHaveURL(/\/autentificare/);
  await other.close();

  await codeStep(page).getByLabel("Cod de verificare").fill(wrongCode(owner));
  await verify(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Codul nu e corect" })).toBeVisible();
  await codeStep(page)
    .getByLabel("Cod de verificare")
    .fill(await nextCode(page, owner));
  await verify(page).click();
  await page.waitForURL(atPath("/admin"));
  await context.close();
});

test("un cod de rezervă intră o singură dată", async ({ browser, baseURL }) => {
  const code = owner.codes[0]!;
  const first = await freshContext(browser, baseURL as string);
  await submitPassword(first.page, owner.account, "/admin");
  await useBackupCode(first.page, code);
  await first.page.waitForURL(atPath("/admin"));
  await first.context.close();

  const second = await freshContext(browser, baseURL as string);
  await submitPassword(second.page, owner.account, "/admin");
  await useBackupCode(second.page, code);
  await expect(
    second.page.getByRole("alert").filter({ hasText: "Codul de rezervă nu e corect" }),
  ).toBeVisible();
  await expect(codeStep(second.page)).toBeVisible();
  await second.context.close();
});

test("dispozitivul de încredere: nebifat implicit; bifat, nu mai cere codul", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await freshContext(browser, baseURL as string);
  await submitPassword(page, owner.account, "/admin");
  const trust = page.getByRole("checkbox", { name: "Ține minte dispozitivul 30 de zile" });
  await expect(trust).not.toBeChecked();
  await trust.check();
  await useBackupCode(page, owner.codes[1]!);
  await page.waitForURL(atPath("/admin"));

  const signOut = await page.request.post("/api/auth/sign-out", {
    headers: { origin: baseURL as string },
    data: {},
  });
  expect(signOut.ok()).toBe(true);
  await submitPassword(page, owner.account, "/admin");
  await page.waitForURL(atPath("/admin"));
  await expect(codeStep(page)).toHaveCount(0);
  await context.close();
});

test("comutatorul «obligatorie»: administratorul fără 2FA doar o poate configura", async ({
  browser,
  baseURL,
  request,
}) => {
  const ownerPage = await ownerContext.newPage();
  await ownerPage.goto("/admin/setari/securitate");
  const toggle = ownerPage.locator(`[data-setting="${SETTING}"]`);
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await ownerPage.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(
    ownerPage.getByRole("status").filter({ hasText: "Setările de securitate au fost salvate." }),
  ).toBeVisible();
  expect(await readE2eSetting(SETTING)).toBe(true);

  const { context, page } = await freshContext(browser, baseURL as string);
  await submitPassword(page, manager.account, "/admin/produse");
  await page.waitForURL(atPath(GATE));
  await expect(
    page.getByRole("heading", { level: 1, name: "Configurează autentificarea în doi pași" }),
  ).toBeVisible();

  // verificat pe server: nici pagini, nici API de admin
  for (const path of ["/admin", "/admin/produse", ACCOUNT_PAGE]) {
    await page.goto(path);
    await expect(page).toHaveURL(atPath(GATE));
  }
  const api = await page.request.get("/api/admin/product-imports/template");
  expect([401, 403]).toContain(api.status());

  // clienții magazinului nu văd nimic nou
  const customer = await createAccount(request, baseURL as string, "support");
  const client = await freshContext(browser, baseURL as string);
  await login(client.page, customer, "/cont");
  await client.context.close();

  await enroll(page, manager);
  await page.getByRole("button", { name: "Am păstrat codurile" }).click();
  await page.waitForURL(atPath("/admin"));
  await page.goto(ACCOUNT_PAGE);
  await expect(page.locator("[data-two-factor-state]")).toHaveText("Activă");
  await expect(page.getByText("nu se poate dezactiva")).toBeVisible();
  await expect(page.locator("[data-disable]")).toHaveCount(0);
  await context.close();

  await ownerPage.goto("/admin/setari/securitate");
  await toggle.uncheck();
  await ownerPage.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(
    ownerPage.getByRole("status").filter({ hasText: "Setările de securitate au fost salvate." }),
  ).toBeVisible();
  expect(await readE2eSetting(SETTING)).toBe(false);
  await ownerPage.close();
});

test("Owner resetează 2FA altui cont: sesiunile se închid, intră doar cu parola", async ({
  browser,
  baseURL,
}) => {
  const managerSession = await freshContext(browser, baseURL as string);
  await submitPassword(managerSession.page, manager.account, "/admin");
  await useBackupCode(managerSession.page, manager.codes[0]!);
  await managerSession.page.waitForURL(atPath("/admin"));

  const page = await ownerContext.newPage();
  await page.goto("/admin/setari/utilizatori");
  const row = page.locator(`[data-staff-row="${manager.account.email}"]`);
  await expect(row.locator('[data-two-factor="on"]')).toBeVisible();
  // pe rândul propriu nu există resetare
  await expect(
    page
      .locator(`[data-staff-row="${owner.account.email}"]`)
      .getByRole("button", { name: "Resetează 2FA" }),
  ).toHaveCount(0);
  await row.getByRole("button", { name: "Resetează 2FA" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Resetează", exact: true }).click();
  await expect(row.locator('[data-two-factor="off"]')).toBeVisible({ timeout: 30_000 });
  await expect(row.getByRole("button", { name: "Resetează 2FA" })).toHaveCount(0);
  await page.close();

  await managerSession.page.goto("/admin");
  await expect(managerSession.page).toHaveURL(/\/autentificare/);
  await managerSession.context.close();

  const again = await freshContext(browser, baseURL as string);
  await login(again.page, manager.account, "/admin");
  await again.context.close();
});

test("dezactivarea cere parola și un cod; apoi conectarea nu mai cere codul", async ({
  browser,
  baseURL,
}) => {
  const page = await ownerContext.newPage();
  await page.goto(ACCOUNT_PAGE);
  const form = page.locator("[data-disable]");
  await form.getByLabel("Parola contului").fill(owner.account.password);
  await form.getByRole("button", { name: "Dezactivează" }).click();
  await expect(form.locator("[data-problem]")).toContainText("Scrie codul.");
  await form.getByLabel("Cod din aplicație sau cod de rezervă").fill(owner.codes[2]!);
  await form.getByRole("button", { name: "Dezactivează" }).click();
  await expect(page.locator("[data-two-factor-state]")).toHaveText("Oprită", { timeout: 30_000 });
  await page.close();

  const fresh = await freshContext(browser, baseURL as string);
  await login(fresh.page, owner.account, "/admin");
  await fresh.context.close();
});
