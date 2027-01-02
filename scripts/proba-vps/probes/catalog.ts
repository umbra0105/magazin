/**
 * Catalog: proba își creează categoria și produsul (cu eticheta rulării în nume), le publică și le verifică în magazin.
 * Comenzile de mai târziu cumpără acest produs. La final produsul trece pe «Ciornă» (nu se șterge nimic).
 */
import type { Page } from "@playwright/test";

import { click, expect, expectNoSideScroll, type Session } from "../browser";
import { SkipProbe, StopRun, type Probe } from "../runner";

/** Prețul de intrare pus pe produsul de probă; nu trebuie să apară nicăieri în magazin. */
const COST = "37,91";
const PRICE = 12345;

export const lei = (bani: number) => (bani / 100).toFixed(2).replace(".", ",");

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Salvează", exact: true });
const saved = (page: Page) => page.getByRole("status").filter({ hasText: "salvate" });

export function product(session: Session) {
  const found = session.data.product;
  if (!found) throw new SkipProbe("Produsul de probă nu a fost creat.");
  return found;
}

export async function editProduct(session: Session, page: Page, query = ""): Promise<void> {
  await session.goto(page, `/admin/produse/${product(session).id}${query}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(product(session).title);
}

export async function setStatus(
  session: Session,
  page: Page,
  status: "active" | "draft",
): Promise<void> {
  await editProduct(session, page);
  await page.getByLabel("Stare", { exact: true }).selectOption(status);
  await click(save(page));
  await expect(saved(page)).toBeVisible();
}

export const catalogProbes: Probe<Session>[] = [
  {
    id: "categorie-noua",
    title: "Categorie nouă",
    async run(session) {
      const name = `Categorie ${session.data.tag}`;
      const page = await session.admin();
      await session.goto(page, "/admin/produse/categorii");
      await click(page.getByRole("button", { name: "Categorie nouă" }));
      const dialog = page.getByRole("dialog", { name: "Categorie nouă" });
      await dialog.getByLabel("Nume").fill(name);
      await click(dialog.getByRole("button", { name: "Salvează" }));
      await expect(dialog).toBeHidden();
      await expect(page.locator(`[data-category-name="${name}"]`).first()).toBeVisible();
      session.data.category = name;
    },
  },
  {
    id: "produs",
    title: "Produs nou: ciornă ascunsă, publicare, preț, SKU unic",
    needs: ["categorie-noua"],
    async run(session) {
      const { tag, category } = session.data;
      const title = `Pompă de probă ${tag}`;
      const sku = tag;
      const admin = await session.admin();
      await session.goto(admin, "/admin/produse/nou");
      await admin.getByLabel("Titlu", { exact: true }).fill(title);
      await admin.getByLabel("SKU (cod intern)").fill(sku);
      await admin.getByLabel("Preț (lei, cu TVA)").fill("abc");
      await click(admin.getByRole("button", { name: "Creează produsul" }));
      await expect(admin.getByLabel("Preț (lei, cu TVA)")).toHaveAttribute("aria-invalid", "true");
      await admin.getByLabel("Preț (lei, cu TVA)").fill(lei(PRICE));
      await admin.getByLabel("Categorie").selectOption({ label: category ?? "" });
      await click(admin.getByRole("button", { name: "Creează produsul" }));
      await admin.waitForURL(/\/admin\/produse\/[A-Za-z0-9_-]+\?created=1/);
      const id = new URL(admin.url()).pathname.split("/").at(-1) ?? "";
      // adresa produsului e numele fără diacritice, cu liniuțe
      const slug = title
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      session.data.product = { title, sku, id, slug, price: PRICE };

      const visitor = await session.visitor();
      await session.goto(visitor, `/produs/${slug}`, { status: 404 });

      await click(tab(admin, "Prețuri"));
      await session.check("preț fără TVA la editare", async () => {
        const note = admin.getByText(/Fără TVA \(/).first();
        if ((await note.count()) === 0) return; // firmă neplătitoare de TVA
        const rate = Number(
          /\((\d+(?:,\d+)?)%\)/.exec(await note.innerText())?.[1]?.replace(",", "."),
        );
        await expect(note).toContainText(lei(Math.round(PRICE / (1 + rate / 100))));
      });
      await admin.getByLabel("Preț redus (lei, cu TVA)").fill(lei(PRICE + 5000));
      await click(save(admin));
      await expect(admin.getByLabel("Preț redus (lei, cu TVA)")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await admin.getByLabel("Preț redus (lei, cu TVA)").fill("");
      const cost = admin.locator('input[id^="purchase-amount-"]').first();
      if ((await cost.count()) > 0) {
        await cost.fill(COST);
        await click(admin.locator("form", { has: cost }).getByRole("button"));
        await expect(cost).toHaveValue(COST);
      }
      await setStatus(session, admin, "active");

      await session.goto(visitor, `/produs/${slug}`);
      await expect(visitor.locator("h1")).toHaveText(title);
      await expect(visitor.locator("main")).toContainText(`${lei(PRICE)} lei`);
      await session.check("date structurate pentru Google", async () => {
        await expect(visitor.locator('script[type="application/ld+json"]').first()).toBeAttached();
      });

      // al doilea produs cu același SKU e refuzat
      await session.goto(admin, "/admin/produse/nou");
      await admin.getByLabel("Titlu", { exact: true }).fill(`${title} dublură`);
      await admin.getByLabel("SKU (cod intern)").fill(sku);
      await admin.getByLabel("Preț (lei, cu TVA)").fill("10");
      await click(admin.getByRole("button", { name: "Creează produsul" }));
      await expect(admin.locator("[data-problem]").first()).toBeVisible();

      await session.goto(admin, `/admin/produse?q=${encodeURIComponent(sku)}`);
      await expect(admin.locator(`[data-product-title="${title}"]`).first()).toBeVisible();
      await session.goto(admin, `/admin/produse?q=${tag}-fara-rezultat`);
      await expect(admin.locator("main")).toContainText("Niciun produs nu corespunde");
    },
  },
  {
    id: "produs-imagine",
    title: "Imagine încărcată și pusă pe produs",
    needs: ["produs"],
    async run(session) {
      const admin = await session.admin();
      const name = `imagine-${session.data.tag.toLowerCase()}`;
      // o imagine adevărată, făcută pe loc: captura unei pagini goale
      const blank = await session.visitor();
      await blank.setContent('<body style="margin:0;height:900px;background:#2a7f9e"></body>');
      const buffer = await blank.screenshot();
      await session.goto(admin, "/admin/media");
      await admin
        .locator('input[type="file"]')
        .first()
        .setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer });
      await expect(
        admin.locator("[data-media-card]").filter({ hasText: name }).getByText("Gata", {
          exact: true,
        }),
      ).toBeVisible({ timeout: 90_000 });

      await editProduct(session, admin, "?tab=media");
      await click(admin.getByRole("button", { name: "Adaugă din bibliotecă" }));
      const picker = admin.getByRole("dialog", { name: "Alege imaginile produsului" });
      await picker.getByLabel("Caută după nume, text alternativ sau tag").fill(name);
      await click(picker.getByRole("button", { name: "Caută" }));
      await click(picker.locator("[data-media-card]").first());
      await click(picker.getByRole("button", { name: "Alege 1 imagine" }));
      await expect(admin.locator("[data-media-item]")).toHaveCount(1);

      const visitor = await session.visitor();
      await session.goto(visitor, `/produs/${product(session).slug}`);
      const image = visitor.locator(`main img[alt*="${session.data.tag}"]`).first();
      await expect(image).toBeVisible();
      await expect
        .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
      const source = (await image.getAttribute("src")) ?? "";
      expect(source, "adresa imaginii arată numele fișierului").not.toContain(name);
      expect(source).not.toContain("original");
    },
  },
  {
    id: "stoc-comanda",
    title: "Stoc: ajustare manuală, istoric, fără stoc negativ",
    needs: ["produs"],
    async run(session) {
      const admin = await session.admin();
      await editProduct(session, admin, "?tab=stoc");
      const manage = admin.getByLabel("Gestionează stocul acestui produs");
      if (!(await manage.isChecked())) {
        await manage.check();
        await click(save(admin));
        await expect(saved(admin)).toBeVisible();
      }
      const open = admin.getByRole("button", { name: /^Ajustează stocul:/ });
      const adjust = async (direction: "Adaugă" | "Scade", amount: string) => {
        await click(open.first());
        const dialog = admin.getByRole("dialog", { name: /^Ajustează stocul:/ });
        await dialog.getByLabel("Motiv").selectOption({ label: "Alt motiv" });
        await dialog.getByRole("radio", { name: direction }).check();
        await dialog.getByLabel("Cantitate").fill(amount);
        await dialog.getByLabel("Text (obligatoriu)").fill(`Proba ${session.data.tag}`);
        await click(dialog.getByRole("button", { name: "Salvează ajustarea" }));
        return dialog;
      };
      const added = await adjust("Adaugă", "20");
      await expect(added).toContainText("Stoc ajustat");
      await click(added.getByRole("button", { name: "Închide" }).last());
      await expect(added).toBeHidden();
      await expect(admin.locator("[data-stock-quantities]")).toContainText("20");
      const refused = await adjust("Scade", "1000");
      await expect(refused.getByRole("alert").first()).toBeVisible();
      await click(refused.getByRole("button", { name: "Renunță" }));

      await session.goto(admin, `/admin/produse/stoc?q=${encodeURIComponent(session.data.tag)}`);
      await expect(admin.locator("main")).toContainText(product(session).title);
      // istoricul arată mișcarea, cu textul scris de probă
      await click(admin.getByRole("link", { name: /^Istoricul stocului:/ }).first());
      await expect(admin.locator("main")).toContainText(`Proba ${session.data.tag}`);
    },
  },
  {
    id: "catalog-vitrina",
    title: "Magazin: filtre pe telefon și căutare cu sugestii, cu și fără diacritice",
    needs: ["produs"],
    async run(session) {
      const phone = await session.visitor({ device: "telefon" });
      await session.goto(phone, "/magazin");
      const sheet = phone.locator("[data-filter-sheet]");
      if ((await sheet.count()) > 0) {
        await click(sheet.locator("summary").first());
        await expect(sheet).toHaveAttribute("open", "");
      }
      await expectNoSideScroll(phone);

      const page = await session.visitor();
      await session.goto(page, "/");
      const search = page.getByRole("combobox").first();
      await search.fill(`pompa de proba ${session.data.tag}`);
      const options = page.getByRole("listbox").getByRole("option");
      await expect(options.first()).toBeVisible();
      await search.press("ArrowDown");
      await expect(search).toHaveAttribute("aria-activedescendant", /.+/);
      await search.press("Escape");
      await expect(page.getByRole("listbox")).toHaveCount(0);
      // ce face Escape cu textul se verifică separat («cautare-escape»)
      await search.fill(`pompa de proba ${session.data.tag}`);
      await search.press("Enter");
      await page.waitForURL(/\/cautare\?q=/);
      await expect(page.locator("main")).toContainText(product(session).title);
      await session.goto(
        page,
        `/cautare?q=${encodeURIComponent(`pompă probă ${session.data.tag}`)}`,
      );
      await expect(page.locator("main")).toContainText(product(session).title);
    },
  },
  {
    id: "roboti",
    title: "Sitemap, robots.txt, llms.txt și feed, fără ciorne și fără prețul de achiziție",
    needs: ["produs"],
    async run(session) {
      const page = await session.visitor();
      const read = async (target: string) => {
        const response = await session.fetch(target);
        expect(response.status, target).toBe(200);
        return response.text;
      };
      const draft = await session.admin();
      const { slug, sku } = product(session);
      await setStatus(session, draft, "draft");
      await session.check("ciorna nu e în sitemap", async () => {
        expect(await read("/sitemap.xml")).not.toContain(slug);
      });
      await setStatus(session, draft, "active");

      const robots = await read("/robots.txt");
      expect(robots).toContain("Disallow");
      expect(robots).not.toContain("Disallow: /feed");
      const llms = await read("/llms.txt");
      // sitemap-ul poate fi un index cu mai multe fișiere
      let sitemap = await read("/sitemap.xml");
      for (const match of sitemap.matchAll(/<loc>([^<]+\/sitemap\/[^<]+)<\/loc>/g))
        sitemap += await read(new URL(match[1] ?? "").pathname);
      await session.check("produsul activ este în sitemap", async () => {
        await expect
          .poll(
            async () =>
              sitemap.includes(slug) ? true : (await read("/sitemap.xml")).includes(slug),
            {
              timeout: 30_000,
            },
          )
          .toBe(true);
      });
      const feed = await session.fetch("/feed/google.xml");
      const feedText = feed.status === 200 ? feed.text : "";
      if (feedText.includes(sku))
        await session.check("prețul din feed", async () => {
          expect(feedText).toContain(`${(product(session).price / 100).toFixed(2)} RON`);
        });
      await session.goto(page, `/produs/${slug}`);
      for (const [where, text] of [
        ["pagina produsului", await page.content()],
        ["sitemap", sitemap],
        ["llms.txt", llms],
        ["feed", feedText],
      ] as const)
        if (text.includes(COST) || text.includes(COST.replace(",", ".")))
          throw new StopRun(`Prețul de achiziție apare în magazin (${where}). Anunță imediat.`);
    },
  },
  {
    id: "garantie",
    title: "Notificarea de garanție legală pe pagina produsului",
    needs: ["produs"],
    async run(session) {
      const page = await session.visitor();
      await session.goto(page, `/produs/${product(session).slug}`);
      const notice = page.locator("[data-guarantee-notice]");
      const popup = page.getByRole("dialog", { name: "Garanția legală" });
      await expect(popup).toBeHidden();
      await click(notice.getByRole("button").first());
      await expect(popup.locator("[data-guarantee-image]")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
      await click(notice.getByRole("button").first());
      await click(popup.getByRole("button", { name: "Închide" }));
      await expect(popup).toBeHidden();
    },
  },
];
