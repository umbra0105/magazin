import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  createE2eRole,
  promoteE2eUser,
  removeE2eRole,
  restoreE2eCms,
  snapshotE2eCms,
  type E2eCmsSnapshot,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";
import { solidPng } from "./support/png";

/**
 * Paginile de conținut și meniurile (Faza 16a), cap-coadă, pe build de producție: ciorna nu se vede, publicarea apare
 * imediat (și în sitemap), retragerea o scoate imediat, adresele rezervate și legăturile periculoase sunt refuzate, o
 * imagine folosită într-o pagină nu se poate șterge, ordinea blocurilor se vede pe pagina de start.
 *
 * Verificările publice NU reîncearcă: «imediat după acțiune» dovedește invalidarea cache-ului (altfel pagina veche ar
 * rămâne până la expirare). Fiecare acțiune e întâi dovedită încheiată de mesajul ei din bara de salvare.
 *
 * Specul schimbă pagina de start și meniurile, comune întregii aplicații: le readuce la final.
 */
interface Account {
  email: string;
  password: string;
}

const READ_ROLE = "e2e-continut-citire";
const tag = randomBytes(3).toString("hex");
const slug = `e2e-pagina-${tag}`;
const pageTitle = `Pagina de probă ${tag}`;
const firstHeading = `Bloc cu imagine ${tag}`;
const changedHeading = `Titlu schimbat ${tag}`;
const bodyText = `Text liber ${tag}`;
const footerLabel = `Ghid ${tag}`;
const headerLabel = `Ofertă ${tag}`;
const homeTitle = `Titlu de probă ${tag}`;

const SAVED = "Ciorna a fost salvată.";
const PUBLISHED = "Pagina a fost publicată.";
const UNPUBLISHED = "Pagina a fost retrasă din publicare.";

let editor: Account;
let manager: Account;
let reader: Account;
let snapshot: E2eCmsSnapshot;
let editorUrl = "";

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

/** Dialogul deschis stă în suprafața adminului (docs/17), nu în `body`, unde ar lua stilul vitrinei. */
const dialogInAdmin = (page: Page) => page.locator('[data-surface="admin"] dialog[open]');

/** Invalidează cache-ul serverului după ce specul a scris direct în bază; un refuz pică testul. */
async function revalidateContent(appUrl: string): Promise<void> {
  const revalidate = createRemoteRevalidator({
    appUrl,
    appKey: process.env["APP_KEY"] ?? "",
    logger: {
      warn: (detail, message) => {
        throw new Error(`${message}: ${JSON.stringify(detail)}`);
      },
    },
  });
  await revalidate(["cms", "storefront-chrome"]);
}

const saveBar = (page: Page) => page.locator("[data-save-bar]");
const outcome = (page: Page) => saveBar(page).getByRole("status");

async function saveDraft(page: Page) {
  await page.getByRole("button", { name: "Salvează ciorna" }).click();
  await expect(outcome(page)).toHaveText(SAVED);
}

async function publish(page: Page) {
  await page.getByRole("button", { name: "Publică", exact: true }).click();
  await expect(outcome(page)).toHaveText(PUBLISHED);
}

const block = (page: Page, type: string) => page.locator(`li[data-block="${type}"]`);
const blockTypes = (page: Page) =>
  page
    .locator("li[data-block]")
    .evaluateAll((items) => items.map((i) => i.getAttribute("data-block")));

async function addBlock(page: Page, name: string) {
  await page.getByLabel("Tip de bloc").selectOption({ label: name });
  await page.getByRole("button", { name: "Adaugă bloc" }).click();
}

const publicStatus = async (request: APIRequestContext) => (await request.get(`/${slug}`)).status();
const sitemap = async (request: APIRequestContext) => (await request.get("/sitemap.xml")).text();
const home = async (request: APIRequestContext) => (await request.get("/")).text();

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.beforeAll(async ({ request, baseURL }) => {
  snapshot = await snapshotE2eCms();
  await createE2eRole(READ_ROLE, ["admin.access", "content.read"]);
  editor = await createAccount(request, baseURL as string, "editor");
  manager = await createAccount(request, baseURL as string, "manager");
  reader = await createAccount(request, baseURL as string, READ_ROLE);
});

test.afterAll(async ({ baseURL }) => {
  if (snapshot) {
    await restoreE2eCms(snapshot);
    await revalidateContent(baseURL as string);
  }
  await removeE2eRole(READ_ROLE);
});

test("fără drept de conținut (Manager), ecranele sunt refuzate și meniul nu are Conținut", async ({
  page,
}) => {
  await login(page, manager, "/admin");
  const sidebar = page.getByRole("navigation", { name: "Navigare principală" });
  await expect(sidebar.getByRole("button", { name: "Catalog" })).toBeVisible();
  await expect(sidebar.getByRole("button", { name: "Conținut" })).toHaveCount(0);
  for (const path of ["pagini", "pagini/nou", "meniuri"]) {
    await page.goto(`/admin/continut/${path}`);
    await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
  }
});

test("cu drept doar de citire, paginile și meniurile se văd, dar nu se pot modifica", async ({
  page,
}) => {
  await login(page, reader, "/admin/continut/pagini");
  await expect(page.getByRole("heading", { level: 1, name: "Pagini" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pagină nouă" })).toHaveCount(0);
  await page.locator('[data-page-row="home"]').getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Pagina de start" })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("doar de citire");
  await expect(page.getByRole("button", { name: "Salvează ciorna" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publică", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Adaugă bloc" })).toHaveCount(0);
  await expect(block(page, "hero").getByLabel("Titlu", { exact: true })).toBeDisabled();
  await page.goto("/admin/continut/pagini/nou");
  await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
  await page.goto("/admin/continut/meniuri");
  await expect(page.getByRole("heading", { level: 1, name: "Meniuri" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvează meniurile" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Adaugă element" })).toHaveCount(0);
});

test("pagină nouă cu două blocuri: adresa rezervată e refuzată, ciorna nu se vede, publicarea o arată", async ({
  page,
  request,
}) => {
  await login(page, editor, "/admin/continut/pagini");
  await page.getByRole("link", { name: "Pagină nouă" }).click();
  await page.getByLabel("Titlu", { exact: true }).fill(pageTitle);
  const address = page.getByLabel("Adresă", { exact: true });
  await address.fill("cos");
  await page.getByRole("button", { name: "Creează ciorna" }).click();
  await expect(page.getByText("Adresa «/cos» este folosită de magazin")).toBeVisible();
  await expect(address).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(/\/admin\/continut\/pagini\/nou$/);

  await address.fill(slug);
  await page.getByRole("button", { name: "Creează ciorna" }).click();
  await page.waitForURL(/\/admin\/continut\/pagini\/(?!nou$)[^/]+$/);
  await expect(page.getByRole("heading", { level: 1, name: pageTitle })).toBeVisible();
  editorUrl = new URL(page.url()).pathname;

  await addBlock(page, "Text cu imagine");
  await addBlock(page, "Text liber");
  await addBlock(page, "Bandă de beneficii");
  await expect(page.locator("li[data-block]")).toHaveCount(3);
  // ștergerea unui bloc cere confirmare în dialogul aplicației
  await page.getByRole("button", { name: "Șterge blocul 3. Bandă de beneficii" }).click();
  await page.getByRole("dialog", { name: "Ștergi blocul?" }).locator("[data-confirm]").click();
  await expect(page.locator("li[data-block]")).toHaveCount(2);

  const media = block(page, "textWithImage");
  await media.getByLabel("Titlu", { exact: true }).fill(firstHeading);
  await media.getByLabel("Text", { exact: true }).fill(`Descriere ${tag}`);

  // «Text liber»: scris și legat doar de la tastatură
  const text = block(page, "richText").getByRole("textbox", { name: "Textul" });
  await text.click();
  await page.keyboard.type(bodyText);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Shift+Tab");
  const toolbar = page.getByRole("toolbar", { name: "Formatarea textului" });
  await expect(toolbar.getByRole("button", { name: "Paragraf" })).toBeFocused();
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
  await expect(toolbar.getByRole("button", { name: "Link", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Legătură" });
  await expect(dialogInAdmin(page)).toHaveCount(1);
  const url = dialog.getByLabel("Adresa legăturii");
  await url.fill("javascript:alert(1)");
  await url.press("Enter");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(url).toHaveAttribute("aria-invalid", "true");
  await expect(text.locator("a")).toHaveCount(0);
  await url.fill("https://example.com/ghid");
  await url.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(text.locator('a[href="https://example.com/ghid"]')).toHaveText(bodyText);
  // Enter din dialog aplică legătura, nu salvează pagina
  await expect(outcome(page)).toHaveText("");

  await saveDraft(page);
  expect(await publicStatus(request)).toBe(404);
  expect(await sitemap(request)).not.toContain(`/${slug}`);

  await publish(page);
  expect(await publicStatus(request)).toBe(200);
  expect(await sitemap(request)).toContain(`/${slug}`);
  await expect(page.getByRole("link", { name: "Vezi pagina publicată" })).toHaveAttribute(
    "href",
    `/${slug}`,
  );

  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: pageTitle })).toBeVisible();
  await expect(page.getByRole("heading", { name: firstHeading })).toBeVisible();
  const link = page.getByRole("link", { name: bodyText });
  await expect(link).toHaveAttribute("href", "https://example.com/ghid");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("rel", /noreferrer/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    new RegExp(`/${slug}$`),
  );
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
});

test("ciorna modificată nu schimbă pagina publică; «noindex» publicat scoate pagina din sitemap", async ({
  page,
  request,
}) => {
  await login(page, editor, editorUrl);
  await block(page, "textWithImage").getByLabel("Titlu", { exact: true }).fill(changedHeading);
  await saveDraft(page);
  await expect(page.locator("[data-unpublished-changes]")).toBeVisible();
  const before = await (await request.get(`/${slug}`)).text();
  expect(before).toContain(firstHeading);
  expect(before).not.toContain(changedHeading);

  const noindex = page.getByRole("checkbox", { name: /Nu indexa pagina/ });
  await noindex.check();
  await publish(page);
  await expect(page.locator("[data-unpublished-changes]")).toHaveCount(0);
  const after = await (await request.get(`/${slug}`)).text();
  expect(after).toContain(changedHeading);
  expect(after).toMatch(/<meta name="robots" content="noindex/);
  expect(await sitemap(request)).not.toContain(`/${slug}`);

  await noindex.uncheck();
  await publish(page);
  expect(await (await request.get(`/${slug}`)).text()).not.toMatch(
    /<meta name="robots" content="noindex/,
  );
  expect(await sitemap(request)).toContain(`/${slug}`);
});

test("meniurile: legătura periculoasă e refuzată; pagina adăugată în subsol și adresa din meniul de sus se văd", async ({
  page,
  request,
}) => {
  await login(page, editor, "/admin/continut/meniuri");
  const footer = page.locator('[data-menu="footer-info"]');
  await footer.getByRole("button", { name: "Adaugă element" }).click();
  const item = footer.locator("li[data-menu-item]").last();
  await item.getByLabel("Tip de legătură").selectOption({ label: "Pagină" });
  await item.getByRole("button", { name: "Alege ținta" }).click();
  const picker = page.getByRole("dialog", { name: "Alege: Pagină" });
  await expect(dialogInAdmin(page)).toHaveCount(1);
  await picker.getByLabel("Caută după nume").fill(pageTitle);
  await picker.getByRole("button", { name: "Caută", exact: true }).click();
  await picker.getByRole("button", { name: `Alege ${pageTitle}` }).click();
  await expect(picker).toBeHidden();
  await footer
    .locator("li[data-menu-item]")
    .last()
    .getByLabel("Etichetă", { exact: true })
    .fill(footerLabel);

  const header = page.locator('[data-menu="header-extra"]');
  await header.getByRole("button", { name: "Adaugă element" }).click();
  const extra = header.locator("li[data-menu-item]").last();
  await extra.getByLabel("Etichetă", { exact: true }).fill(headerLabel);
  const address = header.locator("li[data-menu-item]").last().getByLabel("Adresa", { exact: true });
  await address.fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Salvează meniurile" }).click();
  await expect(saveBar(page).locator("[data-problem]")).toBeVisible();
  await expect(address).toHaveAttribute("aria-invalid", "true");
  expect(await home(request)).not.toContain("javascript:alert(1)");

  await address.fill("/magazin");
  await page.getByRole("button", { name: "Salvează meniurile" }).click();
  await expect(outcome(page)).toHaveText("Meniurile au fost salvate.");

  await page.goto("/");
  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: footerLabel }),
  ).toHaveAttribute("href", `/${slug}`);
  const extraLink = page.locator("[data-mega-extra]").getByRole("link", { name: headerLabel });
  await page.getByRole("banner").getByRole("button", { name: "Produse" }).click();
  await expect(extraLink).toBeVisible();
  await expect(extraLink).toHaveAttribute("href", "/magazin");
});

test("retragerea: 404 imediat, pagina pleacă din sitemap și din subsol, iar administrarea arată «țintă lipsă»", async ({
  page,
  request,
}) => {
  await login(page, editor, editorUrl);
  expect(await home(request)).toContain(footerLabel);
  await page.getByRole("button", { name: "Retrage din publicare" }).click();
  await page
    .getByRole("dialog", { name: "Retragi pagina din publicare?" })
    .locator("[data-confirm]")
    .click();
  await expect(outcome(page)).toHaveText(UNPUBLISHED);
  expect(await publicStatus(request)).toBe(404);
  expect(await sitemap(request)).not.toContain(`/${slug}`);
  const after = await home(request);
  expect(after).not.toContain(footerLabel);
  expect(after).toContain(headerLabel);
  await expect(page.getByRole("link", { name: "Vezi pagina publicată" })).toHaveCount(0);

  await page.goto("/admin/continut/meniuri");
  const row = page.locator(`[data-menu="footer-info"] li[data-menu-item="${footerLabel}"]`);
  await expect(row.locator("[data-missing-target]")).toHaveText("țintă lipsă");
});

test("pagina de start: imaginea din Media apare după publicare și fișierul nu se mai poate șterge", async ({
  page,
  request,
  baseURL,
}) => {
  const origin = baseURL as string;
  const fileName = `hero-${tag}.png`;
  await login(page, editor, "/admin/media");
  await expect
    .poll(
      async () => {
        // 503 = limita globală de decodări: se reîncearcă
        const response = await page.request.post(`${origin}/api/media`, {
          headers: { origin, "x-file-name": fileName },
          data: solidPng(960, 540, [30, 90, 150]),
        });
        return response.status();
      },
      { timeout: 60_000, intervals: [2000] },
    )
    .toBe(201);
  await expect(async () => {
    await page.goto(`/admin/media?q=${tag}`);
    await expect(page.locator("[data-media-card]").getByText("Gata", { exact: true })).toHaveCount(
      1,
      { timeout: 2000 },
    );
  }).toPass({ timeout: 90_000 });

  await page.goto("/admin/continut/pagini");
  const row = page.locator('[data-page-row="home"]');
  await expect(row).toContainText("Pagina de start");
  await row.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Pagina de start" })).toBeVisible();
  // pagina de start nu se retrage și nu se șterge
  await expect(page.getByRole("button", { name: "Retrage din publicare" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Șterge pagina" })).toHaveCount(0);
  const homeEditor = new URL(page.url()).pathname;

  const hero = block(page, "hero");
  await hero.getByLabel("Titlu", { exact: true }).fill(homeTitle);
  await hero.getByRole("button", { name: "Alege imaginea" }).click();
  const picker = page.getByRole("dialog");
  await expect(dialogInAdmin(page)).toHaveCount(1);
  await picker.getByLabel("Caută după nume, text alternativ sau tag").fill(tag);
  await picker.getByRole("button", { name: "Caută", exact: true }).click();
  await picker.getByRole("button", { name: new RegExp(`^(Alege )?hero-${tag}`) }).click();
  await picker.getByRole("button", { name: "Alege 1 imagine" }).click();
  await expect(picker).toBeHidden();
  // închiderea selectorului nu salvează pagina
  await expect(outcome(page)).toHaveText("");
  await hero.getByLabel("Text alternativ (obligatoriu)").fill(`Imagine ${tag}`);

  await saveDraft(page);
  expect(await home(request)).not.toContain(homeTitle);
  await publish(page);
  expect(await home(request)).toContain(homeTitle);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(homeTitle);
  const image = page.getByRole("img", { name: `Imagine ${tag}` });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  await page.goto(`/admin/media?q=${tag}`);
  await page.getByRole("button", { name: `Deschide ${fileName}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Șterge…" }).click();
  await page.getByRole("button", { name: "Șterge definitiv" }).click();
  const refusal = page.getByRole("dialog", { name: "Fișierul este folosit" });
  await expect(refusal.getByRole("link", { name: "Pagina de start" })).toHaveAttribute(
    "href",
    homeEditor,
  );
  await expect(refusal.getByRole("button", { name: "Șterge definitiv" })).toHaveCount(0);
  await refusal.getByRole("button", { name: "Anulează" }).click();
  await page.goto(`/admin/media?q=${tag}`);
  await expect(page.locator("[data-media-card]")).toHaveCount(1);
});

test("«Mută jos» schimbă ordinea blocurilor pe pagina de start, după publicare", async ({
  page,
}) => {
  const hero = () => page.getByRole("heading", { level: 1, name: homeTitle });
  const benefits = () => page.locator('[aria-label="De ce să alegi acest magazin"]').first();
  const top = async (locator: ReturnType<typeof benefits>) => (await locator.boundingBox())?.y ?? 0;

  await page.goto("/");
  expect(await top(hero())).toBeLessThan(await top(benefits()));

  await login(page, editor, "/admin/continut/pagini");
  await page.locator('[data-page-row="home"]').getByRole("link").click();
  await expect(page.locator("li[data-block]").first()).toHaveAttribute("data-block", "hero");
  await page.getByRole("button", { name: "Mută jos: 1. Hero" }).click();
  expect((await blockTypes(page)).slice(0, 2)).toEqual(["benefitsBar", "hero"]);
  await publish(page);

  await page.goto("/");
  await expect(hero()).toBeVisible();
  expect(await top(benefits())).toBeLessThan(await top(hero()));
});
