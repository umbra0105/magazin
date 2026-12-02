import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  insertE2eBlockPreset,
  readE2eMediaByName,
  readE2eProductId,
  removeE2eBlockPresets,
  removeE2eProducts,
  restoreE2eCms,
  seedE2eChosenProducts,
  setE2eProductStatus,
  snapshotE2eCms,
  type E2eCmsSnapshot,
} from "../packages/core/test/e2e-support";
import { createRemoteRevalidator } from "../packages/core/src/storefront/revalidation";
import { createAccount, login, type Account } from "./support/card-flow";
import { solidPng } from "./support/png";

/**
 * Capturile Fazei 16b pentru autorevizuire (docs/20 §7): alegerea șablonului, editorul cu carduri restrânse și produse alese
 * manual, dialogurile noi, lista «Blocuri salvate» și previzualizarea ciornei, la 390 și 1440 px, în ambele teme. Se
 * înregistrează DOAR cu `CAPTURE_DIR=<cale>`. Invarianți: fără derulare orizontală; la 390 px, butoanele, câmpurile și
 * selectoarele din admin au cel puțin 44 px.
 */
const captureDir = process.env["CAPTURE_DIR"];

if (captureDir) {
  mkdirSync(captureDir, { recursive: true });
  const tag = randomBytes(3).toString("hex");
  const pageId = `capt${tag}`;
  const photo = join(process.cwd(), "local-data", "foto-hero", "piscina-exterior.webp");
  const WIDTHS = [390, 1440] as const;
  const SCHEMES = ["light", "dark"] as const;
  const problems: string[] = [];
  const presetNames = [`e2e-bloc-${tag} Livrare în toată țara`, `e2e-poza-${tag} Banner de sezon`];
  let owner: Account;
  let snapshot: E2eCmsSnapshot;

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

  test.beforeAll(async ({ request, browser, baseURL }) => {
    const origin = baseURL as string;
    snapshot = await snapshotE2eCms();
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
    const mediaId = (await readE2eMediaByName(name))?.id ?? "";

    const products = await seedE2eChosenProducts(tag, 4);
    const ids: string[] = [];
    for (const product of products) ids.push(await readE2eProductId(product.slug));
    await setE2eProductStatus(products[2]!.slug, "draft");

    const image = { mediaId, alt: "Piscină exterioară" };
    const banner = {
      image,
      title: "Pregătește sezonul de vară cu echipamente verificate",
      text: "Pompe, filtre și acoperiri într-un singur loc.",
      buttonLabel: "Descoperă",
      buttonHref: "/magazin",
    };
    const text = {
      html: "<h2>Cum livrăm</h2><p>Livrăm în toată țara, inclusiv produsele voluminoase. Pentru montaj, scrie-ne.</p>",
    };
    const content = [
      { id: "capt001", type: "campaignBanner", data: banner },
      { id: "capt002", type: "richText", data: text },
      {
        id: "capt003",
        type: "products",
        data: {
          title: "Alese pentru piscina ta",
          text: "",
          source: "manual",
          collectionId: null,
          count: 8,
          linkLabel: "",
          linkHref: "",
          productIds: ids.slice(0, 3),
        },
      },
    ];
    const now = new Date().toISOString();
    const pages = (JSON.parse(snapshot.page) as Row[]).concat({
      id: pageId,
      key: null,
      slug: `e2e-despre-${tag}`,
      title: "Despre noi",
      draftContent: content,
      seoTitle: null,
      seoDescription: null,
      noindex: false,
      status: "draft",
      publishedContent: null,
      publishedTitle: null,
      publishedSlug: null,
      publishedSeoTitle: null,
      publishedSeoDescription: null,
      publishedNoindex: null,
      publishedAt: null,
      authorId: null,
      createdAt: now,
      updatedAt: now,
    });
    const links = (JSON.parse(snapshot.page_media) as Row[]).concat({
      pageId,
      mediaId,
      createdAt: now,
    });
    await restoreE2eCms({
      ...snapshot,
      page: JSON.stringify(pages),
      page_media: JSON.stringify(links),
    });
    await insertE2eBlockPreset(presetNames[0]!, "richText", text);
    await insertE2eBlockPreset(presetNames[1]!, "campaignBanner", banner, [mediaId]);
    await revalidate(origin);
  });

  test.afterAll(async ({ baseURL }) => {
    await removeE2eBlockPresets(tag);
    if (snapshot) await restoreE2eCms(snapshot);
    await removeE2eProducts();
    await revalidate(baseURL as string);
  });

  async function settle(page: Page) {
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => {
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
        const scope = document.querySelector("dialog[open]") ? "dialog[open]" : "main";
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(
          `${scope} button, ${scope} input:not([type=hidden]):not([type=checkbox]):not([type=radio]), ${scope} select, ${scope} textarea`,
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

  test("admin: șabloane, editor, dialoguri, blocuri salvate și previzualizare", async ({
    browser,
    baseURL,
  }) => {
    for (const scheme of SCHEMES) {
      for (const width of WIDTHS) {
        const { context, page } = await adminPage(browser, baseURL as string, scheme, width);
        const name = (screen: string) => `${screen}-${scheme}-${width}`;

        await page.goto("/admin/continut/pagini/nou");
        await page.getByLabel("Titlu", { exact: true }).fill("Livrare și plată");
        await page.getByRole("radio", { name: "Catalog", exact: true }).check();
        await shot(page, name("pagina-noua-sablon"), { admin: true });

        await page.goto(`/admin/continut/pagini/${pageId}`);
        const cards = page.locator("li[data-block]");
        await expect(cards).toHaveCount(3);
        await expect(page.locator("[data-product-chosen] li")).toHaveCount(3);
        await expect(page.getByText("Nu se vede în magazin")).toBeVisible();
        const picker = page.locator('li[data-block="products"]');
        await picker.getByLabel("Caută după nume sau SKU").fill(`ales ${tag}`);
        await picker.getByRole("button", { name: "Caută", exact: true }).click();
        await expect(picker.locator("[data-product-results] li")).toHaveCount(4);
        await cards
          .nth(0)
          .getByRole("button", { name: /^Câmpurile blocului/ })
          .click();
        await shot(page, name("editor"), { admin: true });

        await page.getByRole("button", { name: "Aplică un șablon" }).click();
        await expect(page.getByRole("dialog", { name: "Aplică un șablon" })).toBeVisible();
        await shot(page, name("dialog-sablon"), { admin: true, full: false });
        await page.getByRole("dialog").getByRole("button", { name: "Anulează" }).click();

        await cards
          .nth(1)
          .getByRole("button", { name: /^Salvează ca bloc salvat/ })
          .click();
        const save = page.getByRole("dialog", { name: "Salvează ca bloc salvat" });
        await save.getByLabel("Numele blocului salvat").fill(presetNames[0]!);
        await save.getByRole("button", { name: "Salvează blocul" }).click();
        await expect(save.locator('[data-field-error="name"]')).toBeVisible();
        await shot(page, name("dialog-salvare"), { admin: true, full: false });
        await save.getByRole("button", { name: "Anulează" }).click();

        await page.getByRole("button", { name: "Inserează bloc salvat" }).click();
        const insert = page.getByRole("dialog", { name: "Inserează bloc salvat" });
        await expect(insert.locator("li[data-preset]").first()).toBeVisible();
        await shot(page, name("dialog-inserare"), { admin: true, full: false });
        await insert.getByRole("button", { name: "Închide", exact: true }).last().click();

        await page.locator("#page-title").fill("Despre noi și livrare");
        await expect(page.locator("[data-preview-hint]")).toBeVisible();
        await shot(page, name("editor-nesalvat"), { admin: true, full: false });
        await page.locator("#page-title").fill("Despre noi");

        await page.goto("/admin/continut/blocuri");
        await expect(page.locator("[data-preset-row]")).toHaveCount(2);
        await shot(page, name("blocuri-salvate"), { admin: true });
        await page.getByRole("button", { name: `Șterge «${presetNames[0]}»` }).click();
        await expect(page.getByRole("dialog", { name: "Ștergi blocul salvat?" })).toBeVisible();
        await shot(page, name("dialog-stergere"), { admin: true, full: false });
        await page.getByRole("dialog").getByRole("button", { name: "Anulează" }).click();
        await page.getByRole("button", { name: `Redenumește «${presetNames[1]}»` }).click();
        await expect(page.getByRole("dialog", { name: "Redenumește blocul salvat" })).toBeVisible();
        await shot(page, name("dialog-redenumire"), { admin: true, full: false });
        await page.getByRole("dialog").getByRole("button", { name: "Anulează" }).click();

        await page.goto(`/admin/previzualizare/pagini/${pageId}`);
        await expect(page.locator("[data-preview-banner]")).toBeVisible();
        await shot(page, name("previzualizare"));
        await context.close();
      }
    }
  });

  test("invarianții capturilor", () => {
    expect(problems).toEqual([]);
  });
}
