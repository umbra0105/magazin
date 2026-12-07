import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * Scripturile altor firme și consimțământul (Faza 16d), pe build de producție, cu scripturile de probă din harness
 * (adrese care nu există, interceptate aici): fără acord nu intră în pagină și nu cer nimic din rețea; după acord pornesc o
 * singură dată; la retragere nu mai sunt active, nici în altă filă. Și bannerul compact pe telefon.
 */
const HARNESS = "/harness-vitrina/consimtamant";
const OUTSIDE = "https://scripturi.example.invalid/**";

type ProbeWindow = Window & {
  probaStatistici?: number;
  probaEticheta?: number;
  stratLaEticheta?: unknown[][];
  dataLayer?: ArrayLike<unknown>[];
};

/** Interceptează adresele de probă pe tot contextul și ține minte ce s-a cerut. */
async function probe(context: BrowserContext): Promise<string[]> {
  const asked: string[] = [];
  await context.route(OUTSIDE, async (route) => {
    const path = new URL(route.request().url()).pathname;
    asked.push(path);
    await route.fulfill({
      contentType: "application/javascript",
      body:
        path === "/g.js"
          ? "window.probaEticheta = (window.probaEticheta || 0) + 1; window.stratLaEticheta = (window.dataLayer || []).map((c) => Array.from(c));"
          : "window.probaStatistici = (window.probaStatistici || 0) + 1;",
    });
  });
  return asked;
}

const banner = (page: Page) => page.locator("[data-consent-banner]");
const scripts = (page: Page) => page.locator("script[data-consent-script]");
const read = (page: Page) =>
  page.evaluate(() => {
    const w = window as ProbeWindow;
    return {
      statistici: w.probaStatistici ?? 0,
      eticheta: w.probaEticheta ?? 0,
      inline: Number(document.body.dataset["probaInline"] ?? 0),
      strat: w.dataLayer ? w.dataLayer.map((command) => Array.from(command)) : null,
      stratLaEticheta: w.stratLaEticheta ?? null,
    };
  });

async function openSettings(page: Page) {
  await page
    .getByRole("contentinfo")
    .getByRole("button", { name: "Setările cookie-urilor" })
    .click();
  return page.getByRole("dialog", { name: "Preferințele pentru cookie-uri" });
}

const DENIED = {
  ad_storage: "denied",
  analytics_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  functionality_storage: "denied",
  personalization_storage: "denied",
  security_storage: "denied",
};

test("fără alegere și după «Refuz» niciun script nu intră în pagină și nimic nu pleacă în rețea", async ({
  page,
  context,
}) => {
  const asked = await probe(context);
  await page.goto(HARNESS);
  await expect(banner(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
  await expect(scripts(page)).toHaveCount(0);

  await banner(page).getByRole("button", { name: "Refuz", exact: true }).click();
  await expect(banner(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Probă de consimțământ");
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
  await expect(scripts(page)).toHaveCount(0);
  const state = await read(page);
  expect([state.statistici, state.eticheta, state.inline]).toEqual([0, 0, 0]);
  // semnalele Google: implicit refuzat, apoi alegerea (tot refuz), fără nicio etichetă
  expect(state.strat?.[0]).toEqual(["consent", "default", DENIED]);
});

test("după «Acceptă tot» fiecare script pornește o singură dată, cu semnalele Google trimise înaintea etichetei", async ({
  page,
  context,
}) => {
  const asked = await probe(context);
  await page.goto(HARNESS);
  await banner(page).getByRole("button", { name: "Acceptă tot", exact: true }).click();
  await expect.poll(async () => (await read(page)).eticheta).toBe(1);
  await expect.poll(async () => (await read(page)).statistici).toBe(1);
  await expect(scripts(page)).toHaveCount(3);
  // o redeschidere a preferințelor cu aceeași alegere nu pornește nimic a doua oară
  const dialog = await openSettings(page);
  await dialog.getByRole("button", { name: "Salvează alegerea" }).click();
  await expect(dialog).toBeHidden();
  const state = await read(page);
  expect([state.statistici, state.eticheta, state.inline]).toEqual([1, 1, 1]);
  expect(asked.sort()).toEqual(["/g.js", "/s.js"]);
  expect(state.stratLaEticheta?.[0]).toEqual(["consent", "default", DENIED]);
  expect(state.stratLaEticheta?.[1]).toEqual([
    "consent",
    "update",
    {
      ...DENIED,
      ad_storage: "granted",
      analytics_storage: "granted",
      ad_user_data: "granted",
      ad_personalization: "granted",
      personalization_storage: "granted",
      security_storage: "granted",
    },
  ]);
});

test("doar «Statistici»: scripturile de marketing nu pornesc", async ({ page, context }) => {
  const asked = await probe(context);
  await page.goto(HARNESS);
  await banner(page).getByRole("button", { name: "Preferințe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Preferințele pentru cookie-uri" });
  await dialog.getByRole("checkbox", { name: /Statistici/ }).check();
  await dialog.getByRole("button", { name: "Salvează alegerea" }).click();
  await expect.poll(async () => (await read(page)).statistici).toBe(1);
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual(["/s.js"]);
  await expect(scripts(page)).toHaveCount(2);
});

test("la retragere scripturile nu mai sunt active, nici în a doua filă", async ({
  page,
  context,
}) => {
  const asked = await probe(context);
  await page.goto(HARNESS);
  await banner(page).getByRole("button", { name: "Acceptă tot", exact: true }).click();
  await expect.poll(async () => (await read(page)).eticheta).toBe(1);
  const other = await context.newPage();
  await other.goto(HARNESS);
  await expect.poll(async () => (await read(other)).eticheta).toBe(1);
  const before = asked.length;

  const dialog = await openSettings(page);
  await dialog.getByRole("checkbox", { name: /Statistici/ }).uncheck();
  await dialog.getByRole("checkbox", { name: /Marketing/ }).uncheck();
  await dialog.getByRole("button", { name: "Salvează alegerea" }).click();

  for (const tab of [page, other]) {
    // pagina se reîncarcă singură, fără scripturi
    await expect(scripts(tab)).toHaveCount(0);
    await expect.poll(async () => (await read(tab)).eticheta).toBe(0);
    await tab.waitForLoadState("networkidle");
    const state = await read(tab);
    expect([state.statistici, state.eticheta, state.inline]).toEqual([0, 0, 0]);
  }
  expect(asked.length).toBe(before);
});

test("vitrina reală nu cere nimic de la altă firmă, nici după «Acceptă tot»", async ({
  page,
  baseURL,
}) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== new URL(baseURL as string).origin) {
      outside.push(url.origin);
    }
  });
  await page.goto("/");
  await banner(page).getByRole("button", { name: "Acceptă tot", exact: true }).click();
  await page.goto("/contact");
  await page.waitForLoadState("networkidle");
  await expect(scripts(page)).toHaveCount(0);
  expect(outside).toEqual([]);
});

test.describe("telefon (390 px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("bannerul e compact: trei butoane pe un rând, de cel puțin 44 px, «Refuz» cât «Acceptă tot»", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(banner(page)).toBeVisible();
    const height = (await banner(page).boundingBox())?.height ?? 0;
    expect(height).toBeLessThanOrEqual(200);
    const boxes = await Promise.all(
      ["Refuz", "Acceptă tot", "Preferințe"].map(async (name) => {
        const button = banner(page).getByRole("button", { name, exact: true });
        // textul nu e tăiat în buton
        expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth), name).toBe(true);
        return (await button.boundingBox())!;
      }),
    );
    const [reject, accept, preferences] = boxes as [
      (typeof boxes)[0],
      (typeof boxes)[0],
      (typeof boxes)[0],
    ];
    expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
    for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(44);
    expect(Math.round(reject.width)).toBe(Math.round(accept.width));
    expect(Math.round(reject.height)).toBe(Math.round(accept.height));
    expect(preferences.width).toBeGreaterThanOrEqual(44);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
