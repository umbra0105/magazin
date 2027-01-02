/** Formulare publice (contact, newsletter, cont de client) și o pagină de conținut, toate cu adresa de email de probă. */
import { randomBytes } from "node:crypto";

import type { Page } from "@playwright/test";

import { click, expect, type Session } from "../browser";
import { SkipProbe, type Probe } from "../runner";

const saveDraft = async (page: Page) => {
  await click(page.getByRole("button", { name: "Salvează ciorna" }));
  await expect(page.locator("[data-save-bar]").getByRole("status")).not.toBeEmpty();
};

export const formProbes: Probe<Session>[] = [
  {
    id: "contact",
    title: "Formularul de contact: mesajul ajunge în administrare",
    async run(session) {
      const page = await session.visitor();
      await session.goto(page, "/contact");
      const form = page.locator("[data-contact-form]");
      if ((await form.count()) === 0) throw new SkipProbe("Formularul de contact este oprit.");
      const message = `Mesaj de probă ${session.data.tag}`;
      await form.getByLabel("Nume", { exact: true }).fill(`Client ${session.data.tag}`);
      await form.getByLabel("Email", { exact: true }).fill(session.config.probeEmail);
      await form.getByLabel("Mesaj", { exact: true }).fill(message);
      await form.getByRole("checkbox").check();
      // magazinul refuză trimiterile mai rapide decât le poate face un om
      await page.waitForTimeout(5000);
      await click(form.getByRole("button", { name: "Trimite mesajul" }));
      await expect(page.locator("[data-contact-sent]")).toBeVisible();
      expect(new URL(page.url()).search).toBe("");
      const admin = await session.admin();
      await session.goto(admin, "/admin/continut/mesaje");
      const inbox = admin.locator("main");
      await expect(inbox.getByRole("link", { name: /^Spam/ }).first()).toBeVisible();
      // la rulări repetate în aceeași oră, magazinul pune mesajul la «Spam» (limita pe adresă), fără să-i spună clientului
      if (!(await inbox.innerText()).includes(session.data.tag))
        await click(inbox.getByRole("link", { name: /^Spam/ }).first());
      await expect(inbox).toContainText(session.data.tag);
    },
  },
  {
    id: "newsletter",
    title: "Abonarea la newsletter cere confirmare",
    async run(session) {
      const page = await session.visitor();
      await session.goto(page, "/");
      const form = page.locator("[data-newsletter-form]");
      if ((await form.count()) === 0) throw new SkipProbe("Funcția «Newsletter» este oprită.");
      await form.getByLabel("Adresa ta de email").fill(session.config.probeEmail);
      await page.waitForTimeout(3000);
      await click(form.getByRole("button", { name: "Mă abonez" }));
      await expect(page.locator("[data-newsletter-sent]")).toContainText("Dacă adresa e validă");
      const admin = await session.admin();
      await session.goto(admin, "/admin/marketing/abonati");
      await expect(admin.locator("main")).toContainText(session.config.probeEmail);
    },
  },
  {
    id: "cont-client",
    title: "Cont de client nou: acord obligatoriu, parolă scurtă refuzată, confirmare pe email",
    async run(session) {
      const password = `Proba-${randomBytes(9).toString("base64url")}`;
      const page = await session.visitor();
      await session.goto(page, "/inregistrare");
      const name = page.getByLabel("Nume", { exact: true });
      const email = page.getByLabel("Email", { exact: true });
      const secret = page.getByLabel("Parolă", { exact: true });
      const submit = page.getByRole("button", { name: "Creează contul" });
      await name.fill(`Client ${session.data.tag}`);
      await email.fill(session.config.probeEmail);
      await secret.fill("scurt");
      await click(submit);
      await expect(secret).toHaveAttribute("aria-invalid", "true");
      await secret.fill(password);
      await click(submit);
      await expect(page.locator("main")).toContainText("Bifează acordul");
      for (const label of ["Termeni și condiții", "Politica de confidențialitate"])
        await expect(
          page.locator("main").getByRole("link", { name: label }).first(),
        ).toHaveAttribute("target", "_blank");
      await page.locator("main").getByRole("checkbox").first().check();
      await click(submit);
      await expect(page.locator("main")).toContainText(/Verifică-ți emailul|Există deja un cont/);

      // fără confirmare (sau cu altă parolă, dacă adresa avea deja cont) nu se poate intra
      await session.goto(page, "/autentificare");
      await page.getByLabel("Email").fill(session.config.probeEmail);
      await page.getByLabel("Parolă", { exact: true }).fill(password);
      await click(page.getByRole("button", { name: "Intră în cont" }));
      await expect(page.getByRole("alert").filter({ hasText: /\S/ }).first()).toBeVisible();
      expect(new URL(page.url()).pathname).toBe("/autentificare");
    },
  },
  {
    id: "pagina-cms",
    title: "Pagină de conținut: ciornă, previzualizare, publicare, retragere",
    async run(session) {
      const { tag } = session.data;
      const title = `Despre probă ${tag}`;
      const slug = tag.toLowerCase();
      const text = `Text de probă ${tag}`;
      const admin = await session.admin();
      await session.goto(admin, "/admin/continut/pagini/nou");
      await admin.getByLabel("Titlu", { exact: true }).fill(title);
      const address = admin.getByLabel("Adresă", { exact: true });
      await address.fill("cos");
      await click(admin.getByRole("button", { name: "Creează ciorna" }));
      await expect(admin.locator("main")).toContainText("este folosită de magazin");
      await address.fill(slug);
      await admin.getByRole("radio", { name: /^Catalog/ }).check();
      await click(admin.getByRole("button", { name: "Creează ciorna" }));
      await admin.waitForURL(/\/admin\/continut\/pagini\/(?!nou$)[^/]+$/);
      await expect(admin.locator("li[data-block]").first()).toBeVisible();
      await admin.getByLabel("Tip de bloc").selectOption({ label: "Text liber" });
      await click(admin.getByRole("button", { name: "Adaugă bloc" }));
      const box = admin
        .locator('li[data-block="richText"]')
        .getByRole("textbox", { name: "Textul" });
      await click(box);
      await admin.keyboard.type(text);
      await saveDraft(admin);

      const visitor = await session.visitor();
      await session.goto(visitor, `/${slug}`, { status: 404 });
      const [preview] = await Promise.all([
        admin.waitForEvent("popup"),
        click(admin.getByRole("link", { name: "Previzualizează ciorna" })),
      ]);
      await expect(preview.locator("[data-preview-banner]")).toBeVisible();
      await expect(preview.locator("body")).toContainText(text);
      const stranger = await session.visitor();
      await stranger.goto(preview.url());
      expect(new URL(stranger.url()).pathname).toBe("/autentificare");
      await expect(stranger.locator("body")).not.toContainText(text);

      await click(admin.getByRole("button", { name: "Publică", exact: true }));
      await expect(admin.getByRole("button", { name: "Retrage din publicare" })).toBeVisible();
      await session.goto(visitor, `/${slug}`);
      await expect(visitor.locator("main")).toContainText(text);
      const sitemap = async () => (await session.fetch("/sitemap.xml")).text;
      await session.check("pagina apare în sitemap", async () => {
        await expect.poll(sitemap, { timeout: 30_000 }).toContain(`/${slug}`);
      });

      await click(admin.getByRole("button", { name: "Retrage din publicare" }));
      await click(
        admin
          .getByRole("dialog", { name: "Retragi pagina din publicare?" })
          .locator("[data-confirm]"),
      );
      await expect(admin.getByRole("button", { name: "Retrage din publicare" })).toHaveCount(0);
      await session.goto(visitor, `/${slug}`, { status: 404 });
    },
  },
];
