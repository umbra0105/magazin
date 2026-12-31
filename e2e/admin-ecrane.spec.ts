import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createE2eRole,
  seedE2eBrandList,
  seedE2eDiscount,
  seedE2eSubscriber,
} from "../packages/core/test/e2e-support";
import { accessibilityProblems } from "./support/accessibility";
import { SCRIPTS, formControls } from "./support/activation";
import {
  adminScreensTag as tag,
  removeAdminScreens,
  seedAdminScreens,
  type SeededAdmin,
} from "./support/admin-screens";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Mini-faza `admin-ecrane` (docs/17 §3.1): toate ecranele de administrare la 390 px, fără derulare laterală și accesibile în
 * ambele teme; listele principale cu cel puțin 6 rânduri întregi; secțiunea cu greșeală se deschide; acțiunile în masă,
 * importul și exportul pe telefon; ecranul nou cere aceleași drepturi ca acțiunea lui. Mini-faza `finisaje-d`: pe niciun
 * ecran un formular nu se poate trimite înainte de activarea paginii. Mini-faza `finisaje-e`: niciun ecran nu dă erori de
 * pagină (deci nici hidratare React), cu browserul într-un fus orar departe de al serverului.
 */
const PHONE = { width: 390, height: 844 };

let seeded: SeededAdmin;
let limited: Account;

test.describe.configure({ mode: "serial", timeout: 900_000 });

test.beforeAll(async ({ request, browser, baseURL }) => {
  test.setTimeout(900_000);
  seeded = await seedAdminScreens({ request, browser, baseURL: baseURL as string });
  // destule rânduri pe listele principale
  // alt tag decât pregătirea comună: adresele brandurilor se numără de la 01 la fiecare apel
  await seedE2eBrandList(
    `${tag}l`,
    Array.from({ length: 6 }, (_, index) => `Marcă de listă ${index} ${tag}`),
  );
  for (let index = 0; index < 7; index++) {
    await seedE2eSubscriber(`lista${index}-${tag}@e2e-comanda.invalid`, "confirmed");
    await seedE2eDiscount(tag, `lista${index}`, { type: "percent", percentBps: 500 });
    await createAccount(request, baseURL as string, "");
  }
  const role = "e2e-ecrane-setari";
  await createE2eRole(role, ["admin.access", "settings.write"]);
  limited = await createAccount(request, baseURL as string, role);
});

test.afterAll(async () => {
  await removeAdminScreens();
});

async function phonePage(
  browser: Browser,
  baseURL: string,
  account: Account,
  path: string,
  scheme: "light" | "dark" = "light",
) {
  const context = await browser.newContext({
    baseURL,
    viewport: PHONE,
    colorScheme: scheme,
    hasTouch: true,
    isMobile: true,
    // o dată scrisă fără fusul magazinului iese altfel decât la server și strică hidratarea
    timezoneId: "Pacific/Pago_Pago",
  });
  await context.addInitScript((theme) => {
    // scriptul rulează și în cadrele izolate (previzualizarea emailului, `sandbox` fără origine), unde `localStorage` e interzis
    if (window.top === window) window.localStorage.setItem("ecom-admin-theme", theme);
  }, scheme);
  const page = await context.newPage();
  await login(page, account, path);
  return { context, page };
}

const lateralOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const scheme of ["light", "dark"] as const) {
  test(`toate ecranele la 390 px, tema ${scheme}: fără derulare laterală și accesibile`, async ({
    browser,
    baseURL,
  }) => {
    const { context, page } = await phonePage(
      browser,
      baseURL as string,
      seeded.owner,
      "/admin",
      scheme,
    );
    const problems: string[] = [];
    let current = "";
    page.on("pageerror", (error) =>
      problems.push(`${current}: eroare de pagină: ${error.message}`),
    );
    for (const screen of seeded.screens) {
      current = screen.path;
      const response = await page.goto(screen.path);
      expect(response?.status() ?? 0, screen.path).toBeLessThan(500);
      await page.locator("main").first().waitFor();
      const overflow = await lateralOverflow(page);
      if (overflow > 0) problems.push(`${screen.path}: derulare laterală ${overflow} px`);
      for (const problem of await accessibilityProblems(page)) {
        problems.push(`${screen.path}: ${problem}`);
      }
    }
    await context.close();
    expect(problems).toEqual([]);
  });
}

test("niciun formular de administrare nu se poate trimite înainte de activarea paginii", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await login(page, seeded.owner, "/admin");
  // JavaScript-ul paginii nu mai vine: rămâne ce a randat serverul, ca între afișare și activare
  await page.route(SCRIPTS, (route) => route.abort());
  const screens = [...seeded.screens.map((screen) => screen.path), "/admin/editor"];
  const problems = new Set<string>();
  const withForms: string[] = [];
  let forms = 0;
  for (const path of screens) {
    await page.goto(path);
    const controls = await formControls(page);
    forms += controls.forms;
    if (controls.forms > 0) withForms.push(path);
    for (const control of controls.enabled) problems.add(`${path}: activ ${control}`);
    for (const control of controls.lookingActive) {
      problems.add(`${path}: inactiv, dar fără stare vizibilă ${control}`);
    }
  }
  expect.soft([...problems]).toEqual([]);
  expect(forms, "formulare găsite în paginile randate de server").toBeGreaterThan(60);

  // un formular completat prea devreme: câmpul nu primește textul, iar Enter nu reîncarcă pagina
  await page.goto("/admin/produse/nou");
  const name = page.locator("main form input:visible").first();
  await name.click({ force: true });
  await page.keyboard.type("Scris prea devreme");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  expect.soft(new URL(page.url()).search, "datele au ajuns în adresă").toBe("");
  expect.soft(await name.inputValue()).toBe("");

  // cu JavaScript, aceleași formulare se deschid
  await page.unroute(SCRIPTS);
  for (const path of withForms) {
    await page.goto(path);
    await expect.soft(page.locator("[data-activating]"), path).toHaveCount(0);
  }
  await context.close();
});

test("listele principale arată cel puțin 6 rânduri întregi la 390×844", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await phonePage(browser, baseURL as string, seeded.owner, "/admin");
  const short: string[] = [];
  for (const path of [
    "/admin/produse",
    "/admin/produse/stoc",
    "/admin/produse/branduri",
    "/admin/comenzi",
    "/admin/comenzi/sabloane-email",
    "/admin/clienti",
    "/admin/marketing/abonati",
    "/admin/marketing/reduceri",
  ]) {
    await page.goto(path);
    await page.locator("main h1").first().waitFor();
    const count = await page.evaluate(() => {
      const bottom =
        document.querySelector("[data-bottom-nav]")?.getBoundingClientRect().top ??
        window.innerHeight;
      return [
        ...document.querySelectorAll(
          "main [data-phone-row], main [data-order-item], main tbody tr",
        ),
      ].filter((row) => {
        const box = row.getBoundingClientRect();
        return row.checkVisibility() && box.height > 0 && box.top >= 0 && box.bottom <= bottom;
      }).length;
    });
    if (count < 6) short.push(`${path}: ${count}`);
  }
  await context.close();
  expect(short).toEqual([]);
});

test("o secțiune închisă cu greșeală se deschide la salvare, iar ce era completat rămâne", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await phonePage(
    browser,
    baseURL as string,
    seeded.owner,
    "/admin/marketing/reduceri/nou",
  );
  const reward = page.getByRole("button", { name: "Codul și reducerea" });
  await expect(reward).toHaveAttribute("aria-expanded", "true");
  await page.locator("#discount-name").fill("Cupon de probă");
  await page.locator("#discount-code").fill(`PROBA${tag.toUpperCase()}`);
  await page.locator("#discount-percent").fill("10");
  const limits = page.locator("#discount-limits-title button");
  await limits.click();
  await page.locator("#discount-usageLimit").fill("abc");
  await limits.click();
  await expect(limits).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#discount-usageLimit")).toBeHidden();

  await page.getByRole("button", { name: "Creează cuponul" }).click();
  await expect(limits).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#discount-usageLimit")).toBeFocused();
  await expect(page.locator("#discount-usageLimit")).toBeInViewport();
  await expect(page.locator("#discount-usageLimit")).toHaveValue("abc");
  await expect(page.locator("#discount-name")).toHaveValue("Cupon de probă");
  await context.close();
});

test("pe telefon: selecția și acțiunile în masă, importul și exportul produselor", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await phonePage(
    browser,
    baseURL as string,
    seeded.owner,
    "/admin/produse",
  );
  // bifele apar doar după «Selectează»
  await expect(page.locator("main [data-phone-row] input[type='checkbox']")).toHaveCount(0);
  await page.getByRole("button", { name: "Selectează", exact: true }).click();
  const boxes = page.locator("main [data-phone-row] input[type='checkbox']");
  await boxes.first().check();
  await boxes.nth(1).check();
  const bulk = page.locator("[data-phone-bulk]");
  await expect(bulk.locator("[data-phone-selected]")).toHaveText("2 selectate");
  await expect(bulk.getByRole("button").nth(1)).toBeVisible();

  // exportul selecției, din «⋯»
  await page.getByRole("button", { name: "Mai multe" }).click();
  const sheet = page.getByRole("dialog", { name: "Acțiuni" });
  await sheet.getByRole("button", { name: /Exportă/ }).click();
  await expect(page.getByRole("radio", { name: "Produsele selectate (2)" })).toBeChecked();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-export-submit]").click(),
  ]);
  // formatul implicit al exportului de produse
  expect(download.suggestedFilename()).toMatch(/^export-produse-.+\.xlsx$/);

  await page.goto("/admin/produse");
  await page.getByRole("button", { name: "Mai multe" }).click();
  await page
    .getByRole("dialog", { name: "Acțiuni" })
    .getByRole("link", { name: "Import produse" })
    .click();
  await expect(page).toHaveURL(/\/admin\/produse\/import$/);
  await expect(page.locator("main input[type='file']")).toHaveCount(1);
  await context.close();
});

test("«Încărcare conținut» cere toate drepturile acțiunii ei", async ({ browser, baseURL }) => {
  const owner = await phonePage(
    browser,
    baseURL as string,
    seeded.owner,
    "/admin/continut/incarcare",
  );
  await expect(owner.page.locator("main h1")).toHaveText("Încărcare conținut");
  await owner.context.close();

  const partial = await phonePage(browser, baseURL as string, limited, "/admin");
  await partial.page.goto("/admin/continut/incarcare");
  await expect(partial.page).toHaveURL(/\/admin\/acces-interzis/);
  await partial.context.close();
});
