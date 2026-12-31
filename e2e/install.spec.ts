import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  clearInstallRedis,
  createInstallDatabase,
  dropInstallDatabase,
  installDatabaseUrl,
  installRedisUrl,
  installSql,
} from "../packages/core/test/e2e-install-support";
import { formControls, holdScripts } from "./support/activation";
import { currentDocument, expectStrictPolicy, watchCsp, type CspWatch } from "./support/csp";
import { waitForEmail } from "./support/mailpit";
import { solidPng } from "./support/png";

/**
 * Asistentul de instalare `/install` (Faza 18c), pe o instalare NOUĂ și izolată: bază proprie (creată și ștearsă aici, nu
 * `ecom_test`), index Redis propriu, server propriu pe port propriu, dintr-o copie (fără cache) a build-ului E2E.
 * La început curăță orice rest al unei rulări oprite brusc.
 */
const PORT = 3102;
const BASE = `http://localhost:${PORT}`;
const CODE = randomBytes(24).toString("hex");
const PASSWORD = randomBytes(18).toString("base64url");
const tag = randomBytes(4).toString("hex");
const OWNER_EMAIL = `install-owner-${tag}@e2e.test`;
const SMTP_TEST = `install-smtp-${tag}@e2e.test`;
const COMPANY = `Firma Instalare ${tag} SRL`;
const STORE = `Magazin ${tag}`;

const root = process.cwd();
const webDir = resolve(root, "apps", "web");
const buildDir = resolve(webDir, ".next-e2e");
const distName = ".next-e2e-install";
const distDir = resolve(webDir, distName);

let server: ChildProcess | undefined;
let storageDir = "";

function stopServer(): void {
  if (!server?.pid || server.exitCode !== null) return;
  // doar procesul pornit aici, cu copiii lui
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  } else server.kill("SIGTERM");
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  rmSync(distDir, { recursive: true, force: true });
  await createInstallDatabase(root);

  expect(existsSync(buildDir), "build-ul E2E (.next-e2e) lipsește").toBe(true);
  cpSync(buildDir, distDir, {
    recursive: true,
    filter: (source) => !source.startsWith(`${buildDir}${sep}cache`),
  });
  storageDir = mkdtempSync(join(tmpdir(), "ecom-e2e-install-"));

  server = spawn(
    process.execPath,
    [resolve(webDir, "node_modules/next/dist/bin/next"), "start", "--port", String(PORT)],
    {
      cwd: webDir,
      stdio: "ignore",
      env: {
        ...process.env,
        NODE_ENV: "production",
        DATABASE_URL: installDatabaseUrl(),
        REDIS_URL: installRedisUrl(),
        APP_URL: BASE,
        APP_KEY: randomBytes(32).toString("base64"),
        INTERNAL_APP_ORIGIN: `http://127.0.0.1:${PORT}`,
        STORAGE_DRIVER: "local",
        STORAGE_LOCAL_PATH: storageDir,
        NEXT_DIST_DIR: distName,
        E2E_HARNESS: "1",
        INSTALL_CODE: CODE,
      },
    },
  );
  await expect
    .poll(
      async () =>
        fetch(`${BASE}/api/health`).then(
          (response) => response.status,
          () => 0,
        ),
      { timeout: 120_000 },
    )
    .toBe(200);
});

test.afterAll(async () => {
  stopServer();
  await dropInstallDatabase();
  await clearInstallRedis();
  rmSync(distDir, { recursive: true, force: true });
  if (storageDir) rmSync(storageDir, { recursive: true, force: true });
});

const step = (page: Page, name: string) => page.locator(`[data-install-step="${name}"]`);
const next = (page: Page) => page.getByRole("button", { name: "Continuă", exact: true });

/**
 * Deschide pasul cu JavaScript-ul ținut pe loc (`open`): formularele lui sunt inactive, iar cine scrie și apasă Enter nu pune
 * nimic în adresă. `fields` sunt câmpurile în care se încearcă scrisul, cu ce s-ar fi scris în ele.
 */
async function expectLockedUntilActive(
  page: Page,
  name: string,
  open: () => Promise<unknown>,
  fields: readonly (readonly [string, string])[] = [],
): Promise<void> {
  const release = await holdScripts(page);
  await open();
  await expect(step(page, name)).toBeVisible();
  const controls = await formControls(page);
  expect.soft(controls.forms, `${name}: formularul pasului`).toBeGreaterThan(0);
  expect.soft(controls.enabled, `${name}: active înainte de activare`).toEqual([]);
  expect.soft(controls.lookingActive, `${name}: inactive, dar fără stare vizibilă`).toEqual([]);
  for (const [field, value] of fields) {
    await step(page, name).locator(`input[name=${field}]`).click({ force: true });
    await page.keyboard.type(value);
  }
  if (fields.length > 0) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(700);
  }
  expect.soft(page.url(), `${name}: datele au ajuns în adresă`).toBe(`${BASE}/install`);
  await release();
  await expect(page.locator("[data-activating]")).toHaveCount(0);
}

const reloadLocked = (
  page: Page,
  name: string,
  fields: readonly (readonly [string, string])[] = [],
) =>
  expectLockedUntilActive(page, name, () => page.reload({ waitUntil: "domcontentloaded" }), fields);

async function enterCode(page: Page): Promise<void> {
  await page.goto(`${BASE}/install`);
  await step(page, "code").getByLabel("Codul de instalare").fill(CODE);
  await page.getByRole("button", { name: "Deschide asistentul" }).click();
  await expect(step(page, "requirements")).toBeVisible();
}

/** Pașii 3 și 4, care nu au nimic opțional. */
async function storeAndCompany(page: Page): Promise<void> {
  await expect(step(page, "store")).toBeVisible();
  await reloadLocked(page, "store", [["storeName", "Scris prea devreme"]]);
  await page.getByLabel("Denumirea magazinului").fill(STORE);
  await next(page).click();
  await expect(step(page, "company")).toBeVisible();
  await reloadLocked(page, "company", [["legalName", "Scris prea devreme"]]);
  await page.getByLabel("Denumirea firmei").fill(COMPANY);
  await page.getByLabel("CUI / CIF").fill("RO12345");
  await page.getByLabel("Email de contact").fill("contact@e2e.test");
  await next(page).click();
  await expect(step(page, "appearance")).toBeVisible();
  await reloadLocked(page, "appearance", [["accent", "123456"]]);
}

async function finalize(page: Page, email: string): Promise<void> {
  await expect(step(page, "finalize")).toBeVisible();
  await reloadLocked(page, "finalize", [
    ["name", "Administrator E2E"],
    ["email", email],
    ["password", PASSWORD],
    ["passwordConfirm", PASSWORD],
  ]);
  await page.getByLabel("Nume", { exact: true }).fill("Administrator E2E");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Parolă", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Repetă parola").fill(PASSWORD);
  await page.getByRole("button", { name: "Creează contul și încheie instalarea" }).click();
  await expect(page.locator("[data-install-finished]")).toBeVisible();
  // butonul de la final duce în administrare, nu în contul de client
  await expect(page.locator("[data-install-finished] a")).toHaveAttribute(
    "href",
    "/autentificare?next=%2Fadmin",
  );
}

async function expectClosed(page: Page): Promise<void> {
  const response = await page.goto(`${BASE}/install`);
  expect(response?.status()).toBe(404);
  await page.reload();
  await expect(page.locator("[data-install-step]")).toHaveCount(0);
  // o acțiune directă, cu originea corectă, tot 404
  for (const action of ["code", "store", "finalize", "upload"]) {
    const direct = await page.request.post(`${BASE}/api/install/${action}`, {
      headers: { origin: BASE },
      data: { code: CODE },
    });
    expect(direct.status(), action).toBe(404);
  }
}

/** Pe ecran îngust pagina nu se derulează lateral. */
async function fitsScreen(page: Page, where: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, where).toBeLessThanOrEqual(0);
}

let watch: CspWatch;
/** Erorile necapturate ale paginilor, inclusiv hidratarea React (#418): formulare imbricate, text diferit de cel de la server. */
let pageErrors: string[] = [];

test.beforeEach(async ({ context }) => {
  watch = await watchCsp(context);
  pageErrors = [];
  context.on("weberror", (event) => {
    pageErrors.push(`${event.page()?.url() ?? "?"}: ${event.error().message}`);
  });
});

test.afterEach(() => {
  expect(watch.violations).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("înainte de activare, formularul codului e inactiv, iar codul nu ajunge în adresă", async ({
  page,
}) => {
  await expectLockedUntilActive(
    page,
    "code",
    () => page.goto(`${BASE}/install`, { waitUntil: "domcontentloaded" }),
    [["code", CODE]],
  );
});

test("cod greșit: refuzat, fără sesiune; pagina are politica strictă și codul nu apare nicăieri", async ({
  page,
  context,
}) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto(`${BASE}/install`);
  expectStrictPolicy(currentDocument(watch).csp, "/install");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  await step(page, "code").getByLabel("Codul de instalare").fill("gresit-gresit-gresit-gresit");
  await page.getByRole("button", { name: "Deschide asistentul" }).click();
  await expect(page.getByText("Codul nu e corect.")).toBeVisible();
  await expect(step(page, "code")).toBeVisible();
  expect(await context.cookies()).toEqual([]);

  const direct = await page.request.post(`${BASE}/api/install/store`, {
    headers: { origin: BASE },
    data: {},
  });
  expect(direct.status()).toBe(401);
  expect(urls.join("\n")).not.toContain(CODE);
  expect(await page.content()).not.toContain(CODE);
});

test("parcurgere completă cu pașii opționali, reluare după reîncărcare, apoi 404", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  await enterCode(page);
  const [cookie] = await context.cookies();
  expect(cookie).toMatchObject({ name: "ecom_install", httpOnly: true, sameSite: "Strict" });
  expect(cookie?.value).not.toContain(CODE);
  expect(await page.content()).not.toContain(CODE);

  await expect(page.locator('[data-requirement][data-level="fail"]')).toHaveCount(0);
  await next(page).click();
  await expect(step(page, "store")).toBeVisible();

  // reluare: reîncărcarea revine la primul pas nefăcut
  await page.reload();
  await expect(step(page, "store")).toBeVisible();
  await expect(page.locator('li[aria-current="step"]')).toContainText("Magazin");
  await storeAndCompany(page);

  await page.getByLabel("Siglă (PNG, JPEG, WebP sau AVIF, cel mult 5 MB)").setInputFiles({
    name: "sigla.png",
    mimeType: "image/png",
    buffer: solidPng(240, 80, [20, 80, 140]),
  });
  await expect(step(page, "appearance").getByText("Încărcată.")).toBeVisible();
  await page.getByRole("radio", { name: "Bold" }).check();
  await next(page).click();

  await expect(step(page, "email")).toBeVisible();
  await reloadLocked(page, "email");
  await page.getByLabel("Server SMTP").fill("localhost");
  await page.getByLabel("Port", { exact: true }).fill(process.env["E2E_SMTP_PORT"] ?? "1025");
  await page.getByLabel("Adresa expeditorului").fill("magazin@e2e.test");
  await page.getByLabel("Trimite emailuri prin acest server").check();
  await page.getByRole("button", { name: "Salvează setările" }).click();
  await expect(page.getByText("Setările de email au fost salvate.")).toBeVisible();
  await page.getByLabel("Adresa de test").fill(SMTP_TEST);
  await page.getByRole("button", { name: "Trimite un email de test" }).click();
  await expect(page.getByText(`Emailul de test a fost trimis către ${SMTP_TEST}.`)).toBeVisible();
  await waitForEmail(SMTP_TEST);
  await page.getByRole("button", { name: "Sari peste / Continuă" }).click();

  await expect(step(page, "content")).toBeVisible();
  await reloadLocked(page, "content");
  await page.getByRole("checkbox", { name: /Instalează date demo/ }).check();
  await next(page).click();

  await finalize(page, OWNER_EMAIL);
  expect(await context.cookies()).toEqual([]);

  const [drafts] = await installSql<{ drafts: string; published: string }>(
    `SELECT count(*) FILTER (WHERE status = 'draft') AS drafts,
            count(*) FILTER (WHERE status = 'published') AS published
     FROM legal_document_version`,
  );
  expect(drafts).toEqual({ drafts: "6", published: "0" });
  await expectClosed(page);

  // contul creat intră în administrare; datele firmei sunt în subsolul vitrinei
  await page.goto(`${BASE}/autentificare?next=%2Fadmin`);
  await page.getByLabel("Email").fill(OWNER_EMAIL);
  await page.getByLabel("Parolă", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Intră în cont" }).click();
  await expect(page).toHaveURL(/\/admin/);
  await expect(page).not.toHaveURL(/autentificare/);
  await page.goto(`${BASE}/cautare`);
  await expect(page.getByRole("contentinfo")).toContainText(COMPANY);

  // datele demo se șterg dintr-o singură acțiune, cu confirmare
  await page.goto(`${BASE}/admin/setari/date-demo`);
  await page.getByRole("button", { name: "Șterge datele demo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Șterge", exact: true }).click();
  await expect(page.locator("[data-demo-result]")).toContainText("Produse șterse: 20");
  await page.goto(`${BASE}/admin`);
  await expect(page.getByRole("link", { name: "Date demo" })).toHaveCount(0);
});

test("fără pașii opționali, pe ecran îngust: email sărit, fără siglă, fără conținut și fără date demo", async ({
  page,
}) => {
  test.setTimeout(150_000);
  // o instalare nouă în aceeași bază: fără conturi cu rol și fără starea instalării
  await installSql("DELETE FROM user_role");
  await installSql("DELETE FROM setting WHERE key LIKE 'install.%'");
  await clearInstallRedis();

  await page.setViewportSize({ width: 390, height: 844 });
  await enterCode(page);
  await fitsScreen(page, "cerințe");
  await next(page).click();
  await expect(step(page, "store")).toBeVisible();
  await fitsScreen(page, "magazin");
  await storeAndCompany(page);
  await fitsScreen(page, "aspect");
  await next(page).click();
  await expect(step(page, "email")).toBeVisible();
  await fitsScreen(page, "email");
  await page.getByRole("button", { name: "Sari peste / Continuă" }).click();
  await expect(step(page, "content")).toBeVisible();
  await page.getByRole("checkbox", { name: /ciornele paginilor legale/ }).uncheck();
  await page.getByRole("checkbox", { name: /meniurile implicite/ }).uncheck();
  await next(page).click();
  await fitsScreen(page, "conținut");
  await finalize(page, `second-${OWNER_EMAIL}`);
  await fitsScreen(page, "încheiere");

  const [left] = await installSql<{ count: string }>(
    "SELECT count(*) FROM setting WHERE key = 'install.demoData'",
  );
  expect(left?.count).toBe("0");
  await expectClosed(page);
});
