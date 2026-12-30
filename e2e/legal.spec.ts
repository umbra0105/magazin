import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import {
  E2E_ORDER_EMAIL_DOMAIN,
  clearE2eSettings,
  promoteE2eUser,
  readE2eOrder,
  removeE2eCarts,
  removeE2eLegalVersions,
  removeE2eOrders,
  removeE2eProducts,
  resetE2eAppearance,
  seedE2eCartProduct,
  seedE2eCheckoutSettings,
  seedE2eStaleOffer,
  setE2eSetting,
  setE2eSettings,
  type E2eCartProduct,
  acceptedTerms,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { COOKIE_REGISTRY } from "../packages/shared/src/cookies";
import { LEGAL_SLUGS } from "../packages/shared/src/legal";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";
import { pickOption } from "./support/pick";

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

const buyer = `acord-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
const SETTINGS = [
  "company.legalName",
  "company.bankName",
  "company.iban",
  "shipping.pickupEnabled",
  "checkout.orderNumberPrefix",
  "checkout.orderNumberDigits",
];

let product: E2eCartProduct;
let soldOut: E2eCartProduct;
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

/**
 * Contrastul unui text din bara de cookie-uri față de fondul ei (WCAG), din culorile aplicate de browser: se desenează pe o
 * pânză, ca să meargă și cu `color-mix`.
 */
const bannerContrast = (text: Locator): Promise<number> =>
  text.evaluate((element) => {
    const luminance = (css: string): number => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d") as CanvasRenderingContext2D;
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0] = [...context.getImageData(0, 0, 1, 1).data].map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const banner = element.closest("[data-consent-banner]") as Element;
    const pair = [
      luminance(getComputedStyle(element).color),
      luminance(getComputedStyle(banner).backgroundColor),
    ].sort((x, y) => y - x) as [number, number];
    return (pair[0] + 0.05) / (pair[1] + 0.05);
  });

/**
 * Contrastul unui text față de primul fundal opac de sub el (WCAG). Ca la bara de cookie-uri, culorile aplicate de browser se
 * desenează pe o pânză, ca să meargă și cu `color-mix` sau `light-dark`.
 */
const pageContrast = (text: Locator): Promise<number> =>
  text.evaluate((element) => {
    const rgba = (css: string): number[] => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d") as CanvasRenderingContext2D;
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    const luminance = (css: string): number => {
      const [r = 0, g = 0, b = 0] = rgba(css).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let node: Element | null = element;
    while (node && rgba(getComputedStyle(node).backgroundColor)[3] !== 255)
      node = node.parentElement;
    const pair = [
      luminance(getComputedStyle(element).color),
      luminance(node ? getComputedStyle(node).backgroundColor : "Canvas"),
    ].sort((x, y) => y - x) as [number, number];
    return (pair[0] + 0.05) / (pair[1] + 0.05);
  });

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

const markup = async (request: APIRequestContext, path: string) => (await request.get(path)).text();

/** Din admin, pe un tip fără ciornă: ciornă nouă, textul dat, «revizuit juridic», publicarea versiunii așteptate. */
async function publishNew(page: Page, kind: string, write: () => Promise<void>, version = 1) {
  await page.goto(`${LIST}/${kind}`);
  await page.getByRole("button", { name: "Ciornă nouă" }).click();
  await expect(announced(page)).toHaveText("Ciorna a fost creată.");
  await write();
  await page.getByRole("button", { name: "Salvează ciorna" }).click();
  await expect(saved(page)).toHaveText("Ciorna a fost salvată.");
  await markReviewed(page);
  await expect(await openPublish(page, version)).toBeHidden();
  await expect(announced(page)).toHaveText(`Versiunea ${version} a fost publicată.`);
}

const step = (page: Page, id: string) => page.locator(`[data-step="${id}"]`);
const next = (page: Page, id: string) => page.locator(`[data-continue="${id}"]`).click();
const acceptBox = (page: Page) => page.getByRole("checkbox", { name: /Am citit și sunt de acord/ });

/** Un vizitator cu produsul în coș, ajuns la verificarea finală a unei comenzi cu ramburs. */
async function toReview(page: Page) {
  await page.goto(`/produs/${product.slug}`);
  await page.locator("[data-add-button]").click();
  await expect(page.locator("[data-cart-drawer] [data-cart-line]").first()).toBeVisible();
  await page.goto("/checkout");
  await step(page, "contact").getByLabel("Adresa de email").fill(buyer);
  await step(page, "contact").getByLabel("Telefon").fill("0722 123 456");
  await next(page, "contact");
  const delivery = step(page, "delivery");
  await delivery.getByLabel("Nume și prenume").fill("Ion Popescu");
  await pickOption(delivery.getByLabel("Județ"), "Alba");
  const locality = delivery.getByLabel("Localitate");
  await expect(locality).toBeEnabled();
  await pickOption(locality, "Alba Iulia");
  await delivery.getByLabel("Strada, numărul, blocul, apartamentul").fill("Str. Exemplu 1");
  await delivery.getByLabel("Cod poștal").fill("510005");
  await next(page, "delivery");
  await step(page, "shipping").locator('[data-offer="demo:courier"] input').check();
  await next(page, "shipping");
  await next(page, "billing");
  await step(page, "payment").locator('[data-method="cod"] input').check();
  await next(page, "payment");
  await expect(page.locator("[data-checkout-submit]")).toBeVisible();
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
  await seedE2eCheckoutSettings();
  await setE2eSettings({ "checkout.orderNumberPrefix": "E2E-" });
  product = await seedE2eCartProduct(tag, "acord", { price: 19_900 });
  soldOut = await seedE2eCartProduct(tag, "epuizat", { price: 4_500, stockStatus: "outofstock" });
  await removeE2eLegalVersions();
  await revalidate(baseURL as string);
});

test.afterAll(async ({ baseURL, request }) => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
  await clearE2eSettings(SETTINGS);
  await removeE2eLegalVersions();
  await revalidate(baseURL as string);
  // cache-ul de date al build-ului rămâne pe disc între rulări, dar invalidarea nu: paginile cerute acum îl rescriu fără
  // versiunile golite, altfel rularea următoare ar vedea încă pagini publicate
  const paths = Object.values(LEGAL_SLUGS).map((slug) => `/${slug}`);
  for (const path of [...paths, "/", "/contact", "/sitemap.xml"]) await request.get(path);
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
  const crumbs = page.getByRole("navigation", { name: "Poziția în pagină" });
  await expect(crumbs.locator("[aria-current=page]")).toHaveText("Termeni și condiții");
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
  request,
}) => {
  // vizitatorul, înainte: pagina provizorie; cererile încălzesc cache-urile pe care publicarea trebuie să le golească
  expect(await markup(request, "/termeni-si-conditii")).toContain("În curs de redactare");
  expect(await markup(request, "/sitemap.xml")).not.toContain("/termeni-si-conditii");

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

  // o ciornă, chiar revizuită, nu iese în public
  const visitorBefore = await markup(request, "/termeni-si-conditii");
  expect(visitorBefore).toContain("În curs de redactare");
  expect(visitorBefore).not.toContain(draftText);
  expect(visitorBefore).toContain('content="noindex, nofollow"');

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
  await expect(
    page.getByRole("navigation", { name: "Poziția în pagină" }).locator("[aria-current=page]"),
  ).toHaveText("Versiunea 1");
  await expect(page.getByRole("main")).toContainText(draftText);
  await expect(page.getByRole("main")).toContainText(`Schimbarea 1 ${tag}`);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});

test("pagina publicată apare imediat în vitrină și în sitemap; celelalte rămân provizorii", async ({
  page,
  request,
}) => {
  await page.goto("/termeni-si-conditii");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.locator("[data-legal-meta]")).toHaveText(/^Versiunea 1, în vigoare din /);
  await expect(page.locator("[data-legal-page='terms']")).toContainText(draftText);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/termeni-si-conditii$/,
  );
  // meniul subsolului leagă deja Termenii: pagina publicată nu se dublează
  const footer = page.getByRole("contentinfo");
  await expect(footer.locator('a[href="/termeni-si-conditii"]')).toHaveCount(1);
  await expect(footer.locator('a[href="/politica-cookie-uri"]')).toHaveCount(0);
  const banner = page.locator("[data-consent-banner]");
  await expect(banner).toBeVisible();
  await expect(banner.getByRole("link")).toHaveCount(0);

  const sitemap = await markup(request, "/sitemap.xml");
  expect(sitemap).toContain("/termeni-si-conditii</loc>");
  expect(sitemap).not.toContain("/politica-de-confidentialitate");
  expect(sitemap).not.toContain("/politica-cookie-uri");
  for (const path of ["/politica-de-confidentialitate", "/anpc-sal-sol", "/drepturile-persoanei"]) {
    const html = await markup(request, path);
    expect(html, path).toContain("În curs de redactare");
    expect(html, path).toContain('content="noindex, nofollow"');
  }
});

test("cookie-uri și retur, publicate din admin: subsol, banner, sitemap; formularul de retragere se tipărește singur", async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  const rules = `Reguli de retur ${tag}`;
  const form = `Către magazin ${tag}`;
  await login(page, owner, LIST);
  await publishNew(page, "cookies", () => body(page).fill(`Cookie-urile de probă ${tag}.`));
  await publishNew(page, "returns", async () => {
    await body(page).fill(rules);
    await body(page).press("End");
    await body(page).press("Enter");
    await page.getByRole("button", { name: "Titlu", exact: true }).click();
    await body(page).pressSequentially("Formular de retragere");
    await body(page).press("Enter");
    await body(page).pressSequentially(form);
  });

  const visitor = await browser.newContext({ baseURL: baseURL as string });
  const view = await visitor.newPage();
  await view.goto("/politica-de-retur");
  const footer = view.getByRole("contentinfo");
  await expect(footer.locator('a[href="/politica-cookie-uri"]')).toHaveCount(1);
  await expect(footer.locator('a[href="/politica-de-retur"]')).toHaveCount(1);
  const banner = view.locator("[data-consent-banner]");
  await expect(banner.getByRole("link", { name: "Politica de cookie-uri" })).toHaveAttribute(
    "href",
    "/politica-cookie-uri",
  );
  const sitemap = await markup(request, "/sitemap.xml");
  expect(sitemap).toContain("/politica-cookie-uri</loc>");
  expect(sitemap).toContain("/politica-de-retur</loc>");

  const section = view.locator("[data-withdrawal-form]");
  await expect(section.getByRole("heading", { name: "Formular de retragere" })).toBeVisible();
  await expect(section).toContainText(form);
  await expect(section).not.toContainText(rules);
  // dialogul de tipărire al browserului e înlocuit: se reține ce a văzut foaia de stil în clipa tipăririi
  await view.evaluate(() => {
    window.print = () => {
      document.body.dataset["printed"] = document.documentElement.dataset["print"] ?? "";
    };
  });
  await section.getByRole("button", { name: "Imprimă" }).click();
  await expect(view.locator("body")).toHaveAttribute("data-printed", "withdrawal");
  await view.emulateMedia({ media: "print" });
  await expect(section.getByText(form)).toBeVisible();
  await expect(view.getByText(rules)).toBeHidden();
  await expect(view.getByRole("heading", { level: 1 })).toBeHidden();
  await expect(footer).toBeHidden();
  await expect(banner).toBeHidden();
  await expect(section.getByRole("button", { name: "Imprimă" })).toBeHidden();
  await visitor.close();
});

test("pe «Piatră și apă», legătura din bara de cookie-uri are contrast de cel puțin 4,5:1", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setE2eSetting("appearance.theme", "stone-water");
  try {
    await revalidate(baseURL as string);
    const link = page
      .locator('[data-theme="stone-water"] [data-consent-banner]')
      .getByRole("link", { name: "Politica de cookie-uri" });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto("/");
      await expect(link).toBeVisible();
      expect(await bannerContrast(link), colorScheme).toBeGreaterThanOrEqual(4.5);
    }
  } finally {
    await resetE2eAppearance();
    await revalidate(baseURL as string);
  }
});

test("pe «Piatră și apă», legăturile colorate din paginile de cont au contrast de cel puțin 4,5:1", async ({
  page,
  baseURL,
}) => {
  await setE2eSetting("appearance.theme", "stone-water");
  try {
    await revalidate(baseURL as string);
    const measured: string[] = [];
    const low: string[] = [];
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const path of [
        "/autentificare",
        "/inregistrare",
        "/recuperare-parola",
        "/resetare-parola",
      ]) {
        await page.goto(path);
        const links = page.locator("main a.text-link");
        await expect(links.first(), path).toBeVisible();
        // culorile chiar sunt ale «Piatră și apă», nu albastrul temei implicite
        await expect(links.first(), path).not.toHaveCSS(
          "color",
          /^rgb\((11, 92, 173|90, 169, 242)\)$/,
        );
        for (const link of await links.all()) {
          const ratio = await pageContrast(link);
          const line = `${colorScheme} ${path} «${(await link.innerText()).trim()}» ${ratio.toFixed(2)}`;
          measured.push(line);
          if (ratio < 4.5) low.push(line);
        }
      }
    }
    console.log(measured.join("\n"));
    expect(low).toEqual([]);
  } finally {
    await resetE2eAppearance();
    await revalidate(baseURL as string);
  }
});

test("comanda după publicare salvează versiunile; un acord schimbat între timp e refuzat; adminul vede textul acceptat", async ({
  page,
  browser,
  baseURL,
}) => {
  const visitor = await browser.newContext({ baseURL: baseURL as string });
  const shop = await visitor.newPage();
  // fără politica de confidențialitate publicată: contactul și «Anunță-mă» nu leagă spre ea
  await shop.goto("/contact");
  await shop.locator("[data-consent-banner] [data-consent='reject']").click();
  await expect(
    shop.getByRole("link", { name: "Citește Politica de confidențialitate" }),
  ).toHaveCount(0);

  await login(page, owner, LIST);
  await publishNew(page, "privacy", () => body(page).fill(`Confidențialitate de probă ${tag}.`));

  await shop.goto("/contact");
  await expect(
    shop.getByRole("link", { name: "Citește Politica de confidențialitate" }),
  ).toHaveAttribute("href", "/politica-de-confidentialitate");
  await shop.goto(`/produs/${soldOut.slug}`);
  await expect(
    shop.locator("main").getByRole("link", { name: "Politica de confidențialitate", exact: true }),
  ).toHaveAttribute("href", "/politica-de-confidentialitate");

  // acordul văzut: versiunea 1 a fiecăreia, fără mențiunea «în curs de redactare»
  await toReview(shop);
  const review = shop.locator("form[data-checkout-form]");
  await expect(review).toContainText("Termenii și condițiile (versiunea 1)");
  await expect(review).not.toContainText("Textele juridice sunt în curs de redactare.");

  // între afișare și plasare, magazinul publică versiunea 2 a Termenilor
  await publishNew(page, "terms", () => body(page).fill(`Condițiile noi ${tag}.`), 2);
  await acceptBox(shop).check();
  await shop.locator("[data-checkout-submit]").click();
  await expect(shop.locator("[data-checkout-problem]")).toContainText("Reîncarcă pagina");
  await expect(review).toContainText("Termenii și condițiile (versiunea 2)");
  await expect(acceptBox(shop)).not.toBeChecked();
  await expect(shop).toHaveURL(/\/checkout$/);

  await acceptBox(shop).check();
  await shop.locator("[data-checkout-submit]").click();
  await expect(shop).toHaveURL(/\/comanda\/confirmare$/);
  const number = /E2E-\d{6}/.exec(await shop.locator("[data-order-number]").innerText())?.[0] ?? "";
  // cookie-urile unui vizitator care a comandat și ale unui cont conectat: toate sunt în registru
  const known = COOKIE_REGISTRY.flatMap((cookie) => [cookie.name, cookie.secureName]);
  const written = [...(await visitor.cookies()), ...(await page.context().cookies())];
  expect(written.map((cookie) => cookie.name)).toEqual(
    expect.arrayContaining(["ecom_cart", "ecom_order", "ecom_consent"]),
  );
  expect(written.filter((cookie) => !known.includes(cookie.name)).map((c) => c.name)).toEqual([]);

  const order = await readE2eOrder(number);
  expect(order?.termsConsentVersion).toBe("terms=2;privacy=1");
  expect(order?.termsConsentText).toContain("(versiunea 2)");
  await visitor.close();

  // o publicare ulterioară nu schimbă comanda: «Vezi textul acceptat» duce la versiunea 2
  await publishNew(page, "terms", () => body(page).fill(`Condițiile de mai târziu ${tag}.`), 3);
  await page.goto(`/admin/comenzi/${order?.id ?? ""}`);
  const accepted = page.locator("[data-accepted-terms]");
  await accepted.getByText("Vezi textul acceptat").click();
  await expect(accepted).toContainText("(versiunea 2)");
  await accepted.getByRole("link", { name: "Termeni și condiții, versiunea 2" }).click();
  await page.waitForURL(new RegExp(`${TERMS}/[a-z0-9]+$`));
  await expect(page.getByRole("main")).toContainText(`Condițiile noi ${tag}.`);
  await expect(page.getByRole("main")).not.toContainText("mai târziu");
});

test("oferta de plată: un acord schimbat între timp e refuzat cu mesajul lui, iar bifa cade", async ({
  page,
  browser,
  baseURL,
}) => {
  const { token } = await seedE2eStaleOffer(tag, product);
  const visitor = await browser.newContext({ baseURL: baseURL as string });
  const client = await visitor.newPage();
  await client.goto(`/oferta/${token}`);
  const form = client.locator("[data-offer-pay]");
  await expect(form).toContainText("Termenii și condițiile (versiunea 3)");

  await login(page, owner, LIST);
  await publishNew(page, "terms", () => body(page).fill(`Condițiile pentru ofertă ${tag}.`), 4);

  const box = client.getByRole("checkbox", { name: /Am citit și sunt de acord/ });
  await box.check();
  await client.locator("[data-offer-pay-button]").click();
  await expect(form.getByRole("alert")).toHaveText(
    "Termenii și condițiile sau Politica de confidențialitate s-au actualizat. Reîncarcă pagina, citește textele și bifează din nou acordul.",
  );
  await expect(form).toContainText("Termenii și condițiile (versiunea 4)");
  await expect(box).not.toBeChecked();
  await visitor.close();
});
