import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  E2E_COST_SENTINEL,
  createE2eRole,
  promoteE2eUser,
  removeE2eBlockPresets,
  removeE2eProducts,
  removeE2eRole,
  restoreE2eCms,
  seedE2eChosenProducts,
  setE2eProductStatus,
  snapshotE2eCms,
  type E2eCmsSnapshot,
  acceptedTerms,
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
 * Faza 16b: o pagină dintr-un șablon, previzualizarea ciornei (doar cu sesiune și drept), blocurile salvate (copii
 * independente, fișiere protejate), produsele alese manual și aplicarea unui șablon pe pagina de start (publicul se
 * schimbă doar la «Publică»).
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
const templateSlug = `e2e-sablon-${tag}`;
const aboutSlug = `e2e-despre-${tag}`;
const presetName = `e2e-bloc-${tag}`;
const renamedPreset = `e2e-livrare-${tag}`;
const imagePreset = `e2e-poza-${tag}`;
const presetText = `Livrare în toată țara ${tag}`;

const SAVED = "Ciorna a fost salvată.";
const PUBLISHED = "Pagina a fost publicată.";
const UNPUBLISHED = "Pagina a fost retrasă din publicare.";

let editor: Account;
let manager: Account;
let reader: Account;
let snapshot: E2eCmsSnapshot;
let editorUrl = "";
let templateEditor = "";
let aboutEditor = "";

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

/** Dialogul deschis stă în suprafața adminului (docs/17), nu în `body`, unde ar lua stilul vitrinei. */
const dialogInAdmin = (page: Page) => page.locator('[data-surface="admin"] dialog[open]');

/** Invalidează cache-ul serverului după ce specul a scris direct în bază; un refuz pică testul. */
async function revalidateContent(
  appUrl: string,
  tags: string[] = ["cms", "storefront-chrome"],
): Promise<void> {
  const revalidate = createRemoteRevalidator({
    appUrl,
    appKey: process.env["APP_KEY"] ?? "",
    logger: {
      warn: (detail, message) => {
        throw new Error(`${message}: ${JSON.stringify(detail)}`);
      },
    },
  });
  await revalidate(tags);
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
  await removeE2eBlockPresets(tag);
  if (snapshot) {
    await restoreE2eCms(snapshot);
    await removeE2eProducts();
    await revalidateContent(baseURL as string, ["cms", "storefront-chrome", "catalog"]);
  }
  await removeE2eRole(READ_ROLE);
});

test("fără drept de conținut (Manager), ecranele sunt refuzate; din conținut are doar mesajele de contact (la «Clienți»)", async ({
  page,
}) => {
  await login(page, manager, "/admin/continut");
  // adresa de conținut îl duce direct la mesaje (drept propriu, `contact.read`)
  await expect(page).toHaveURL(/\/admin\/continut\/mesaje$/);
  const sidebar = page.getByRole("navigation", { name: "Navigare principală" });
  await expect(sidebar.getByRole("button", { name: "Produse", exact: true })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Mesaje de contact" })).toBeVisible();
  for (const name of ["Pagini", "Meniuri", "Blocuri salvate", "Bannere"]) {
    await expect(sidebar.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
  for (const path of ["pagini", "pagini/nou", "meniuri", "blocuri"]) {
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
  await page.goto("/admin/continut/blocuri");
  await expect(page.getByRole("heading", { level: 1, name: /^Blocuri salvate/ })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("doar de citire");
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

// ---------------------------------------------------------------- Faza 16b

async function createPage(page: Page, title: string, address: string, template?: string) {
  await page.goto("/admin/continut/pagini/nou");
  await page.getByLabel("Titlu", { exact: true }).fill(title);
  await page.getByLabel("Adresă", { exact: true }).fill(address);
  if (template) await page.getByRole("radio", { name: template, exact: true }).check();
  await page.getByRole("button", { name: "Creează ciorna" }).click();
  await page.waitForURL(/\/admin\/continut\/pagini\/(?!nou$)[^/]+$/);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return new URL(page.url()).pathname;
}

const previewPath = (editorPath: string) =>
  editorPath.replace("/admin/continut/pagini/", "/admin/previzualizare/pagini/");

/** Textul conținutului principal, cum îl citește vizitatorul (spațiile strânse). */
const mainText = async (page: Page) =>
  (await page.locator("main").innerText()).replace(/\s+/g, " ").trim();

const confirmIn = (page: Page, title: string) =>
  page.getByRole("dialog", { name: title }).locator("[data-confirm]").click();

async function uploadImage(page: Page, origin: string, fileName: string, query: string) {
  await expect
    .poll(
      async () => {
        // 503 = limita globală de decodări: se reîncearcă
        const response = await page.request.post(`${origin}/api/media`, {
          headers: { origin, "x-file-name": fileName },
          data: solidPng(640, 480, [120, 60, 30]),
        });
        return response.status();
      },
      { timeout: 60_000, intervals: [2000] },
    )
    .toBe(201);
  await expect(async () => {
    await page.goto(`/admin/media?q=${query}`);
    await expect(page.locator("[data-media-card]").getByText("Gata", { exact: true })).toHaveCount(
      1,
      { timeout: 2000 },
    );
  }).toPass({ timeout: 90_000 });
}

test("o pagină nouă din șablonul «Catalog» pornește cu blocurile lui", async ({ page }) => {
  await login(page, editor, "/admin/continut/pagini");
  templateEditor = await createPage(page, `Din șablon ${tag}`, templateSlug, "Catalog");
  expect(await blockTypes(page)).toEqual([
    "products",
    "products",
    "featuredCategories",
    "benefitsBar",
    "brands",
  ]);
});

test("«Previzualizează ciorna»: doar cu sesiune și drept, neindexată, fără cache, egală cu pagina publicată", async ({
  page,
  browser,
  request,
}) => {
  const title = `Titlu doar în ciornă ${tag}`;
  await login(page, editor, templateEditor);
  // titlul paginii (blocurile șablonului au și ele câmpul «Titlu»)
  await page.locator("#page-title").fill(title);
  // cu modificări nesalvate nu se deschide nimic: întâi se salvează
  await expect(page.getByRole("button", { name: "Previzualizează ciorna" })).toBeDisabled();
  await expect(page.locator("[data-preview-hint]")).toHaveText(
    "Salvează ciorna ca să vezi modificările.",
  );
  await expect(page.getByRole("link", { name: "Previzualizează ciorna" })).toHaveCount(0);
  await saveDraft(page);
  const [tab] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: "Previzualizează ciorna" }).click(),
  ]);
  await expect(tab.locator("[data-preview-banner]")).toContainText(
    "Previzualizare — conținut nepublicat",
  );
  await expect(tab.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(tab.locator("[data-consent-banner]")).toHaveCount(0);

  const path = previewPath(templateEditor);
  const own = await page.request.get(path);
  expect(own.status()).toBe(200);
  expect(own.headers()["cache-control"]).toContain("no-store");
  expect(own.headers()["x-robots-tag"]).toContain("noindex");
  const ownHtml = await own.text();
  expect(ownHtml).toContain(title);
  expect(ownHtml).toMatch(/<meta name="robots" content="[^"]*noindex/);

  // fără sesiune: redirecționare la autentificare, fără nimic din ciornă
  const anonymous = await request.get(path, { maxRedirects: 0 });
  expect(anonymous.status()).toBeGreaterThanOrEqual(300);
  expect(anonymous.status()).toBeLessThan(400);
  expect(anonymous.headers()["location"]).toContain("/autentificare");
  expect(await anonymous.text()).not.toContain(title);
  expect(await (await request.get(path)).text()).not.toContain(title);
  // cu sesiune, dar fără drept de conținut
  const other = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() },
  });
  const outsider = await other.newPage();
  await login(outsider, manager, "/admin");
  await outsider.goto(path);
  await expect(outsider).toHaveURL(/\/admin\/acces-interzis$/);
  await expect(outsider.getByText(title)).toHaveCount(0);
  await other.close();
  // ciorna nu a ajuns public
  expect((await request.get(`/${templateSlug}`)).status()).toBe(404);
  const map = await sitemap(request);
  expect(map).not.toContain(templateSlug);
  expect(map).not.toContain("previzualizare");

  await publish(page);
  await tab.reload();
  await expect(tab.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const preview = await mainText(tab);
  await tab.goto(`/${templateSlug}`);
  await expect(tab.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(tab.locator("[data-preview-banner]")).toHaveCount(0);
  expect(await mainText(tab)).toBe(preview);
  await tab.close();
});

test("blocuri salvate: card restrâns și duplicat, salvare, inserare ca o copie, redenumire, ștergere", async ({
  page,
}) => {
  await login(page, editor, templateEditor);
  await addBlock(page, "Text liber");
  const card = page.locator("li[data-block]").nth(5);
  const textbox = card.getByRole("textbox", { name: "Textul" });
  await textbox.click();
  await page.keyboard.type(presetText);
  const toggle = card.getByRole("button", { name: "Câmpurile blocului 6. Text liber" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(textbox).toBeHidden();
  await expect(card.locator("[data-block-summary]")).toHaveText(presetText);
  await toggle.click();
  await expect(textbox).toBeVisible();

  await card.getByRole("button", { name: "Duplică blocul 6. Text liber" }).click();
  await expect(page.locator("li[data-block]")).toHaveCount(7);
  await expect(
    page.locator("li[data-block]").nth(6).getByRole("textbox", { name: "Textul" }),
  ).toHaveText(presetText);

  const save = async (name: string) => {
    await card.getByRole("button", { name: "Salvează ca bloc salvat: 6. Text liber" }).click();
    const dialog = page.getByRole("dialog", { name: "Salvează ca bloc salvat" });
    await expect(dialogInAdmin(page)).toHaveCount(1);
    await dialog.getByLabel("Numele blocului salvat").fill(name);
    await dialog.getByRole("button", { name: "Salvează blocul" }).click();
    return dialog;
  };
  const first = await save(presetName);
  await expect(first).toBeHidden();
  await expect(outcome(page)).toHaveText(`Blocul a fost salvat ca «${presetName}».`);
  const again = await save(presetName);
  await expect(again.locator('[data-field-error="name"]')).toContainText(
    "Există deja un bloc salvat",
  );
  await expect(again.getByLabel("Numele blocului salvat")).toHaveAttribute("aria-invalid", "true");
  await again.getByRole("button", { name: "Anulează" }).click();
  await saveDraft(page);

  aboutEditor = await createPage(page, "Despre noi", aboutSlug);
  await page.getByRole("button", { name: "Inserează bloc salvat" }).click();
  const insert = page.getByRole("dialog", { name: "Inserează bloc salvat" });
  await insert.getByRole("button", { name: `Inserează «${presetName}»` }).click();
  await expect(insert).toBeHidden();
  await expect(outcome(page)).toHaveText(
    `Blocul salvat «${presetName}» a fost inserat la sfârșit.`,
  );
  const copy = block(page, "richText").getByRole("textbox", { name: "Textul" });
  await expect(copy).toHaveText(presetText);
  await copy.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type(`Doar în copie ${tag}`);
  await saveDraft(page);

  await page.goto("/admin/continut/blocuri");
  const row = page.locator(`[data-preset-row="${presetName}"]`);
  await expect(row).toContainText(presetText);
  await expect(row).not.toContainText("Doar în copie");
  await row.getByRole("button", { name: `Redenumește «${presetName}»` }).click();
  const rename = page.getByRole("dialog", { name: "Redenumește blocul salvat" });
  await rename.getByLabel("Numele blocului salvat").fill(renamedPreset);
  await rename.getByRole("button", { name: "Salvează numele" }).click();
  const renamed = page.locator(`[data-preset-row="${renamedPreset}"]`);
  await expect(renamed).toBeVisible();
  await renamed.getByRole("button", { name: `Șterge «${renamedPreset}»` }).click();
  await confirmIn(page, "Ștergi blocul salvat?");
  await expect(renamed).toHaveCount(0);
  await page.goto(aboutEditor);
  await expect(copy).toHaveText(`Doar în copie ${tag}`);
});

test("un fișier dintr-un bloc salvat nu se poate șterge din Media; după ștergerea blocului, da", async ({
  page,
  baseURL,
}) => {
  const query = `poza${tag}`;
  const fileName = `${query}.png`;
  await login(page, editor, "/admin/media");
  await uploadImage(page, baseURL as string, fileName, query);

  await page.goto(aboutEditor);
  await addBlock(page, "Text cu imagine");
  const media = block(page, "textWithImage");
  await media.getByLabel("Titlu", { exact: true }).fill(`Cu poză ${tag}`);
  await media.getByRole("button", { name: "Alege imaginea" }).click();
  const picker = page.getByRole("dialog");
  await picker.getByLabel("Caută după nume, text alternativ sau tag").fill(query);
  await picker.getByRole("button", { name: "Caută", exact: true }).click();
  await picker.getByRole("button", { name: new RegExp(`^(Alege )?${query}`) }).click();
  await picker.getByRole("button", { name: "Alege 1 imagine" }).click();
  await expect(picker).toBeHidden();
  await media.getByLabel("Text alternativ (obligatoriu)").fill(`Poză ${tag}`);
  await media.getByRole("button", { name: /^Salvează ca bloc salvat/ }).click();
  const dialog = page.getByRole("dialog", { name: "Salvează ca bloc salvat" });
  await dialog.getByLabel("Numele blocului salvat").fill(imagePreset);
  await dialog.getByRole("button", { name: "Salvează blocul" }).click();
  await expect(outcome(page)).toHaveText(`Blocul a fost salvat ca «${imagePreset}».`);
  // pagina nu păstrează blocul: fișierul rămâne folosit doar de blocul salvat
  await media.getByRole("button", { name: /^Șterge blocul/ }).click();
  await confirmIn(page, "Ștergi blocul?");
  await expect(media).toHaveCount(0);
  await expect(page.locator("[data-unsaved-mark]")).toHaveCount(0);

  const tryDelete = async () => {
    await page.goto(`/admin/media?q=${query}`);
    await page.getByRole("button", { name: `Deschide ${fileName}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Șterge…" }).click();
    await page.getByRole("button", { name: "Șterge definitiv" }).click();
  };
  await tryDelete();
  const refusal = page.getByRole("dialog", { name: "Fișierul este folosit" });
  await expect(refusal.getByRole("link", { name: `Bloc salvat: ${imagePreset}` })).toHaveAttribute(
    "href",
    "/admin/continut/blocuri",
  );
  await refusal.getByRole("button", { name: "Anulează" }).click();

  await page.goto("/admin/continut/blocuri");
  const row = page.locator(`[data-preset-row="${imagePreset}"]`);
  await row.getByRole("button", { name: `Șterge «${imagePreset}»` }).click();
  await confirmIn(page, "Ștergi blocul salvat?");
  await expect(row).toHaveCount(0);
  await tryDelete();
  await expect(async () => {
    await page.goto(`/admin/media?q=${query}`);
    await expect(page.locator("[data-media-card]")).toHaveCount(0, { timeout: 2000 });
  }).toPass({ timeout: 30_000 });
});

test("produse alese manual: apar în ordinea aleasă, iar un produs retras dispare din bloc", async ({
  page,
  request,
  baseURL,
}) => {
  const products = await seedE2eChosenProducts(tag, 4);
  const [one, two, three, four] = products.map((product) => product.title) as [
    string,
    string,
    string,
    string,
  ];
  await login(page, editor, aboutEditor);
  await addBlock(page, "Produse");
  const card = block(page, "products");
  await card.getByLabel("Titlu", { exact: true }).fill(`Alese ${tag}`);
  await card.getByLabel("Sursa produselor").selectOption({ label: "Alese manual" });
  await expect(card.getByLabel("Câte produse")).toHaveCount(0);
  await page.getByRole("button", { name: "Salvează ciorna" }).click();
  await expect(card.locator("[data-field-error]")).toHaveText("Alege cel puțin un produs.");

  const search = card.getByLabel("Caută după nume sau SKU");
  await search.fill(`ales ${tag}`);
  // Enter caută, nu salvează pagina
  await search.press("Enter");
  await expect(card.locator("[data-product-results] li")).toHaveCount(4);
  await expect(outcome(page)).toHaveText("");
  for (const title of [three, one, two]) {
    await card.getByRole("button", { name: `Adaugă «${title}»` }).click();
  }
  await expect(card.getByRole("button", { name: `«${two}» e deja adăugat` })).toBeDisabled();
  await expect(card.getByText("Alese (3 din 12)")).toBeVisible();
  const chosen = () =>
    card
      .locator("li[data-chosen]")
      .evaluateAll((items) => items.map((item) => item.getAttribute("data-chosen")));
  expect(await chosen()).toEqual([three, one, two]);
  await card.getByRole("button", { name: `Mută sus: ${two}` }).click();
  expect(await chosen()).toEqual([three, two, one]);
  // tragerea browserului: «unu» peste primul
  await card.locator(`li[data-chosen="${one}"]`).dragTo(card.locator(`li[data-chosen="${three}"]`));
  await expect.poll(chosen).toEqual([one, three, two]);
  await publish(page);

  const shown = async () => {
    const html = await (await request.get(`/${aboutSlug}`)).text();
    expect(html).not.toContain(String(E2E_COST_SENTINEL));
    await page.goto(`/${aboutSlug}`);
    const text = await mainText(page);
    return [one, two, three, four]
      .filter((title) => text.includes(title))
      .sort((a, b) => text.indexOf(a) - text.indexOf(b));
  };
  expect(await shown()).toEqual([one, three, two]);

  await setE2eProductStatus(products[2]!.slug, "draft");
  await revalidateContent(baseURL as string, ["catalog"]);
  expect(await shown()).toEqual([one, two]);
  await page.goto(aboutEditor);
  await expect(card.locator(`li[data-chosen="${three}"]`)).toContainText("Nu se vede în magazin");
  await expect(card.locator(`li[data-chosen="${one}"]`)).toContainText("SKU");
  await expect(card.locator(`li[data-chosen="${one}"]`)).not.toContainText("Nu se vede");
});

test("«Aplică un șablon» pe pagina de start: publicul nu se schimbă până la «Publică»", async ({
  page,
  request,
}) => {
  const campaign = "Campanie de sezon";
  await login(page, editor, "/admin/continut/pagini");
  await page.locator('[data-page-row="home"]').getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Pagina de start" })).toBeVisible();
  const before = await blockTypes(page);
  expect(await home(request)).toContain(homeTitle);

  await page.getByRole("button", { name: "Aplică un șablon" }).click();
  const dialog = page.getByRole("dialog", { name: "Aplică un șablon" });
  await expect(dialogInAdmin(page)).toHaveCount(1);
  await expect(dialog.locator("[data-template-warning]")).toContainText(
    `Cele ${before.length} blocuri din ciornă vor fi înlocuite.`,
  );
  await dialog.getByRole("radio", { name: "Accent pe imagine", exact: true }).check();
  await dialog.getByRole("button", { name: "Înlocuiește blocurile" }).click();
  await expect(outcome(page)).toHaveText(
    "Șablonul «Accent pe imagine» a fost aplicat în ciornă. Publicul nu s-a schimbat.",
  );
  const applied = ["hero", "campaignBanner", "textWithImage", "products", "brands"];
  expect(await blockTypes(page)).toEqual(applied);
  const unchanged = await home(request);
  expect(unchanged).toContain(homeTitle);
  expect(unchanged).not.toContain(campaign);
  await page.reload();
  expect(await blockTypes(page)).toEqual(applied);
  await expect(page.locator("[data-unpublished-changes]")).toBeVisible();

  await publish(page);
  const after = await home(request);
  expect(after).toContain(campaign);
  expect(after).not.toContain(homeTitle);
});
