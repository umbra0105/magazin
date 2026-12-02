import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  readE2eMediaByName,
  removeE2eAttributes,
  removeE2eCatalogRefs,
  removeE2eProducts,
  resetE2eAppearance,
  restoreE2eCms,
  seedE2eFilterCatalog,
  snapshotE2eCms,
  type E2eCmsSnapshot,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { createAccount, login, type Account } from "./support/card-flow";
import { solidPng } from "./support/png";

/**
 * Capturile Fazei 16a pentru autorevizuire (docs/20 §7): ecranele «Conținut» din admin în ambele teme și pagina de start cu o
 * pagină de conținut în cele trei presets ale vitrinei, la 390 și 1440 px. Se înregistrează DOAR cu `CAPTURE_DIR=<cale>` (un
 * test sărit ar încălca «0 sărite» din poartă). Invarianți: fără derulare orizontală; la 390 px, butoanele, câmpurile și
 * selectoarele din admin au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const tag = randomBytes(3).toString("hex");
  const slug = `e2e-despre-${tag}`;
  const pageId = `capt${tag}`;
  const photo = join(process.cwd(), "local-data", "foto-hero", "piscina-exterior.webp");
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const PRESETS = ["Minimal", "Bold", "Editorial"] as const;
  const problems: string[] = [];
  let owner: Account;
  let snapshot: E2eCmsSnapshot;
  let homeId = "";

  test.describe.configure({ mode: "serial", timeout: 300_000 });

  const revalidate = async (appUrl: string) =>
    createRemoteRevalidator({
      appUrl,
      appKey: process.env["APP_KEY"] ?? "",
      logger: {
        warn: (detail, message) => {
          throw new Error(`${message}: ${JSON.stringify(detail)}`);
        },
      },
    })(["cms", "storefront-chrome", "catalog"]);

  type Row = Record<string, unknown>;
  const rows = (json: string) => JSON.parse(json) as Row[];

  /** Pagina de start cu imagine, o pagină de conținut cu mai multe blocuri și meniuri cu o țintă lipsă, scrise direct. */
  function withContent(base: E2eCmsSnapshot, mediaId: string): E2eCmsSnapshot {
    const now = new Date().toISOString();
    const image = { mediaId, alt: "Piscină exterioară" };
    const pages = rows(base.page).map((row) => {
      if (row["key"] !== "home") return row;
      homeId = row["id"] as string;
      const content = (row["draftContent"] as { type: string; data: Row }[]).map((block) =>
        block.type === "hero" ? { ...block, data: { ...block.data, image } } : block,
      );
      return { ...row, draftContent: content, publishedContent: content };
    });
    const content = [
      {
        id: "capt001",
        type: "textWithImage",
        data: {
          image,
          imagePosition: "left",
          title: "Cine suntem",
          text: "Echipamente pentru piscine, alese și testate. Te ajutăm să alegi pompa, filtrul și acoperirea potrivite.",
          buttonLabel: "Vezi produsele",
          buttonHref: "/magazin",
        },
      },
      {
        id: "capt002",
        type: "richText",
        data: {
          html: `<h2>Cum lucrăm</h2><p>Livrăm în toată țara. Pentru montaj, <a href="/magazin">vezi magazinul</a> sau scrie-ne.</p><ul><li>Consultanță gratuită</li><li>Garanție la echipamente</li></ul><h3>Program</h3><blockquote><p>Luni – vineri, 9:00 – 17:00</p></blockquote>`,
        },
      },
      {
        id: "capt003",
        type: "campaignBanner",
        data: {
          image,
          title: "Pregătește sezonul",
          text: "Pompe, filtre și acoperiri într-un singur loc.",
          buttonLabel: "Descoperă",
          buttonHref: "/magazin",
        },
      },
    ];
    pages.push({
      id: pageId,
      key: null,
      slug,
      title: "Despre noi",
      draftContent: content,
      seoTitle: null,
      seoDescription: null,
      noindex: false,
      status: "published",
      publishedContent: content,
      publishedTitle: "Despre noi",
      publishedSlug: slug,
      publishedSeoTitle: null,
      publishedSeoDescription: null,
      publishedNoindex: false,
      publishedAt: now,
      authorId: null,
      createdAt: now,
      updatedAt: now,
    });
    const menuId = (key: string) => rows(base.menu).find((m) => m["key"] === key)?.["id"] as string;
    const item = (menu: string, position: number, label: string, target: Row): Row => ({
      id: `capt-${menu}-${position}`,
      menuId: menuId(menu),
      parentId: null,
      position,
      label,
      linkType: "url",
      targetId: null,
      url: null,
      openInNewTab: false,
      createdAt: now,
      updatedAt: now,
      ...target,
    });
    const items = [
      ...rows(base.menu_item),
      item("footer-info", 0, "Despre noi", { linkType: "page", targetId: pageId }),
      item("footer-info", 1, "Pagină ștearsă", { linkType: "page", targetId: "inexistenta" }),
      item("header-extra", 0, "Despre noi", { linkType: "page", targetId: pageId }),
      item("header-extra", 1, "Toate produsele", { url: "/magazin" }),
    ];
    return {
      page: JSON.stringify(pages),
      page_media: JSON.stringify([
        { pageId, mediaId, createdAt: now },
        { pageId: homeId, mediaId, createdAt: now },
      ]),
      menu: base.menu,
      menu_item: JSON.stringify(items),
    };
  }

  test.beforeAll(async ({ request, browser, baseURL }) => {
    const origin = baseURL as string;
    await resetE2eAppearance();
    snapshot = await snapshotE2eCms();
    await seedE2eFilterCatalog(tag);
    owner = await createAccount(request, origin, "owner");
    const context = await browser.newContext({ baseURL: origin });
    const page = await context.newPage();
    await login(page, owner, "/admin/media");
    const name = `piscina-${tag}.webp`;
    const data = existsSync(photo) ? readFileSync(photo) : solidPng(1600, 900, [30, 110, 170]);
    const response = await page.request.post(`${origin}/api/media`, {
      headers: { origin, "x-file-name": name },
      data,
    });
    expect(response.status(), await response.text()).toBe(201);
    await expect
      .poll(async () => (await readE2eMediaByName(name))?.status, { timeout: 120_000 })
      .toBe("ready");
    await context.close();
    const media = await readE2eMediaByName(name);
    await restoreE2eCms(withContent(snapshot, media?.id ?? ""));
    await revalidate(origin);
  });

  test.afterAll(async ({ baseURL }) => {
    if (snapshot) await restoreE2eCms(snapshot);
    await removeE2eProducts();
    await removeE2eCatalogRefs();
    await removeE2eAttributes();
    await resetE2eAppearance();
    await revalidate(baseURL as string);
  });

  async function settle(page: Page) {
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 50));
      }
      window.scrollTo(0, 0);
      await document.fonts.ready;
      await Promise.all(
        [...document.images]
          .filter((i) => i.getClientRects().length > 0 && !i.complete)
          .map((i) => new Promise((r) => (i.onload = i.onerror = r))),
      );
    });
  }

  async function shot(page: Page, name: string, options: { admin?: boolean; full?: boolean } = {}) {
    await settle(page);
    const width = page.viewportSize()?.width ?? 0;
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 0) problems.push(`${name}: derulare orizontală ${overflow} px`);
    if (options.admin && width === 390) {
      const small = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(
          "main button, [role=dialog] button, main input:not([type=hidden]):not([type=checkbox]):not([type=radio]), main select, main textarea",
        )) {
          const box = el.getBoundingClientRect();
          if (box.width > 0 && box.height > 0 && box.height < 43.5) {
            const label = (el.textContent || el.getAttribute("aria-label") || el.id).trim();
            out.push(
              `${el.tagName.toLowerCase()} «${label.slice(0, 40)}» ${Math.round(box.height)}px`,
            );
          }
        }
        return out;
      });
      if (small.length > 0) problems.push(`${name}: ținte sub 44 px: ${small.join("; ")}`);
    }
    await page.screenshot({
      path: join(captureDir as string, `${name}.png`),
      fullPage: options.full ?? true,
    });
  }

  async function adminPage(browser: Browser, origin: string, scheme: string, width: number) {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width, height: width === 390 ? 844 : 900 },
      colorScheme: scheme as "light" | "dark",
    });
    await context.addInitScript(
      (theme) => window.localStorage.setItem("ecom-admin-theme", theme),
      scheme,
    );
    const page = await context.newPage();
    await login(page, owner, "/admin/continut/pagini");
    return { context, page };
  }

  test("admin: pagini, pagină nouă, editor, dialogul legăturii, meniuri, alegerea țintei", async ({
    browser,
    baseURL,
  }) => {
    for (const scheme of SCHEMES) {
      for (const width of WIDTHS) {
        const { context, page } = await adminPage(browser, baseURL as string, scheme, width);
        const name = (screen: string) => `admin-${screen}-${scheme}-${width}`;
        await expect(page.locator('[data-page-row="home"]')).toBeVisible();
        await shot(page, name("pagini"), { admin: true });

        await page.goto("/admin/continut/pagini/nou");
        await page.getByLabel("Titlu", { exact: true }).fill("Livrare și plată");
        await page.getByLabel("Adresă", { exact: true }).fill("cos");
        await page.getByRole("button", { name: "Creează ciorna" }).click();
        await expect(page.getByText("este folosită de magazin")).toBeVisible();
        await shot(page, name("pagina-noua"), { admin: true });

        await page.goto(`/admin/continut/pagini/${homeId}`);
        await expect(page.locator('li[data-block="hero"] img')).toBeVisible();
        await shot(page, name("editor-start"), { admin: true });

        await page.goto(`/admin/continut/pagini/${pageId}`);
        const text = page.locator('li[data-block="richText"]').getByRole("textbox");
        await expect(text).toBeVisible();
        await shot(page, name("editor-pagina"), { admin: true });
        await page
          .getByRole("toolbar", { name: "Formatarea textului" })
          .getByRole("button", { name: "Link", exact: true })
          .click();
        const link = page.getByRole("dialog", { name: "Legătură" });
        await link.getByLabel("Adresa legăturii").fill("http://nesigur");
        await link.getByRole("button", { name: "Aplică linkul" }).click();
        await expect(link.getByRole("alert")).toBeVisible();
        await shot(page, name("dialog-legatura"), { admin: true, full: false });
        await link.getByRole("button", { name: "Anulează" }).click();

        await page.goto("/admin/continut/meniuri");
        await expect(page.locator("[data-missing-target]")).toBeVisible();
        await shot(page, name("meniuri"), { admin: true });
        await page
          .locator('[data-menu="footer-info"] li[data-menu-item]')
          .first()
          .getByRole("button", { name: "Schimbă ținta" })
          .click();
        const picker = page.getByRole("dialog", { name: "Alege: Pagină" });
        await expect(picker.getByRole("button", { name: "Alege Despre noi" })).toBeVisible();
        await shot(page, name("alegerea-tintei"), { admin: true, full: false });
        await context.close();
      }
    }
  });

  test("vitrină: pagina de start și pagina de conținut în cele trei presets", async ({
    browser,
    baseURL,
  }) => {
    const origin = baseURL as string;
    for (const preset of PRESETS) {
      const settings = await browser.newContext({ baseURL: origin });
      const admin = await settings.newPage();
      await login(admin, owner, "/admin/setari/aspect");
      await expect(admin.locator("[data-appearance-form]")).toBeVisible();
      // presetul activ nu are buton «Aplică» (la început, Minimal)
      const apply = admin.getByRole("button", { name: `Aplică presetul ${preset}` });
      if ((await apply.count()) > 0) {
        await apply.click();
        const confirm = admin.getByRole("dialog", {
          name: "Înlocuiești valorile cu cele ale presetului?",
        });
        await confirm.getByRole("button", { name: "Înlocuiește" }).click();
        await expect(confirm).toBeHidden();
      }
      await admin.getByLabel("Folosește tema închisă când vizitatorul o are în sistem").check();
      await admin.getByRole("button", { name: "Salvează aspectul" }).click();
      await expect(
        admin.getByRole("status").filter({ hasText: "Aspectul a fost salvat." }),
      ).toBeVisible();
      await settings.close();

      for (const scheme of SCHEMES) {
        for (const width of WIDTHS) {
          const context = await browser.newContext({
            baseURL: origin,
            viewport: { width, height: width === 390 ? 844 : 900 },
            colorScheme: scheme,
          });
          const page = await context.newPage();
          const name = (screen: string) =>
            `vitrina-${preset.toLowerCase()}-${screen}-${scheme}-${width}`;
          await page.goto("/");
          const essential = page.getByRole("button", { name: "Refuz", exact: true });
          if (await essential.isVisible()) await essential.click();
          await expect(page.getByRole("img", { name: "Piscină exterioară" })).toBeVisible();
          await shot(page, name("start"));
          await page.goto(`/${slug}`);
          await expect(page.getByRole("heading", { level: 1, name: "Despre noi" })).toBeVisible();
          await shot(page, name("pagina"));
          if (width === 1440) {
            await page.getByRole("banner").getByRole("button", { name: "Produse" }).click();
            await expect(page.locator("[data-mega-extra]")).toBeVisible();
            await shot(page, name("meniu"), { full: false });
          }
          await context.close();
        }
      }
    }
  });

  test("invarianții capturilor", () => {
    expect(problems).toEqual([]);
  });
}
