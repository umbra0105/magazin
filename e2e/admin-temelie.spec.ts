import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  promoteE2eUser,
  resetE2eAppearance,
  setE2eSetting,
} from "../packages/core/test/e2e-support";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";

/**
 * Cadrul nou al adminului (mini-faza `admin-temelie`): «Caută un ecran» (și Ctrl K) numai printre ecranele permise, telefonul
 * (bara de jos, meniul pe tot ecranul, nicio derulare laterală pe niciun ecran din meniu), culorile salvate în «Aspect» ajung
 * în admin, iar contrastul și numele controalelor se verifică în ambele teme, cu aspectul implicit și cu «Piatră și apă».
 * Schimbă aspectul, comun întregii aplicații: rulează în proiectul serial și îl readuce la implicit înainte și după.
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

test.describe.configure({ mode: "serial", timeout: 240_000 });

let owner: Account;
let support: Account;

test.beforeAll(async ({ request, baseURL }) => {
  await resetE2eAppearance();
  owner = await createAccount(request, baseURL as string, "owner");
  support = await createAccount(request, baseURL as string, "support");
});

test.afterAll(async () => {
  await resetE2eAppearance();
});

const searchBox = (page: Page) => page.getByRole("combobox", { name: "Caută un ecran" });
const results = (page: Page) => page.getByRole("listbox").getByRole("option");

test("«Caută un ecran» și Ctrl K: duce la ecranul ales și arată numai ecranele permise", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, owner, "/admin");
  // un Ctrl K dat înainte de hidratare se pierde: repetăm până primește focusul
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(searchBox(page)).toBeFocused({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await searchBox(page).fill("rol");
  await expect(results(page)).toHaveText(["Roluri · Setări"]);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/setari\/roluri$/);
  await expect(page.getByRole("heading", { level: 1, name: "Roluri" })).toBeVisible();

  const other = await (await browser.newContext({ baseURL })).newPage();
  await login(other, support, "/admin");
  await expect(async () => {
    await other.keyboard.press("Control+k");
    await expect(searchBox(other)).toBeFocused({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  for (const text of ["Roluri", "Toate produsele", "Jurnal de audit"]) {
    await searchBox(other).fill(text);
    await expect(other.getByRole("listbox")).toContainText("Niciun ecran");
    await expect(results(other)).toHaveCount(0);
  }
  await searchBox(other).fill("retragere");
  await expect(results(other)).toHaveCount(1);
  await other.context().close();
});

test("telefon: bară jos, meniul se deschide și se închide, niciun ecran din meniu nu derulează lateral", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page, owner, "/admin");
  const bar = page.getByRole("navigation", { name: "Scurtături" });
  for (const name of ["Acasă", "Comenzi", "Produse", "Clienți"]) {
    await expect(bar.getByRole("link", { name })).toBeVisible();
  }
  const menu = page.getByRole("navigation", { name: "Navigare principală" });
  await expect(menu).toBeHidden();
  await expect(async () => {
    await bar.getByRole("button", { name: "Deschide meniul" }).click();
    await expect(menu).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  const hrefs = await page
    .locator('#admin-sidebar a[href^="/admin"]')
    .evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute("href") as string))]);
  expect(hrefs.length).toBeGreaterThan(30);
  const wide: string[] = [];
  const unreachable: string[] = [];
  for (const href of hrefs) {
    const response = await page.goto(href);
    const h1 = page.getByRole("heading", { level: 1 }).first();
    await expect(h1, href).toBeVisible();
    if ((response?.status() ?? 0) >= 400 || page.url().includes("acces-interzis")) {
      unreachable.push(href);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 0) wide.push(`${href} (+${overflow}px)`);
  }
  expect(unreachable, "ecrane din meniu care nu se deschid").toEqual([]);
  expect(wide, "ecrane cu derulare laterală la 375 px").toEqual([]);

  // titlul stă sub bara de sus: ecranele din meniu n-au firimituri, paginile de detaliu au doar legătura «înapoi»
  const crumbs = page.getByRole("navigation", { name: "Poziția în pagină" });
  await page.goto("/admin/comenzi");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(crumbs).toBeHidden();
  await page.goto("/admin/produse/nou");
  const back = crumbs.getByRole("link");
  await expect(back.filter({ visible: true })).toHaveText(["Toate produsele"]);
  expect((await back.filter({ visible: true }).boundingBox())?.height).toBeGreaterThanOrEqual(44);
});

test("culoarea salvată în «Aspect» ajunge în admin", async ({ page }) => {
  await login(page, owner, "/admin/setari/aspect");
  const surface = page.locator('[data-surface="admin"]').first();
  const action = () =>
    surface.evaluate((el) => (el as HTMLElement).style.getPropertyValue("--action"));
  expect(await action()).not.toContain("#7a1f5c");
  await page
    .getByRole("group", { name: "Tema deschisă" })
    .getByLabel("Acțiune", { exact: true })
    .fill("#7a1f5c");
  await page.getByRole("button", { name: "Salvează aspectul" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Aspectul a fost salvat." }),
  ).toBeVisible();
  await page.goto("/admin");
  await expect.poll(action).toContain("light-dark(#7a1f5c");
});

/** Textele vizibile cu contrast sub prag și controalele fără nume, pe pagina curentă. */
async function accessibilityProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    const rgba = (color: string): number[] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r as number, g as number, b as number, (a as number) / 255];
    };
    const over = (top: number[], bottom: number[]) => [
      ...[0, 1, 2].map(
        (i) =>
          (top[i] as number) * (top[3] as number) +
          (bottom[i] as number) * (1 - (top[3] as number)),
      ),
      1,
    ];
    const background = (el: Element): number[] => {
      const layers: number[][] = [];
      for (let node: Element | null = el; node; node = node.parentElement) {
        const color = rgba(getComputedStyle(node).backgroundColor);
        if ((color[3] as number) > 0) layers.push(color);
        if (color[3] === 1) break;
      }
      return layers.reduceRight((under, layer) => over(layer, under), [255, 255, 255, 1]);
    };
    const luminance = (color: number[]) =>
      [0, 1, 2]
        .map((i) => (color[i] as number) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * ([0.2126, 0.7152, 0.0722][i] as number), 0);
    const ratio = (a: number[], b: number[]) => {
      const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
      return (high + 0.05) / (low + 0.05);
    };

    const problems: string[] = [];
    const root = document.querySelector('[data-surface="admin"]') as Element;
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      // previzualizarea din «Aspect» arată vitrina, nu adminul; elementele oprite sunt scutite de WCAG
      if (el.closest("[data-appearance-preview], :disabled, [aria-disabled='true'], .sr-only")) {
        continue;
      }
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      const text = [...el.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? "")
        .join("")
        .trim();
      const style = getComputedStyle(el);
      if (text && !el.closest("option")) {
        const bg = background(el);
        const size = Number.parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        const value = ratio(over(rgba(style.color), bg), bg);
        if (value < (large ? 3 : 4.5) - 0.05) {
          problems.push(`contrast ${value.toFixed(2)}: «${text.slice(0, 40)}»`);
        }
      }
      if (el.matches('button, a[href], input:not([type="hidden"]), select, textarea')) {
        const labelled = (el as HTMLInputElement).labels?.length;
        const name =
          el.getAttribute("aria-label") ||
          el.getAttribute("aria-labelledby") ||
          el.getAttribute("title") ||
          el.textContent?.trim() ||
          el.querySelector("img[alt]:not([alt=''])");
        if (!labelled && !name) problems.push(`fără nume: ${el.outerHTML.slice(0, 80)}`);
      }
    }
    return problems;
  });
}

const CHECKED_SCREENS = [
  "/admin",
  "/admin/comenzi",
  "/admin/comenzi/plati",
  "/admin/produse",
  "/admin/produse/stoc",
  "/admin/clienti",
  "/admin/marketing/reduceri",
  "/admin/continut/pagini",
  "/admin/rapoarte/vanzari",
  "/admin/setari/firma",
  "/admin/setari/aspect",
  "/admin/sistem/actualizari",
];

for (const theme of ["default", "stone-water"] as const) {
  const themeName = theme === "default" ? "aspectul implicit" : "«Piatră și apă»";
  test(`contrast și nume de controale, ${themeName}, în tema deschisă și închisă`, async ({
    page,
  }) => {
    await resetE2eAppearance();
    if (theme === "stone-water") await setE2eSetting("appearance.theme", theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, owner, "/admin");
    // proba verificatorului: un text palid și un buton fără nume, puse intenționat, trebuie raportate
    await page.locator("main").evaluate((main) => {
      main.insertAdjacentHTML(
        "beforeend",
        `<div data-probe><p style="color:#bbbbbb;background:#ffffff">sonda palidă</p><button type="button" style="width:2rem;height:2rem"></button></div>`,
      );
    });
    const probe = await accessibilityProblems(page);
    expect(probe.join("\n")).toContain("sonda palidă");
    expect(probe.join("\n")).toContain("fără nume");
    const problems: string[] = [];
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      for (const url of CHECKED_SCREENS) {
        await page.goto(url);
        await page.waitForLoadState("networkidle");
        problems.push(
          ...(await accessibilityProblems(page)).map((p) => `${colorScheme} ${url} — ${p}`),
        );
      }
    }
    expect(problems).toEqual([]);
  });
}
