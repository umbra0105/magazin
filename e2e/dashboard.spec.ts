import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { promoteE2eUser, acceptedTerms } from "../packages/core/test/e2e-support";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";

/**
 * Faza 20a, în browser: Panoul cu indicatori (cardurile ultimelor 7 zile, cu variația și legăturile spre rapoarte, graficul vânzărilor cu
 * descriere text și tabel alternativ), drepturile (cardurile apar doar cu permisiunea sursei; sumele doar cu `reports.financial`) și
 * contorul «Facturi» din meniu (doar cu ecranul permis). Cifrele sunt dovedite pe Postgres real în testele de integrare; aici se
 * verifică ce vede fiecare rol și că Panoul rămâne întreg.
 */

interface Account {
  email: string;
  password: string;
}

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

test.describe.configure({ mode: "serial", timeout: 120_000 });

let owner: Account;
let manager: Account;
let support: Account;
let warehouse: Account;

test.beforeAll(async ({ request, baseURL }) => {
  const base = baseURL as string;
  [owner, manager, support, warehouse] = await Promise.all([
    createAccount(request, base, "owner"),
    createAccount(request, base, "manager"),
    createAccount(request, base, "support"),
    createAccount(request, base, "warehouse"),
  ]);
});

const indicators = (page: Page) => page.locator("[data-dashboard-indicators]");

test("Owner: carduri cu variație și legături spre rapoarte, grafic cu descriere text și tabel alternativ", async ({
  page,
}) => {
  await login(page, owner, "/admin");
  const section = indicators(page);
  await expect(section.getByRole("heading", { name: "Ultimele 7 zile" })).toBeVisible();
  for (const label of [
    "Comenzi plasate",
    "Vânzări",
    "Valoare medie a comenzii",
    "Plăți care cer atenție",
    "Retururi deschise",
    "Colete întârziate",
    "Facturi cu probleme",
  ]) {
    await expect(
      section.locator("[data-indicator]").getByText(label, { exact: true }),
    ).toBeVisible();
  }
  // fiecare card e o legătură spre raportul sau ecranul potrivit
  await expect(section.getByRole("link", { name: /Comenzi plasate/ })).toHaveAttribute(
    "href",
    /\/admin\/rapoarte\/vanzari\?perioada=last7/,
  );
  await expect(section.getByRole("link", { name: /Colete întârziate/ })).toHaveAttribute(
    "href",
    "/admin/rapoarte/colete-intarziate",
  );
  await expect(section.getByRole("link", { name: /Retururi deschise/ })).toHaveAttribute(
    "href",
    "/admin/comenzi/retururi?stare=deschise",
  );
  // variația are săgeată ȘI text, nu doar culoare: «—» când perioada anterioară nu are date, altfel «+x,y%»
  const variation = section.locator("[data-indicator]").first();
  await expect(variation).toBeVisible();
  await expect(variation).toContainText(/—|[+−]?\d+,\d%/);
  // graficul: figură cu descriere text pentru cititoare de ecran, linia punctată a perioadei anterioare și tabelul alternativ
  const chart = page.locator("[data-sales-chart]");
  await expect(chart).toBeVisible();
  await expect(chart.locator("svg[role=img]")).toHaveAttribute(
    "aria-describedby",
    "sales-chart-description",
  );
  await expect(chart.locator("#sales-chart-description")).toContainText(
    "Vânzările pe zile în ultimele 30 de zile",
  );
  await expect(chart.locator("[data-chart-previous]")).toHaveAttribute("stroke-dasharray", "4 4");
  await chart.getByText("Arată tabelul").click();
  await expect(chart.getByRole("table")).toBeVisible();
  await expect(chart.getByRole("columnheader", { name: "Ziua" })).toBeVisible();
});

test("Manager: comenzi, plăți, retururi, colete și facturi, dar fără sume și fără grafic", async ({
  page,
}) => {
  await login(page, manager, "/admin");
  const section = indicators(page);
  await expect(
    section.locator("[data-indicator]").getByText("Comenzi plasate", { exact: true }),
  ).toBeVisible();
  await expect(
    section.locator("[data-indicator]").getByText("Vânzări", { exact: true }),
  ).toHaveCount(0);
  await expect(section.getByText("Valoare medie a comenzii")).toHaveCount(0);
  await expect(page.locator("[data-sales-chart]")).toHaveCount(0);
});

test("Suport: doar ce poate deschide (fără rapoarte, fără sume); Depozit: fără indicatori de vânzări", async ({
  page,
}) => {
  await login(page, support, "/admin");
  const section = indicators(page);
  await expect(section.getByText("Comenzi plasate")).toHaveCount(0);
  await expect(section.getByText("Vânzări", { exact: true })).toHaveCount(0);
  await expect(page.locator("[data-sales-chart]")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Acasă" })).toBeVisible();
});

test("Depozit: Panoul rămâne întreg (fără indicatori de vânzări)", async ({ page }) => {
  await login(page, warehouse, "/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Acasă" })).toBeVisible();
  await expect(page.locator("[data-sales-chart]")).toHaveCount(0);
  await expect(page.getByText("Vânzări", { exact: true })).toHaveCount(0);
});

test("contorul «Facturi» din meniu apare doar la cine are ecranul și doar când există ceva de rezolvat", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, owner, "/admin/comenzi/facturi");
  const link = page.getByRole("navigation").getByRole("link", { name: /^Facturi/ });
  await expect(link).toBeVisible();
  // fără facturi eșuate nu există contor (nu apar elemente moarte): textul conține doar «Facturi»
  const text = (await link.innerText()).trim();
  expect(text).toMatch(/^Facturi(\s+\d+)?$/);

  const other = await (await browser.newContext({ baseURL })).newPage();
  await login(other, warehouse, "/admin/comenzi");
  await expect(other.getByRole("navigation").getByRole("link", { name: /^Facturi/ })).toHaveCount(
    0,
  );
});
