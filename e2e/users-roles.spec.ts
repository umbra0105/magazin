import { randomBytes } from "node:crypto";
import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Page,
  type Request,
} from "@playwright/test";
import {
  expireE2eInvitation,
  promoteE2eUser,
  readE2eRoleKeys,
  removeE2eCustomRoles,
  acceptedTerms,
} from "../packages/core/test/e2e-support";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";
import { waitForEmail } from "./support/mailpit";

/**
 * Utilizatori și roluri, pe build de producție: invitația din email până la cont, linkul folosit sau expirat, regulile
 * anti-escaladare (și prin cererea reală retrimisă cu altă sesiune), retragerea accesului cu sesiune deschisă, un rol
 * propriu și un client obișnuit. Conturile `e2e-*@example.test` se șterg la final; rolurile, după etichetă.
 */
const USERS = "/admin/setari/utilizatori";
const ROLES = "/admin/setari/roluri";
const tag = randomBytes(4).toString("hex");

interface Account {
  email: string;
  password: string;
}

const address = () => `e2e-${randomBytes(6).toString("hex")}@example.test`;
const secret = () => randomBytes(18).toString("base64url");

async function createAccount(
  request: APIRequestContext,
  baseURL: string,
  roleKey: string | null,
): Promise<Account> {
  const account = { email: address(), password: secret() };
  const response = await request.post(`${baseURL}/api/auth/sign-up/email`, {
    headers: { origin: baseURL, "x-forwarded-for": uniqueClientIp() },
    data: { ...(await acceptedTerms()), name: `Cont ${account.email.slice(4, 10)}`, ...account },
  });
  await expectResponseOk(response, "înregistrarea contului de test");
  await promoteE2eUser(account.email, roleKey);
  return account;
}

async function login(page: Page, account: Account, next: string) {
  await page.goto(`/autentificare?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Parolă", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Intră în cont" }).click();
  await page.waitForURL((url) => url.pathname === new URL(next, "http://x").pathname);
}

async function sessionFor(browser: Browser, baseURL: string, account: Account, next: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await login(page, account, next);
  return { context, page };
}

const staffRow = (page: Page, email: string) => page.locator(`[data-staff-row="${email}"]`);

interface Captured {
  url: string;
  headers: Record<string, string>;
  body: Buffer;
}

/** Oprește prima acțiune de server pornită de `trigger`, înainte să ajungă la server, și o întoarce. */
async function captureAction(
  page: Page,
  origin: string,
  trigger: () => Promise<void>,
): Promise<Captured> {
  let captured: Captured | undefined;
  const stop = async (sent: Request) => {
    const action = sent.headers()["next-action"];
    if (sent.method() !== "POST" || !action) return false;
    captured = {
      url: sent.url(),
      headers: {
        origin,
        "next-action": action,
        "content-type": sent.headers()["content-type"] ?? "text/plain;charset=UTF-8",
        accept: "text/x-component",
      },
      body: sent.postDataBuffer() ?? Buffer.alloc(0),
    };
    return true;
  };
  await page.route("**/*", async (route) => {
    if (await stop(route.request())) return route.abort();
    return route.continue();
  });
  await trigger();
  await expect.poll(() => captured !== undefined).toBe(true);
  await page.unroute("**/*");
  return captured!;
}

const replay = (page: Page, action: Captured) =>
  page.request.post(action.url, { headers: action.headers, data: action.body });

async function invite(page: Page, email: string, role: string) {
  await page.getByRole("button", { name: "Invită", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Rol").selectOption({ label: role });
  await dialog.getByRole("button", { name: "Trimite invitația" }).click();
  await expect(page.locator(`[data-invitation-row="${email}"]`)).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toHaveCount(0);
}

async function invitationLink(email: string): Promise<string> {
  const message = await waitForEmail(email, { subject: /Invitație în administrare/ });
  const match = /https?:\/\/[^\s\])"<>]+\/admin\/invitatie\/[A-Za-z0-9_-]+/.exec(message.text);
  if (!match) throw new Error("emailul de invitație nu are link");
  return match[0];
}

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.afterAll(async () => {
  await removeE2eCustomRoles(tag);
});

test("Owner invită un email, destinatarul își face contul și vede doar ce permite rolul; linkul folosit sau expirat nu mai merge", async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  const origin = baseURL as string;
  const owner = await createAccount(request, origin, "owner");
  await login(page, owner, USERS);

  const email = address();
  await invite(page, email, "Depozit");
  const link = await invitationLink(email);

  const guestContext = await browser.newContext({ baseURL: origin });
  const guest = await guestContext.newPage();
  const opened = await guest.goto(link);
  expect(opened?.headers()["cache-control"]).toContain("no-store");
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(guest.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText(
    "Creează contul de administrare",
  );
  await expect(guest.getByText(email)).toBeVisible();

  // formular gol: mesaje proprii, focus pe primul câmp greșit
  await guest.getByRole("button", { name: "Creează contul" }).click();
  await expect(guest.getByText("Scrie numele tău.")).toBeVisible();
  await expect(guest.getByLabel("Numele tău")).toBeFocused();

  const password = secret();
  await guest.getByLabel("Numele tău").fill("Coleg de probă");
  await guest.getByLabel("Parolă", { exact: true }).fill(password);
  await guest.getByRole("button", { name: "Creează contul" }).click();
  await expect(guest.locator("[data-invite-done]")).toBeVisible({ timeout: 30_000 });
  expect(await readE2eRoleKeys(email)).toEqual(["warehouse"]);

  // fără sesiune automată: se conectează normal
  await guest.goto("/admin");
  await expect(guest).toHaveURL(/\/autentificare/);
  await login(guest, { email, password }, "/admin");
  const nav = guest.getByRole("navigation", { name: "Navigare principală" });
  await expect(nav.getByRole("button", { name: "Produse", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Setări" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Utilizatori" })).toHaveCount(0);
  await guest.goto(USERS);
  await expect(guest).toHaveURL(/\/admin\/acces-interzis/);

  // același link, a doua oară
  const secondContext = await browser.newContext({ baseURL: origin });
  const second = await secondContext.newPage();
  await second.goto(link);
  await expect(second.locator("[data-invite-invalid]")).toBeVisible();

  // un link expirat spune exact același lucru
  const late = address();
  await page.reload();
  await invite(page, late, "Depozit");
  const lateLink = await invitationLink(late);
  await expireE2eInvitation(late);
  await second.goto(lateLink);
  await expect(second.locator("[data-invite-invalid]")).toBeVisible();
  await expect(second.getByRole("button", { name: "Creează contul" })).toHaveCount(0);
  await secondContext.close();
  await guestContext.close();
});

test("un Admin nu poate da rolul Owner și nu poate modifica un Owner, nici printr-o cerere directă", async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  const origin = baseURL as string;
  const owner = await createAccount(request, origin, "owner");
  const otherOwner = await createAccount(request, origin, "owner");
  const admin = await createAccount(request, origin, "admin");
  const manager = await createAccount(request, origin, "manager");

  await login(page, admin, USERS);
  await expect(staffRow(page, otherOwner.email).getByRole("button")).toHaveCount(0);
  await expect(staffRow(page, admin.email).getByRole("button")).toHaveCount(0);
  await expect(staffRow(page, admin.email)).toContainText("Tu");
  await staffRow(page, manager.email).getByRole("button", { name: "Schimbă rolurile" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox", { name: /^Manager/ })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: /^Owner/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // cererile reale le pornește un Owner; le oprim și le retrimitem cu sesiunea Adminului
  const boss = await sessionFor(browser, origin, owner, USERS);
  await staffRow(boss.page, manager.email)
    .getByRole("button", { name: "Schimbă rolurile" })
    .click();
  const choose = boss.page.getByRole("dialog");
  await choose.getByRole("checkbox", { name: /^Owner/ }).check();
  const grantOwner = await captureAction(boss.page, origin, () =>
    choose.getByRole("button", { name: "Salvează rolurile" }).click(),
  );
  await boss.page.reload();
  await staffRow(boss.page, otherOwner.email)
    .getByRole("button", { name: "Retrage accesul" })
    .click();
  const removeOwner = await captureAction(boss.page, origin, () =>
    boss.page.getByRole("dialog").getByRole("button", { name: "Retrage accesul" }).click(),
  );

  await replay(page, grantOwner);
  await replay(page, removeOwner);
  expect(await readE2eRoleKeys(manager.email)).toEqual(["manager"]);
  expect(await readE2eRoleKeys(otherOwner.email)).toEqual(["owner"]);

  // martorul: aceleași cereri, cu sesiunea Owner-ului, chiar schimbă
  await replay(boss.page, grantOwner);
  await replay(boss.page, removeOwner);
  await expect.poll(() => readE2eRoleKeys(manager.email)).toEqual(["manager", "owner"]);
  await expect.poll(() => readE2eRoleKeys(otherOwner.email)).toEqual([]);
  await boss.context.close();
});

test("accesul retras taie sesiunea deschisă în altă fereastră", async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  const origin = baseURL as string;
  const owner = await createAccount(request, origin, "owner");
  const colleague = await createAccount(request, origin, "manager");
  const other = await sessionFor(browser, origin, colleague, "/admin/produse");
  await expect(other.page.getByRole("heading", { level: 1 })).toBeVisible();

  await login(page, owner, USERS);
  await staffRow(page, colleague.email).getByRole("button", { name: "Retrage accesul" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("e deconectat");
  await dialog.getByRole("button", { name: "Retrage accesul" }).click();
  await expect(staffRow(page, colleague.email)).toHaveCount(0);
  expect(await readE2eRoleKeys(colleague.email)).toEqual([]);

  await other.page.goto("/admin/comenzi");
  await expect(other.page).toHaveURL(/\/autentificare/);
  await other.context.close();
});

test("un Admin își face un rol propriu doar cu permisiunile care se pot da", async ({
  page,
  request,
  baseURL,
}) => {
  const admin = await createAccount(request, baseURL as string, "admin");
  await login(page, admin, ROLES);
  await page.getByRole("link", { name: "Rol nou" }).click();

  const box = (permission: string) =>
    page.locator(`[data-permission="${permission}"] input[type="checkbox"]`);
  await expect(box("legal.publish")).toBeDisabled();
  await expect(page.locator('[data-permission="legal.publish"]')).toContainText("Doar Owner.");
  await expect(box("users.manage")).toBeDisabled();
  await expect(box("admin.access")).toBeChecked();
  await expect(box("admin.access")).toBeDisabled();

  const crumbs = page.getByRole("navigation", { name: "Poziția în pagină" });
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText("Rol nou");

  const name = `Sezonier ${tag}`;
  await page.getByLabel("Numele rolului").fill(name);
  await box("orders.read").check();
  await page.getByRole("button", { name: "Salvează rolul" }).click();
  await page.waitForURL((url) => /\/admin\/setari\/roluri\/(?!nou$)[^/]+$/.test(url.pathname));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  // firimitura are numele rolului, nu id-ul lui tehnic
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText(name);
  await expect(box("orders.read")).toBeChecked();
  await expect(box("orders.write")).not.toBeChecked();

  // rolurile de sistem sunt doar de citit
  await page.goto(ROLES);
  await page.getByRole("link", { name: "Depozit", exact: true }).click();
  await expect(page.getByText("Rol de sistem")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvează rolul" })).toHaveCount(0);

  // ștergerea rolului propriu, cu dialog
  await page.goto(ROLES);
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Șterge rolul" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Șterge rolul" }).click();
  await page.waitForURL((url) => url.pathname === ROLES);
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});

test("un client obișnuit nu ajunge la utilizatori și roluri", async ({
  page,
  request,
  baseURL,
}) => {
  const client = await createAccount(request, baseURL as string, null);
  await login(page, client, "/cont");
  for (const path of [USERS, ROLES, `${ROLES}/nou`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveText("Acces interzis");
    await expect(page.getByText("Contul tău nu are acces la zona de administrare.")).toBeVisible();
    await expect(page.locator("[data-staff-row], [data-role-row], [data-permission]")).toHaveCount(
      0,
    );
  }
});
