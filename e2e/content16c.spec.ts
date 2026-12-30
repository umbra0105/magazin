import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import {
  clearE2eSettings,
  promoteE2eUser,
  readE2eContactMessages,
  readE2eSetting,
  removeE2e16c,
  removeE2eProducts,
  seedE2eChosenProducts,
  setE2eFeatureFlag,
  setE2eSetting,
  acceptedTerms,
} from "../packages/core/test/e2e-support";
import { formatStoreDateTime } from "../packages/core/src/cms/store-datetime";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";

/**
 * Colecții, bannere programate, blog, întrebări frecvente și formularul de contact (Faza 16c), cap-coadă, pe build de
 * producție. Verificările publice NU reîncearcă acolo unde «imediat» dovedește invalidarea cache-ului; fiecare acțiune din
 * admin e întâi dovedită încheiată de o stare care apare doar după ea. Toate momentele sunt relative la ora curentă.
 *
 * Specul pornește flag-urile `blog` și `faq`, afișează bannere pe pagina de start și schimbă setările formularului: toate
 * sunt comune aplicației, iar la final le readuce.
 */
interface Account {
  email: string;
  password: string;
}

const tag = randomBytes(3).toString("hex");
const collectionSlug = `e2e-colectie-${tag}`;
const bannerName = `e2e-banner-${tag}`;
const bannerTitle = `Campanie ${tag}`;
const postTitle = `Articol ${tag}`;
const questions = [1, 2, 3].map((n) => `Întrebarea ${n} ${tag}?`);
const SETTINGS = [
  "contact.minFillSeconds",
  "contact.retentionDays",
  "company.contactHours",
] as const;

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
    data: { ...(await acceptedTerms()), name: "Cont E2E", email, password },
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

async function revalidate(appUrl: string, tags: string[]): Promise<void> {
  const send = createRemoteRevalidator({
    appUrl,
    appKey: process.env["APP_KEY"] ?? "",
    logger: {
      warn: (detail, message) => {
        throw new Error(`${message}: ${JSON.stringify(detail)}`);
      },
    },
  });
  await send(tags);
}

const text = async (request: APIRequestContext, path: string) => (await request.get(path)).text();
const status = async (request: APIRequestContext, path: string) =>
  (await request.get(path)).status();

/** Un moment relativ la acum, scris ca în admin (ora magazinului). */
async function storeTime(offsetMinutes: number): Promise<string> {
  const zone = (await readE2eSetting("regional.timezone")) as string | undefined;
  return formatStoreDateTime(
    new Date(Date.now() + offsetMinutes * 60_000),
    zone ?? "Europe/Bucharest",
  );
}

const saveStatus = (page: Page) => page.locator("[data-save-bar]").getByRole("status");

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.beforeAll(async ({ request, baseURL }) => {
  admin = await createAccount(request, baseURL as string, "admin");
  editor = await createAccount(request, baseURL as string, "editor");
  await setE2eFeatureFlag("blog", true);
  await setE2eFeatureFlag("faq", true);
});

test.afterAll(async ({ baseURL }) => {
  await setE2eFeatureFlag("blog", false);
  await setE2eFeatureFlag("faq", false);
  await clearE2eSettings(SETTINGS);
  await removeE2e16c(tag);
  await removeE2eProducts();
  await revalidate(baseURL as string, ["cms", "storefront-chrome", "catalog"]);
});

test("o colecție nouă cu trei produse ordonate le arată în ordinea aleasă", async ({
  page,
  baseURL,
}) => {
  const products = await seedE2eChosenProducts(tag, 3);
  await revalidate(baseURL as string, ["catalog"]);
  const [one, two, three] = products.map((p) => p.title) as [string, string, string];

  await login(page, admin, "/admin/produse/colectii/nou");
  await page.getByLabel("Nume", { exact: true }).fill(`Colecția ${tag}`);
  await page.getByLabel("Adresă", { exact: true }).fill(collectionSlug);
  await page.getByRole("button", { name: "Creează colecția" }).click();
  await page.waitForURL(/\/admin\/produse\/colectii\/(?!nou)[a-z0-9]+$/);

  const search = page.getByLabel("Caută după nume sau SKU");
  await search.fill(`ales ${tag}`);
  await search.press("Enter");
  await expect(page.locator("[data-product-results] li")).toHaveCount(3);
  for (const title of [one, two, three]) {
    await page.getByRole("button", { name: `Adaugă «${title}»` }).click();
  }
  await page.getByRole("button", { name: `Mută sus: ${three}` }).click();
  await page.getByRole("button", { name: `Mută sus: ${three}` }).click();
  await page.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(saveStatus(page)).toHaveText("Colecția a fost salvată.");

  await page.goto(`/colectie/${collectionSlug}`);
  const main = await page.getByRole("main").innerText();
  const shown = [one, two, three].sort((a, b) => main.indexOf(a) - main.indexOf(b));
  expect(main).toContain(one);
  expect(shown).toEqual([three, one, two]);
});

test("un banner de campanie programat nu se vede; activ se vede; expirat dispare", async ({
  page,
  request,
}) => {
  await login(page, admin, "/admin/continut/bannere/nou");
  await page.getByLabel("Nume intern").fill(bannerName);
  await page.getByLabel("Locul bannerului").selectOption({ label: "Deasupra paginii de start" });
  await page.getByLabel("Titlu", { exact: true }).fill(bannerTitle);
  await page.getByLabel("Începe la").fill(await storeTime(7 * 24 * 60));
  await page.getByLabel("Prioritate (0–1000)").fill("1000");
  await page.getByRole("button", { name: "Creează bannerul" }).click();
  const state = page.locator("[data-banner-status]");
  await expect(state).toHaveText("Programat");
  expect(await text(request, "/")).not.toContain(bannerTitle);

  await page.getByLabel("Începe la").fill(await storeTime(-120));
  await page.getByLabel("Se termină la").fill(await storeTime(7 * 24 * 60));
  await page.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(state).toHaveText("Activ");
  expect(await text(request, "/")).toContain(bannerTitle);

  await page.getByLabel("Se termină la").fill(await storeTime(-10));
  await page.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(state).toHaveText("Expirat");
  expect(await text(request, "/")).not.toContain(bannerTitle);
});

test("un articol programat nu se vede, publicat apare în blog și în sitemap; cu blogul oprit dă 404", async ({
  page,
  request,
}) => {
  await login(page, admin, "/admin/continut/blog/nou");
  await page.getByLabel("Titlu", { exact: true }).fill(postTitle);
  await page.getByRole("button", { name: "Creează ciorna" }).click();
  await page.waitForURL(/\/admin\/continut\/blog\/(?!nou)[a-z0-9]+$/);
  const slug = await page.getByLabel("Adresă", { exact: true }).inputValue();
  expect(slug).toContain(tag);
  await page.getByRole("textbox", { name: "Conținut" }).fill(`Textul articolului ${tag}`);

  await page.getByRole("button", { name: "Programează", exact: true }).click();
  await page.getByLabel("Data și ora publicării").fill(await storeTime(7 * 24 * 60));
  await page.getByRole("button", { name: "Programează articolul" }).click();
  const state = page.locator("[data-post-status]");
  await expect(state).toHaveText("Programat");
  expect(await text(request, "/blog")).not.toContain(postTitle);
  expect(await status(request, `/blog/${slug}`)).toBe(404);
  expect(await text(request, "/sitemap.xml")).not.toContain(`/blog/${slug}`);

  await page.getByRole("button", { name: "Publică acum" }).click();
  await expect(state).toHaveText("Publicat");
  expect(await text(request, "/blog")).toContain(postTitle);
  expect(await text(request, `/blog/${slug}`)).toContain(`Textul articolului ${tag}`);
  expect(await text(request, "/sitemap.xml")).toContain(`/blog/${slug}`);

  await setE2eFeatureFlag("blog", false);
  expect(await status(request, "/blog")).toBe(404);
  expect(await status(request, `/blog/${slug}`)).toBe(404);
  expect(await text(request, "/sitemap.xml")).not.toContain("/blog");
});

test("trei întrebări apar în acordeon; cu funcția oprită pagina dă 404", async ({
  page,
  request,
}) => {
  await login(page, admin, "/admin/continut/intrebari-frecvente");
  for (const question of questions) {
    await page.goto("/admin/continut/intrebari-frecvente/nou");
    await page.getByLabel("Întrebare", { exact: true }).fill(question);
    await page.getByLabel("Stare").selectOption({ label: "Publicată" });
    await page.getByRole("textbox", { name: "Răspuns" }).fill(`Răspuns la ${question}`);
    await page.getByRole("button", { name: "Creează întrebarea" }).click();
    await page.waitForURL((url) => url.pathname === "/admin/continut/intrebari-frecvente");
    await expect(page.locator(`[data-faq-row="${question}"]`)).toBeVisible();
  }

  await page.goto("/intrebari-frecvente");
  const first = page.getByRole("button", { name: questions[0] as string });
  const answer = page.getByText(`Răspuns la ${questions[0]}`, { exact: true });
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await expect(answer).toBeHidden();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(answer).toBeVisible();
  for (const question of questions) {
    await expect(page.getByRole("button", { name: question })).toBeVisible();
  }
  const html = await text(request, "/intrebari-frecvente");
  expect(html).toContain('"@type":"FAQPage"');
  expect(await text(request, "/sitemap.xml")).toContain("/intrebari-frecvente");

  await setE2eFeatureFlag("faq", false);
  expect(await status(request, "/intrebari-frecvente")).toBe(404);
  expect(await text(request, "/sitemap.xml")).not.toContain("/intrebari-frecvente");
});

/** Un vizitator cu IP propriu completează formularul și îl trimite; întoarce după mesajul de reușită. */
async function sendContact(browser: Browser, baseURL: string, email: string, trap = "") {
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() },
  });
  const page = await context.newPage();
  await page.goto("/contact");
  const form = page.locator("[data-contact-form]");
  await form.getByLabel("Nume", { exact: true }).fill("Vizitator de probă");
  await form.getByLabel("Email", { exact: true }).fill(email);
  await form.getByLabel("Mesaj", { exact: true }).fill(`Mesajul ${email}`);
  await form.getByRole("checkbox").check();
  if (trap) {
    await form.locator('input[name="website"]').evaluate((input, value) => {
      (input as HTMLInputElement).value = value;
    }, trap);
  }
  await form.getByRole("button", { name: "Trimite mesajul" }).click();
  await expect(page.locator("[data-contact-sent]")).toBeVisible();
  await context.close();
}

test("mesajul unui vizitator ajunge în căsuță; robotul și trimiterea prea rapidă nu", async ({
  page,
  browser,
  baseURL,
}) => {
  const human = `om-${tag}@example.test`;
  const robot = `robot-${tag}@example.test`;
  const hasty = `pripit-${tag}@example.test`;

  // timpul minim 0: un om «destul de lent»; apoi un minim pe care nicio completare automată nu-l atinge
  await setE2eSetting("contact.minFillSeconds", 0);
  await sendContact(browser, baseURL as string, human);
  await sendContact(browser, baseURL as string, robot, "https://robot.test");
  await setE2eSetting("contact.minFillSeconds", 60);
  await sendContact(browser, baseURL as string, hasty);
  expect(await readE2eContactMessages(tag)).toEqual([
    { email: human, status: "new" },
    { email: hasty, status: "spam" },
  ]);

  await login(page, admin, `/admin/continut/mesaje?q=${tag}`);
  await expect(page.locator("[data-message-row]")).toHaveCount(1);
  await page.locator(`[data-message-row="${human}"]`).getByRole("link").click();
  await expect(page.locator("[data-message-text]")).toHaveText(`Mesajul ${human}`);
  await page.getByRole("button", { name: "Marchează rezolvat" }).click();
  await expect(page.locator("[data-message-status]")).toHaveText("Rezolvat");
});

test("programul și durata păstrării din «Setări» → «Firmă» ajung pe pagina de contact", async ({
  page,
  request,
}) => {
  const hours = `Luni–Vineri ${tag}`;
  await login(page, admin, "/admin/setari/firma");
  await page.getByLabel("Programul de contact", { exact: true }).fill(hours);
  await page.getByLabel("Păstrarea mesajelor de contact (zile)").fill("400");
  await page.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect(saveStatus(page)).toHaveText("Salvat. Vitrina se reîmprospătează.");
  const html = await text(request, "/contact");
  expect(html).toContain(hours);
  expect(html).toContain("400 de zile");
});

test("fără drept pe mesaje (Editor de conținut), căsuța e refuzată și lipsește din meniu", async ({
  page,
}) => {
  await login(page, editor, "/admin/continut/pagini");
  const sidebar = page.getByRole("navigation", { name: "Navigare principală" });
  await expect(sidebar.getByRole("link", { name: "Bannere" })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Mesaje de contact" })).toHaveCount(0);
  await page.goto("/admin/continut/mesaje");
  await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
});
