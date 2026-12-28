import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  removeE2eCarts,
  removeE2eOrders,
  removeE2eProducts,
  seedE2eBoardOrders,
  seedE2eCartProduct,
  type E2eBoardOrderSpec,
} from "../packages/core/test/e2e-support";
import { accessibilityProblems } from "./support/accessibility";
import { createAccount, login, type Account } from "./support/card-flow";

/**
 * Comenzile pe tablă și pe telefon (mini-faza `admin-panou-comenzi`): fiecare comandă într-o singură coloană, cea corectă;
 * pe fișă și în foaia de telefon doar acțiunile permise în starea ei și pentru rol; fără date personale unui rol fără drept;
 * la 390 px fără derulare laterală, cel puțin 6 comenzi întregi la 390×844, ținte de 44 px; contrast și nume în ambele teme.
 * Toate comenzile specului au marca lui: listele sunt filtrate cu `q=<marcă>`, deci datele altor specuri nu contează.
 */
const tag = randomBytes(3).toString("hex");
const number = (key: string) => `E2E-${tag}-${key}`.toUpperCase();
const LIST = `/admin/comenzi?q=${tag}`;

let owner: Account;
let support: Account;
let warehouse: Account;
let accountant: Account;
let product: { sku: string };

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.beforeAll(async ({ request, baseURL }) => {
  product = await seedE2eCartProduct(tag, "tabla-spec", { price: 19_900 });
  const account = (role: string) => createAccount(request, baseURL as string, role);
  owner = await account("owner");
  support = await account("support");
  warehouse = await account("warehouse");
  accountant = await account("accountant");
  await seedE2eBoardOrders({ tag, variantSku: product.sku, unitPriceMinor: 19_900 });
});

test.afterAll(async () => {
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eProducts();
});

async function signedIn(
  browser: Browser,
  account: Account,
  viewport: { width: number; height: number },
): Promise<Page> {
  const phone = viewport.width < 768;
  const context = await browser.newContext({
    viewport,
    ...(phone ? { hasTouch: true, isMobile: true } : {}),
  });
  const page = await context.newPage();
  await login(page, account, "/admin");
  return page;
}
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

const column = (page: Page, stage: string) => page.locator(`[data-board-column="${stage}"]`);
const card = (page: Page, key: string) => page.locator(`[data-order-card="${number(key)}"]`);
const item = (page: Page, key: string) => page.locator(`[data-order-item="${number(key)}"]`);
/** Controalele de pas de pe o fișă: butoanele ei și legătura spre secțiunea de expediere. */
const steps = (page: Page, key: string) => card(page, key).locator('button, a[href$="#shipping"]');
const sheet = (page: Page) => page.getByRole("dialog");
const sheetActions = (page: Page) => sheet(page).locator("footer").locator("button, a");
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const COLUMNS: Record<string, string[]> = {
  payment: ["p1", "p2"],
  prepare: ["g1", "g2", "g3", "g4"],
  ready: ["r1", "r2", "r3"],
  road: ["t1", "t2"],
  delivered: ["d1", "d2"],
};

test("tabla: fiecare comandă într-o singură coloană, cea corectă; anulata se găsește în «Tabel»", async ({
  browser,
}) => {
  const page = await signedIn(browser, owner, DESKTOP);
  await page.goto(LIST);
  for (const [stage, keys] of Object.entries(COLUMNS)) {
    await expect(column(page, stage).locator("[data-board-count]")).toHaveText(String(keys.length));
    const found = await column(page, stage)
      .locator("[data-order-card]")
      .evaluateAll((cards) => cards.map((c) => c.getAttribute("data-order-card")));
    expect(found.sort(), stage).toEqual(keys.map(number).sort());
  }
  await expect(card(page, "x1")).toHaveCount(0);
  await expect(page.locator("[data-board-other]")).toBeVisible();
  await page.locator("[data-board-other]").getByRole("link").click();
  await expect(page).toHaveURL(/etapa=altele/);
  await expect(page.locator("[data-order-row]")).toHaveCount(1);
  await expect(page.locator("[data-order-row]")).toContainText(number("x1"));
  await expect(column(page, "payment")).toBeHidden();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.context().close();
});

test("butonul de pe fișă: pasul permis pe fiecare stare și rol", async ({ browser }) => {
  const expected: Record<string, Record<string, string | null>> = {
    owner: {
      p1: "Marchează plătit…",
      p2: "Marchează plătit…",
      g1: "Începe pregătirea",
      g2: "Începe pregătirea",
      g3: "Începe pregătirea",
      g4: "Începe pregătirea",
      r1: "Generează AWB",
      r2: "Ridicată și încasată",
      r3: null,
      t1: null,
      t2: null,
      d1: null,
      d2: null,
    },
    // depozitul expediază, dar nu pregătește, nu încasează și nu anulează
    warehouse: { p1: null, g1: "Generează AWB", r1: "Generează AWB", r2: null, r3: null, t1: null },
    support: { p1: null, g1: null, r1: null, r2: null, t1: null },
    accountant: { p1: null, g1: null, r1: null, r2: null, t1: null },
  };
  const accounts = { owner, warehouse, support, accountant };
  for (const [role, cards] of Object.entries(expected)) {
    const page = await signedIn(browser, accounts[role as keyof typeof accounts], DESKTOP);
    await page.goto(LIST);
    await expect(column(page, "payment").locator("[data-order-card]")).toHaveCount(2);
    for (const [key, label] of Object.entries(cards)) {
      await expect(steps(page, key), `${role} ${key}`).toHaveCount(label === null ? 0 : 1);
      if (label !== null) await expect(steps(page, key), `${role} ${key}`).toHaveText(label);
    }
    // bifele apar doar cui are o acțiune în masă
    const selectable = role === "owner" || role === "support";
    await expect(card(page, "g1").getByRole("checkbox"), role).toHaveCount(selectable ? 1 : 0);
    await page.context().close();
  }
});

test("fără drept la date personale: nici nume, nici email, pe tablă, în tabel și pe telefon", async ({
  browser,
}) => {
  for (const viewport of [DESKTOP, PHONE]) {
    const page = await signedIn(browser, accountant, viewport);
    for (const url of [LIST, `${LIST}&afisare=tabel`]) {
      await page.goto(url);
      await expect(page.locator("main h1")).toBeVisible();
      const html = await page.content();
      expect(html).not.toContain("Ana Probă");
      expect(html).not.toContain(`cont-p1-${tag}@`);
      expect(html).toContain(number("p1"));
    }
    if (viewport === PHONE) {
      await expect(page.getByRole("button", { name: "Selectează" })).toHaveCount(0);
      await item(page, "p1").getByRole("button").click();
      await expect(sheet(page).getByRole("link", { name: "Deschide comanda" })).toBeVisible();
      await expect(sheetActions(page)).toHaveText(["Deschide comanda"]);
      await expect(sheet(page)).not.toContainText("Probă");
      await expect(sheet(page)).not.toContainText("@");
    }
    await page.context().close();
  }
});

test("foaia de telefon: doar acțiunile permise în starea comenzii și pentru rol", async ({
  browser,
}) => {
  const cases = [
    {
      account: owner,
      key: "p2",
      actions: ["Deschide comanda", "Marchează plătit…", "La furnizor…", "Anulează comanda…"],
    },
    {
      account: owner,
      key: "g2",
      actions: ["Deschide comanda", "Începe pregătirea", "La furnizor…", "Anulează comanda…"],
    },
    // livrată, dar starea comenzii e încă deschisă: marcajul «La furnizor» rămâne permis, ca pe pagina comenzii
    { account: owner, key: "d1", actions: ["Deschide comanda", "La furnizor…"] },
    { account: owner, key: "x1", actions: ["Deschide comanda"] },
    { account: support, key: "g2", actions: ["Deschide comanda", "Anulează comanda…"] },
    { account: warehouse, key: "r1", actions: ["Deschide comanda", "Generează AWB"] },
    { account: warehouse, key: "g2", actions: ["Deschide comanda", "Generează AWB"] },
    { account: warehouse, key: "d1", actions: ["Deschide comanda"] },
  ];
  for (const { account, key, actions } of cases) {
    const page = await signedIn(browser, account, PHONE);
    await page.goto(LIST);
    await item(page, key).getByRole("button").click();
    await expect(sheet(page).getByRole("heading")).toContainText(number(key));
    await expect(sheetActions(page), `${key}`).toHaveText(actions);
    await page.context().close();
  }
});

test("alegerea «Tablă» / «Tabel» se ține minte", async ({ browser }) => {
  const page = await signedIn(browser, owner, DESKTOP);
  await page.goto(LIST);
  await expect(column(page, "payment")).toBeVisible();
  await page.getByRole("button", { name: "Tabel", exact: true }).click();
  await expect(page.locator("[data-order-row]").first()).toBeVisible();
  await expect(column(page, "payment")).toBeHidden();
  await page.goto("/admin/comenzi");
  await expect(page.locator("[data-order-row]").first()).toBeVisible();
  await expect(column(page, "payment")).toBeHidden();
  await page.getByRole("button", { name: "Tablă", exact: true }).click();
  await expect(column(page, "payment")).toBeVisible();
  await expect(page.locator("[data-order-row]").first()).toBeHidden();
  await page.context().close();
});

test("telefon: fără derulare laterală, 6 comenzi întregi la 390×844, ținte de 44 px, contrast și nume în ambele teme", async ({
  browser,
}) => {
  const page = await signedIn(browser, owner, PHONE);
  await page.goto("/admin/comenzi");
  await expect(page.locator("[data-order-item]").first()).toBeVisible();
  const navTop = (await page.locator("[data-bottom-nav]").boundingBox())?.y ?? 0;
  expect(navTop).toBeGreaterThan(0);
  const bottoms = await page
    .locator("[data-order-item]")
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().bottom));
  expect(bottoms.filter((bottom) => bottom <= navTop).length).toBeGreaterThanOrEqual(6);

  const small = () =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          '[data-surface="admin"] :is(button, a[href], summary, select, input:not([type="hidden"], [type="checkbox"]))',
        ),
      ]
        .filter(
          (el) =>
            el.checkVisibility({ visibilityProperty: true }) &&
            !el.closest(".sr-only") &&
            el.getBoundingClientRect().height > 1 &&
            el.getBoundingClientRect().height < 43.5,
        )
        .map((el) => el.outerHTML.slice(0, 100)),
    );
  const problems: string[] = [];
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const check = async (state: string) => {
      expect(await overflow(page), `${state}: derulare laterală`).toBeLessThanOrEqual(0);
      problems.push(
        ...(await accessibilityProblems(page)).map((p) => `${colorScheme} ${state} — ${p}`),
        ...(await small()).map((p) => `${colorScheme} ${state} — sub 44 px: ${p}`),
      );
    };
    await page.goto(`${LIST}&vedere=de-procesat`);
    await page.waitForLoadState("networkidle");
    await check("lista filtrată");
    await page.goto(LIST);
    await page.waitForLoadState("networkidle");
    await check("lista");
    await item(page, "g2").getByRole("button").click();
    await expect(sheet(page).getByRole("link", { name: "Deschide comanda" })).toBeVisible();
    await check("foaia comenzii");
    await sheet(page).getByRole("button", { name: "Închide panoul" }).click();
    await page.getByRole("button", { name: "Selectează" }).click();
    await item(page, "g2").getByRole("checkbox").check();
    await expect(page.locator("[data-phone-selected]")).toHaveText("1 selectate");
    await check("selecție");
    await page.getByRole("button", { name: "Gata" }).click();
    await page.getByRole("button", { name: "Mai multe" }).click();
    await expect(sheet(page).getByRole("button", { name: "Exportă CSV" })).toBeVisible();
    await check("meniul «⋯»");
    await sheet(page).getByRole("button", { name: "Închide", exact: true }).click();
    await page.locator("[data-order-filters] summary").click();
    await expect(page.getByLabel("Stare comandă")).toBeVisible();
    await check("filtre");
    await page.getByRole("button", { name: "Închide filtrele" }).click();
    await expect(page.getByLabel("Stare comandă")).toBeHidden();
  }
  expect(problems).toEqual([]);
  await page.context().close();
});

test("tabla și tabelul: contrast și nume în ambele teme", async ({ browser }) => {
  const page = await signedIn(browser, owner, DESKTOP);
  const problems: string[] = [];
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const url of [LIST, `${LIST}&afisare=tabel`]) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      problems.push(
        ...(await accessibilityProblems(page)).map((p) => `${colorScheme} ${url} — ${p}`),
      );
    }
  }
  expect(problems).toEqual([]);
  await page.context().close();
});

test("acțiunile merg din foaie și de pe fișă, cu aceleași confirmări ca pe pagina comenzii", async ({
  browser,
}) => {
  const page = await signedIn(browser, owner, DESKTOP);
  await page.goto(LIST);
  await steps(page, "g1").click();
  // fișa trece în «Gata de trimis» abia după ce serverul a schimbat starea
  await expect(column(page, "ready").locator(`[data-order-card="${number("g1")}"]`)).toBeVisible();
  await expect(column(page, "prepare").locator("[data-board-count]")).toHaveText("3");

  await steps(page, "p1").click();
  await expect(sheet(page).getByLabel("Suma primită (lei)")).toBeVisible();
  await sheet(page).getByRole("button", { name: "Renunță" }).click();
  await expect(sheet(page)).toHaveCount(0);

  await steps(page, "r1").click();
  await expect(page).toHaveURL(new RegExp("/admin/comenzi/[^/]+#shipping$"));
  await page.context().close();

  const phone = await signedIn(browser, owner, PHONE);
  await phone.goto(LIST);
  await item(phone, "g2").getByRole("button").click();
  await sheet(phone).getByRole("button", { name: "Începe pregătirea" }).click();
  // butonul dispare abia după ce foaia a recitit comanda
  await expect(sheetActions(phone)).toHaveText([
    "Deschide comanda",
    "Generează AWB",
    "La furnizor…",
    "Anulează comanda…",
  ]);
  await phone.context().close();
});

test("acțiuni în masă din selecția de telefon: rezultat pe fiecare comandă", async ({
  browser,
}) => {
  const page = await signedIn(browser, owner, PHONE);
  await page.goto(LIST);
  await page.getByRole("button", { name: "Selectează" }).click();
  await item(page, "g3").getByRole("checkbox").check();
  await item(page, "g4").getByRole("checkbox").check();
  await page
    .locator("[data-phone-bulk]")
    .getByRole("button", { name: "Începe pregătirea" })
    .click();
  await sheet(page).getByRole("button", { name: "Confirmă" }).click();
  for (const key of ["g3", "g4"]) {
    await expect(page.locator("[data-bulk-result]")).toContainText(`${number(key)}Reușit`);
  }
  await page.context().close();
});

test("coloană lungă: primele fișe și legătura spre rest, cu același număr ca lista", async ({
  browser,
}) => {
  const extra: E2eBoardOrderSpec[] = Array.from({ length: 12 }, (_, index) => ({
    key: `e${index}`,
    name: `Extra ${index} Probă`,
    status: "confirmed",
    fulfillment: "unfulfilled",
    method: "cod",
    hoursAgo: 40 + index,
  }));
  await seedE2eBoardOrders({
    tag,
    variantSku: product.sku,
    unitPriceMinor: 19_900,
    orders: extra,
  });
  const page = await signedIn(browser, owner, DESKTOP);
  await page.goto(LIST);
  const prepare = column(page, "prepare");
  const total = Number(await prepare.locator("[data-board-count]").innerText());
  expect(total).toBeGreaterThan(10);
  await expect(prepare.locator("[data-order-card]")).toHaveCount(10);
  await prepare.getByRole("link", { name: new RegExp(`încă ${total - 10}`) }).click();
  await expect(page).toHaveURL(/etapa=pregatire/);
  await expect(page.locator("[data-order-row]")).toHaveCount(total);
  await page.context().close();
});

test("«Acasă»: fiecare cifră din «De rezolvat acum» și «La furnizor» e egală cu lista spre care duce", async ({
  browser,
}) => {
  const page = await signedIn(browser, owner, DESKTOP);
  await expect(page.getByRole("heading", { level: 1, name: "Acasă" })).toBeVisible();
  const rows = [
    '[data-todo-row="process"]',
    '[data-todo-row="attention"]',
    '[data-todo-row="payment"]',
    '[data-watch-row="supplier"]',
  ];
  for (const selector of rows) {
    await page.goto("/admin");
    const row = page.locator(selector);
    const count = (await row.locator("[data-count]").innerText()).trim();
    await row.click();
    await expect(page).toHaveURL(/\/admin\/comenzi\?vedere=/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Comenzi (${count})`);
  }
  await page.context().close();
});

test("«Acasă»: fără sume la cine nu are dreptul; fără cardul comenzilor la cine nu vede comenzi", async ({
  browser,
  request,
  baseURL,
}) => {
  for (const account of [warehouse, support]) {
    const page = await signedIn(browser, account, DESKTOP);
    await expect(page.locator('[data-todo-row="payment"]')).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/RON|\blei\b/);
    await expect(page.locator("[data-sales-chart]")).toHaveCount(0);
    await page.context().close();
  }
  const editor = await createAccount(request, baseURL as string, "editor");
  const page = await signedIn(browser, editor, DESKTOP);
  await expect(page.getByRole("heading", { level: 1, name: "Acasă" })).toBeVisible();
  await expect(page.locator('[data-todo-row="process"]')).toHaveCount(0);
  await expect(page.locator('[data-watch-row="supplier"]')).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/RON|\blei\b/);
  await page.context().close();
});

test("«Acasă» pe telefon: «De rezolvat» primul, secțiuni care se deschid, fără derulare laterală, 44 px, ambele teme", async ({
  browser,
}) => {
  const page = await signedIn(browser, owner, PHONE);
  const problems: string[] = [];
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/admin");
    await page.waitForLoadState("networkidle");
    const todo = await page.locator("[data-todo]").boundingBox();
    const sales = await page.locator("[data-sales-month]").boundingBox();
    expect(todo?.y ?? 0).toBeLessThan(sales?.y ?? 0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    problems.push(...(await accessibilityProblems(page)).map((p) => `${colorScheme} — ${p}`));
    for (const name of [/^Stoc /, /^De urmărit/, /^Starea magazinului/]) {
      const toggle = page.getByRole("button", { name });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect((await toggle.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
    }
    await expect(page.locator('[data-watch-row="supplier"]')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    problems.push(
      ...(await accessibilityProblems(page)).map((p) => `${colorScheme} deschise — ${p}`),
    );
  }
  expect(problems).toEqual([]);
  await page.context().close();
});
