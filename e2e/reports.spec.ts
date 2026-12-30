import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { promoteE2eUser, acceptedTerms } from "../packages/core/test/e2e-support";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";

/**
 * Faza 20a, în browser: grupul «Rapoarte» din meniu, perioada (presetări, interval liber, interval prea lung), cele șapte rapoarte, exportul
 * CSV pentru Excel (UTF-16LE cu BOM, TAB), drepturile (Suport nu intră; Manager vede numerele, nu și sumele; Contabilul vede sumele și TVA)
 * și configurarea rapoartelor programate (doar cu `settings.write`). Nu creez date de comenzi: starea goală și drepturile sunt ce se
 * verifică aici; cifrele sunt dovedite pe Postgres real în testele de integrare. Conturile de probă au rol atribuit direct și se șterg la
 * curățarea globală.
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

let accountant: Account;
let manager: Account;
let support: Account;
let owner: Account;

test.beforeAll(async ({ request, baseURL }) => {
  const base = baseURL as string;
  [accountant, manager, support, owner] = await Promise.all([
    createAccount(request, base, "accountant"),
    createAccount(request, base, "manager"),
    createAccount(request, base, "support"),
    createAccount(request, base, "owner"),
  ]);
});

const reportsGroup = (page: Page) =>
  page.getByRole("navigation").getByRole("button", { name: "Rapoarte", exact: true });

test.describe("Contabil: sume, TVA, export", () => {
  test("«Rapoarte» duce la Vânzări; grupul din meniu are ecranele permise și se deschide singur", async ({
    page,
  }) => {
    await login(page, accountant, "/admin/rapoarte");
    await expect(page).toHaveURL(/\/admin\/rapoarte\/vanzari/);
    await expect(page.getByRole("heading", { level: 1, name: "Vânzări" })).toBeVisible();
    await expect(reportsGroup(page)).toHaveAttribute("aria-expanded", "true");
    const nav = page.getByRole("navigation");
    for (const name of [
      "Vânzări",
      "Stoc",
      "Retururi",
      "Cupoane și vouchere",
      "TVA de raportat",
      "Clienți",
      "Colete întârziate",
    ]) {
      await expect(nav.getByRole("link", { name, exact: true }).first()).toBeVisible();
    }
    // configurarea rapoartelor programate cere `settings.write`: Contabilul nu o are
    await expect(nav.getByRole("link", { name: "Rapoarte programate" })).toHaveCount(0);
    await expect(page.getByText("Vânzări", { exact: true }).first()).toBeVisible();
    await expect(page.locator("[data-report-cards]")).toBeVisible();
    // cele două cifre diferite, etichetate clar
    await expect(page.locator("[data-report-cards]").getByText("Încasat")).toBeVisible();
    await expect(page.locator("[data-report-cards]").getByText("Vânzări")).toBeVisible();
  });

  test("perioada: presetare, interval liber, interval greșit și interval peste 400 de zile", async ({
    page,
  }) => {
    await login(page, accountant, "/admin/rapoarte/vanzari");
    await page.getByRole("link", { name: "Luna trecută" }).click();
    await expect(page).toHaveURL(/perioada=lastMonth/);
    await expect(page.getByRole("link", { name: "Luna trecută" })).toHaveAttribute(
      "aria-current",
      "true",
    );

    await page.getByLabel("De la").fill("2020-01-01");
    await page.getByLabel("Până la").fill("2024-01-01");
    await page.getByRole("button", { name: "Aplică" }).click();
    await expect(page.locator("#report-period-error")).toContainText("cel mult 400 de zile");

    await page.getByLabel("De la").fill("2030-02-30");
    await page.getByLabel("Până la").fill("2030-03-01");
    await page.getByRole("button", { name: "Aplică" }).click();
    await expect(page.locator("#report-period-error")).toContainText("zile care există");

    await page.getByLabel("De la").fill("2030-03-01");
    await page.getByLabel("Până la").fill("2030-03-10");
    await page.getByRole("button", { name: "Aplică" }).click();
    await expect(page).toHaveURL(/de=2030-03-01&pana=2030-03-10/);
    await expect(page.getByText("Perioada: 2030-03-01 – 2030-03-10")).toBeVisible();
  });

  test("grupările de vânzări și cele șapte ecrane se deschid fără eroare", async ({ page }) => {
    await login(page, accountant, "/admin/rapoarte/vanzari");
    for (const name of [
      "Pe luni",
      "Pe produs",
      "Pe categorie",
      "Pe brand",
      "Pe județ (livrare)",
      "Pe zile",
    ]) {
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute(
        "aria-current",
        "true",
      );
      await expect(page.locator("main")).not.toContainText("nu se poate încărca acum");
      await expect(page.locator("#report-period-error")).toHaveCount(0);
    }
    for (const path of ["stoc", "retururi", "reduceri", "tva", "clienti", "colete-intarziate"]) {
      const response = await page.goto(`/admin/rapoarte/${path}`);
      expect(response?.status(), path).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("main")).not.toContainText("nu se poate încărca acum");
    }
  });

  test("TVA: textul «Informativ…» pe ecran; exportul CSV are BOM UTF-16LE, TAB și același text", async ({
    page,
  }) => {
    await login(page, accountant, "/admin/rapoarte/tva");
    await expect(
      page
        .getByText(
          "Informativ: nu este document fiscal; sursa de adevăr este programul de facturare.",
        )
        .first(),
    ).toBeVisible();
    const href = await page
      .getByRole("link", { name: "Descarcă CSV pentru Excel" })
      .getAttribute("href");
    expect(href).toContain("/api/admin/rapoarte/export?");
    const response = await page.request.get(href as string);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/csv");
    expect(response.headers()["content-disposition"]).toMatch(
      /tva-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv/,
    );
    const bytes = await response.body();
    expect([bytes[0], bytes[1]]).toEqual([0xff, 0xfe]);
    const text = new TextDecoder("utf-16le").decode(bytes);
    expect(text).toContain("Cota TVA");
    expect(text).toContain("\t");
    expect(text).not.toContain("sep=");
    expect(text).toContain(
      "Informativ: nu este document fiscal; sursa de adevăr este programul de facturare.",
    );
  });

  test("exportul vânzărilor pe produs: antet în română, diacritice păstrate, descărcare cu raport și filtre în adresă", async ({
    page,
  }) => {
    await login(page, accountant, "/admin/rapoarte/vanzari?grupare=product&perioada=last30");
    const href = await page
      .getByRole("link", { name: "Descarcă CSV pentru Excel" })
      .getAttribute("href");
    expect(href).toContain("raport=sales");
    expect(href).toContain("grupare=product");
    const response = await page.request.get(href as string);
    expect(response.status()).toBe(200);
    const text = new TextDecoder("utf-16le").decode(await response.body());
    expect(text).toContain("SKU");
    expect(text).toContain("Valoare linii");
    expect(text).toContain("Bucăți");
  });

  test("Colete întârziate: pragul din setări și filtrul pe fel", async ({ page }) => {
    await login(page, accountant, "/admin/rapoarte/colete-intarziate");
    await expect(page.getByText(/Prag: \d+ zile? lucrătoare?/).first()).toBeVisible();
    await expect(page.getByLabel("Fel")).toBeVisible();
    await page.getByLabel("Fel").selectOption("not_picked_up");
    await page.getByRole("button", { name: "Filtrează" }).click();
    await expect(page).toHaveURL(/fel=not_picked_up/);
  });
});

test.describe("Manager: numere fără sume", () => {
  test("vede Vânzări cu comenzi și bucăți, fără «Vânzări» în bani, fără «Încasat» și fără ecranul TVA", async ({
    page,
  }) => {
    await login(page, manager, "/admin/rapoarte/vanzari");
    await expect(page.getByRole("heading", { level: 1, name: "Vânzări" })).toBeVisible();
    const cards = page.locator("[data-report-cards]");
    await expect(cards.getByText("Comenzi plasate")).toBeVisible();
    await expect(cards.getByText("Încasat")).toHaveCount(0);
    await expect(cards.getByText("Valoare medie a comenzii")).toHaveCount(0);
    await expect(
      page.getByRole("navigation").getByRole("link", { name: "TVA de raportat" }),
    ).toHaveCount(0);
    await expect(page.locator("main").getByText("Încasat")).toHaveCount(0);

    // ruta TVA cere `reports.financial`: fără el, «Acces interzis»
    await page.goto("/admin/rapoarte/tva");
    await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
    // exportul TVA nu produce niciun octet
    const vat = await page.request.get("/api/admin/rapoarte/export?raport=vat&perioada=last30");
    expect(vat.status()).toBe(403);
    expect((await vat.body()).length).toBeLessThan(200);
    // exportul de vânzări are doar coloane numerice
    const sales = await page.request.get(
      "/api/admin/rapoarte/export?raport=sales&grupare=month&perioada=last30",
    );
    expect(sales.status()).toBe(200);
    const header = new TextDecoder("utf-16le").decode(await sales.body());
    expect(header).toContain("Comenzi");
    expect(header).not.toContain("Încasat");
  });
});

test.describe("Suport: fără rapoarte", () => {
  test("meniul nu are grupul «Rapoarte», ruta duce la «Acces interzis», exportul răspunde 403", async ({
    page,
  }) => {
    await login(page, support, "/admin");
    await expect(
      page.getByRole("navigation").getByRole("button", { name: "Rapoarte", exact: true }),
    ).toHaveCount(0);
    await page.goto("/admin/rapoarte/vanzari");
    await expect(page).toHaveURL(/\/admin\/acces-interzis$/);
    const response = await page.request.get(
      "/api/admin/rapoarte/export?raport=sales&perioada=last30",
    );
    expect(response.status()).toBe(403);
    expect((await response.body()).length).toBeLessThan(200);
  });
});

test.describe("Owner: rapoarte programate", () => {
  test("ecranul de configurare: destinatari din listă, fără adrese libere; Contabilul nu îl deschide", async ({
    page,
    browser,
    baseURL,
  }) => {
    await login(page, owner, "/admin/rapoarte/programate");
    await expect(
      page.getByRole("heading", { level: 1, name: "Rapoarte programate" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Vânzări" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Colete întârziate" })).toBeVisible();
    await expect(page.locator("[data-scheduled-reports] input[type=email]")).toHaveCount(0);
    await expect(page.locator("[data-scheduled-reports] input[type=text]")).toHaveCount(0);
    // contul de probă al Contabilului e în lista destinatarilor (are rol și email verificat? doar dacă e verificat); lista există
    await expect(page.getByText("Destinatari").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvează" })).toBeVisible();

    const other = await (await browser.newContext({ baseURL })).newPage();
    await login(other, accountant, "/admin/rapoarte/programate");
    await expect(other).toHaveURL(/\/admin\/acces-interzis$/);
  });
});
