import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { promoteE2eUser, removeE2eLegalVersions } from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";

/**
 * Paginile legale cu versiuni (Faza 16d), cap-coadă, pe build de producție. Fiecare acțiune din admin e întâi dovedită
 * încheiată de o stare care apare doar după ea.
 *
 * Specul publică pagini legale, ceea ce schimbă subsolul vitrinei și acordul de la comandă: la final golește versiunile din
 * baza de test (o versiune publicată nu se poate șterge altfel) și invalidează cache-ul.
 */
interface Account {
  email: string;
  password: string;
}

const tag = randomBytes(3).toString("hex");
const LIST = "/admin/continut/pagini-legale";
const TERMS = `${LIST}/terms`;
const draftText = `Condițiile de probă ${tag}.`;

let owner: Account;
let admin: Account;
let editor: Account;

async function createAccount(
  request: APIRequestContext,
  baseURL: string,
  roleKey: string,
): Promise<Account> {
  const email = `e2e-${randomBytes(5).toString("hex")}@example.test`;
  const password = randomBytes(18).toString("base64url");
  const response = await request.post(`${baseURL}/api/auth/sign-up/email`, {
    headers: { origin: baseURL, "x-forwarded-for": uniqueClientIp() },
    data: { name: "Cont E2E", email, password },
  });
  await expectResponseOk(response, "înregistrarea contului de test");
  await promoteE2eUser(email, roleKey);
  return { email, password };
}

async function login(page: Page, account: Account, next: string) {
  await page.goto(`/autentificare?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Parolă", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Intră în cont" }).click();
  await page.waitForURL((url) => url.pathname !== "/autentificare");
}

async function revalidate(appUrl: string): Promise<void> {
  const send = createRemoteRevalidator({
    appUrl,
    appKey: process.env["APP_KEY"] ?? "",
    logger: {
      warn: (detail, message) => {
        throw new Error(`${message}: ${JSON.stringify(detail)}`);
      },
    },
  });
  await send(["legal", "cms", "storefront-chrome"]);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Textul paginii" });
const saved = (page: Page) => page.locator("[data-legal-status]");
const announced = (page: Page) => page.locator("[data-legal-announcement]");
const warning = (page: Page) => page.locator("[data-legal-template-warning]");
const publishButton = (page: Page) =>
  page.getByRole("button", { name: "Publică versiunea", exact: true });
const reviewButton = (page: Page) =>
  page.getByRole("button", { name: "Marchează ca revizuit juridic" });

async function saveText(page: Page, text: string) {
  await body(page).fill(text);
  await page.getByRole("button", { name: "Salvează ciorna" }).click();
  await expect(saved(page)).toHaveText("Ciorna a fost salvată.");
}

async function markReviewed(page: Page) {
  await reviewButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Marchează ca revizuit juridic" });
  await dialog.getByLabel("Cine a revizuit sau o notă").fill(`Avocat de probă ${tag}`);
  await dialog.getByRole("button", { name: "Marchează revizuită" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("[data-legal-review]")).toContainText(`Avocat de probă ${tag}`);
}

async function openPublish(page: Page, version: number) {
  await publishButton(page).click();
  const dialog = page.getByRole("dialog", { name: `Publică versiunea ${version}` });
  await dialog.getByLabel("Ce s-a schimbat (nu apare public)").fill(`Schimbarea ${version} ${tag}`);
  await dialog.getByRole("button", { name: `Publică versiunea ${version}` }).click();
  return dialog;
}

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.beforeAll(async ({ request, baseURL }) => {
  owner = await createAccount(request, baseURL as string, "owner");
  admin = await createAccount(request, baseURL as string, "admin");
  editor = await createAccount(request, baseURL as string, "editor");
  await removeE2eLegalVersions();
  await revalidate(baseURL as string);
});

test.afterAll(async ({ baseURL }) => {
  await removeE2eLegalVersions();
  await revalidate(baseURL as string);
});

test("administratorul generează ciorna Termenilor, dar nu o poate marca revizuită sau publica", async ({
  page,
}) => {
  await login(page, admin, LIST);
  await expect(page.locator("[data-legal-row]")).toHaveCount(6);
  const row = page.locator('[data-legal-row="terms"]');
  await expect(row.locator('[data-legal-state="none"]')).toHaveText("Fără text");

  await row.getByRole("link").click();
  await page.waitForURL(`**${TERMS}`);
  await page.getByRole("button", { name: "Generează ciornă" }).click();
  await expect(announced(page)).toHaveText("Ciorna a fost generată.");
  await expect(warning(page)).toHaveText("Text template. Consultă un avocat înainte de lansare.");
  await expect(body(page)).not.toBeEmpty();
  await expect(page.locator('[data-legal-version="1"] [data-version-status]')).toHaveText("Ciornă");

  await expect(page.getByRole("button", { name: "Salvează ciorna" })).toBeVisible();
  await expect(publishButton(page)).toHaveCount(0);
  await expect(reviewButton(page)).toHaveCount(0);
  await expect(
    page.getByText("Doar proprietarul magazinului poate marca revizuirea și publica."),
  ).toBeVisible();
});

test("editorul de conținut nu ajunge la paginile legale și nici la previzualizarea lor", async ({
  page,
}) => {
  await login(page, editor, "/admin/continut/pagini");
  await expect(page.locator('nav a[href="/admin/continut/pagini-legale"]')).toHaveCount(0);
  await page.goto(LIST);
  await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
  await page.goto("/admin/previzualizare/pagini-legale/necunoscut");
  await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
});

test("proprietarul: fără revizuire nu se publică, cu loc necompletat se refuză, apoi versiunea 1 se publică", async ({
  page,
}) => {
  await login(page, owner, TERMS);
  await expect(publishButton(page)).toBeDisabled();
  await expect(
    page.getByText("Publicarea cere «revizuit juridic» pe textul salvat."),
  ).toBeVisible();

  // un loc necompletat: revizuirea se poate marca, publicarea o refuză serverul
  await saveText(page, `${draftText} [de completat: termen de probă]`);
  await markReviewed(page);
  await expect(warning(page)).toBeHidden();
  await expect(publishButton(page)).toBeEnabled();
  const refused = await openPublish(page, 1);
  await expect(refused.locator("[data-dialog-problem]")).toContainText("termen de probă");
  await refused.getByRole("button", { name: "Anulează" }).click();
  await expect(refused).toBeHidden();

  // textul schimbat șterge revizuirea: publicarea se închide la loc
  await saveText(page, draftText);
  await expect(warning(page)).toBeVisible();
  await expect(publishButton(page)).toBeDisabled();

  // previzualizarea: aceeași randare, într-o filă nouă, fără cache și fără indexare
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Previzualizează" }).click();
  const preview = await popup;
  await expect(preview.locator("[data-preview-banner]")).toContainText("ciornă nepublicată");
  await expect(preview.locator("[data-legal-page='terms']")).toContainText(draftText);
  await expect(preview.getByRole("heading", { level: 1 })).toHaveCount(1);
  const headers = (await page.context().request.get(preview.url())).headers();
  expect(headers["cache-control"]).toContain("no-store");
  expect(headers["x-robots-tag"]).toContain("noindex");
  await preview.close();

  await markReviewed(page);
  const dialog = await openPublish(page, 1);
  await expect(dialog).toBeHidden();
  await expect(announced(page)).toHaveText("Versiunea 1 a fost publicată.");
  await expect(page.locator('main [data-legal-state="published"]').first()).toHaveText(
    "Publicată (versiunea 1)",
  );
  await expect(page.locator('[data-legal-version="1"] [data-version-status]')).toHaveText(
    "Publicată",
  );

  // versiunea publicată se poate doar citi
  await page.locator('[data-legal-version="1"]').getByRole("link").click();
  await page.waitForURL(new RegExp(`${TERMS}/[a-z0-9]+$`));
  await expect(page.getByRole("main")).toContainText(draftText);
  await expect(page.getByRole("main")).toContainText(`Schimbarea 1 ${tag}`);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});
