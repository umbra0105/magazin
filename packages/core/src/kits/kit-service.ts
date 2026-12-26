import { z } from "zod";
import type { AdminWrites } from "../admin/admin-writes";
import type { AuditService } from "../audit/audit-service";
import type { BrandingService } from "../branding/branding-service";
import { DomainError } from "@ecom/shared";
import { DEFAULT_PRESET, configFromPreset } from "../branding/presets";
import type { BrandingConfig } from "../branding/tokens";
import { HOME_PAGE_KEY, type MenuKey } from "../cms/constants";
import { defaultHomeBlocks } from "../cms/defaults";
import { CmsError } from "../cms/errors";
import type { MenuService } from "../cms/menu-service";
import type { PageService } from "../cms/page-service";
import { parseInput } from "../cms/page-support";
import type { Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import type { SettingsService } from "../settings/settings-service";
import { carryMedia, replaceKitSections } from "./carry-media";
import { KIT_IDS, KIT_TEXT_IDS, type KitId } from "./ids";
import { KITS, KIT_TEXTS, findKit, findKitTexts, homeBlocksOf, pageBlocksOf } from "./registry";
import { hasPendingChanges, readMenu, readPage, restoreMenu, restorePage } from "./site-state";
import type { SavedPage, SavedSite } from "./state-schema";
import type { Kit, KitPage, KitTexts } from "./types";

/**
 * Kitul de aspect în admin și la instalare. Toate acțiunile cer `settings.write` și `content.write`, verificate AICI.
 *
 * - `apply` (prima aplicare): tema, antetul și subsolul se văd imediat; conținutul se scrie ca CIORNĂ, pagina de start
 *   publicată și meniurile completate se înlocuiesc doar cu acord.
 * - `changeTexts`: rescrie tot ce a scris kitul (pagina de start, paginile de servicii, meniurile) cu alt set de texte și
 *   publică; fotografiile și secțiunile adăugate de proprietar rămân.
 * - `deactivate`: aduce magazinul de dinainte de kit (sau cel standard) și păstrează deoparte pe cel cu kit.
 * - `bringBack`: aduce la loc magazinul cu kit, cu textele proprietarului.
 *
 * O pagină pe care kitul nu a creat-o nu se atinge niciodată.
 */

export const applyKitSchema = z.strictObject({
  kitId: z.enum(KIT_IDS, { error: "Alege un aspect din listă." }),
  textsId: z.enum(KIT_TEXT_IDS, { error: "Alege textele de pornire." }),
  /** Scrie pe pagina de start secțiunile și textele kitului (fotografiile din secțiunile de același fel rămân). */
  rewriteHome: z.boolean(),
  /** Publică imediat pagina de start a kitului (înlocuiește ce văd vizitatorii). */
  publishHome: z.boolean(),
  /** Înlocuiește meniurile deja completate. */
  replaceMenu: z.boolean(),
});

export const changeTextsSchema = z.strictObject({
  textsId: z.enum(KIT_TEXT_IDS, { error: "Alege textele de pornire." }),
});

/** Adresele paginilor de servicii publicate acum și ale celor lăsate neatinse (au altă pagină pe adresa lor). */
export interface KitSwitchResult {
  pagesPublished: string[];
  pagesSkipped: string[];
}

export interface KitApplyResult {
  pagesCreated: string[];
  pagesSkipped: string[];
  menuReplaced: boolean;
  homePublished: boolean;
}

export interface KitDeps {
  db: Db;
  audit: AuditService;
  pages: Pick<PageService, "create" | "createHome" | "get" | "saveDraft" | "publish" | "unpublish">;
  menus: Pick<MenuService, "list" | "save">;
  branding: BrandingService;
  settings: SettingsService;
  writes: Pick<AdminWrites, "updateSetting" | "saveBranding" | "saveKitState">;
}

type KitStateKey = "kitState.before" | "kitState.saved" | "kitState.pages";

const STANDARD_SITE: SavedSite = { home: null, headerExtra: [], footerInfo: [] };

const assertKitWrite: (
  subject: PermissionSubject | null,
) => asserts subject is PermissionSubject = (subject) => {
  assertCan(subject, "settings.write");
  assertCan(subject, "content.write");
};

/** Tema kitului peste cea curentă: logo-ul, iconița, imaginea de partajare și CSS-ul propriu rămân. */
function kitTheme(kit: Kit, current: BrandingConfig): BrandingConfig {
  return {
    ...configFromPreset(kit.preset),
    logoUrl: current.logoUrl,
    faviconUrl: current.faviconUrl,
    ogImageUrl: current.ogImageUrl,
    customCss: current.customCss,
  };
}

export class KitService {
  constructor(private readonly deps: KitDeps) {}

  async apply(subject: PermissionSubject | null, input: unknown): Promise<KitApplyResult> {
    assertKitWrite(subject);
    const parsed = parseInput(applyKitSchema, input);
    const { kitId, textsId, rewriteHome, replaceMenu } = parsed;
    // fără rescriere nu e nimic de publicat: ciorna proprietarului nu se publică de aici
    const publishHome = rewriteHome && parsed.publishHome;
    const kit = findKit(kitId)!;
    const texts = findKitTexts(textsId)!;

    // întâi se ține minte magazinul de dinainte, cât încă nu s-a scris nimic peste el
    await this.rememberStandard(subject);
    const pages = await this.createPages(subject, texts);
    if (rewriteHome) await this.writeHome(subject, kit, texts, publishHome);
    const menuReplaced = await this.writeMenus(subject, texts, replaceMenu);
    await this.activate(subject, kit, texts);
    // ce era păstrat de la o revenire mai veche e depășit de această aplicare
    await this.forget(subject, "kitState.saved");

    const result = {
      pagesCreated: pages.created,
      pagesSkipped: pages.skipped,
      menuReplaced,
      homePublished: publishHome,
    };
    await this.record(subject, "kit.apply", { kitId, textsId, ...result });
    return result;
  }

  /** Alt set de texte de pornire peste kitul aplicat; se vede imediat în magazin. */
  async changeTexts(subject: PermissionSubject | null, input: unknown): Promise<KitSwitchResult> {
    assertKitWrite(subject);
    const { textsId } = parseInput(changeTextsSchema, input);
    const kit = findKit(await this.deps.settings.get("kit.active"));
    if (!kit) throw new CmsError("CMS_KIT_STATE", "Kitul nu este aplicat.");
    const texts = findKitTexts(textsId)!;

    const { id } = await this.deps.pages.createHome(subject);
    const home = await this.deps.pages.get(subject, id);
    await this.deps.pages.saveDraft(subject, id, {
      title: home.title,
      seoTitle: texts.home.seoTitle,
      seoDescription: texts.home.seoDescription,
      noindex: home.noindex,
      blocks: replaceKitSections(home.blocks, homeBlocksOf(kit, texts)),
    });
    await this.deps.pages.publish(subject, id);

    const tracked = await this.trackedPages();
    for (const page of tracked) {
      if (page.textsId !== texts.id) await this.deps.pages.unpublish(subject, page.id);
    }
    const result: KitSwitchResult = { pagesPublished: [], pagesSkipped: [] };
    for (const page of texts.pages) {
      const own = tracked.find((entry) => entry.textsId === texts.id && entry.slug === page.slug);
      if (!own && (await this.pageAt(page.slug))) {
        result.pagesSkipped.push(page.slug);
        continue;
      }
      const pageId = own?.id ?? (await this.createPage(subject, texts, page));
      if (own) await this.rewritePage(subject, pageId, page);
      await this.deps.pages.publish(subject, pageId);
      result.pagesPublished.push(page.slug);
    }

    await this.writeMenus(subject, texts, true);
    await this.useTexts(subject, texts);
    await this.record(subject, "kit.changeTexts", { kitId: kit.id, textsId, ...result });
    return result;
  }

  /**
   * Revine la aspectul standard: tema, pagina de start și meniurile de dinainte de kit (sau cele standard), iar paginile de
   * servicii ale kitului trec în ciornă. Magazinul cu kit se păstrează deoparte, pentru `bringBack`.
   */
  async deactivate(subject: PermissionSubject | null): Promise<void> {
    assertKitWrite(subject);
    const active = await this.deps.settings.get("kit.active");
    if (active === "") return;
    const [current, previous, before, tracked] = await Promise.all([
      this.deps.branding.getConfig(),
      this.deps.settings.get("kit.previous"),
      this.deps.settings.get("kitState.before"),
      this.trackedPages(),
    ]);
    // păstrarea vine prima; dacă o revenire a fost întreruptă, ce s-a păstrat atunci nu se suprascrie
    if ((await this.deps.settings.get("kitState.saved")) === false) {
      const textsId = (await this.deps.settings.get("kit.textsId")) || KIT_TEXT_IDS[0];
      await this.keep(subject, "kitState.saved", {
        ...(await this.readSite(subject)),
        theme: current,
        textsId,
        republish: await this.publishedPages(tracked),
      });
    }

    await this.useTheme(subject, previous || configFromPreset(DEFAULT_PRESET), current);
    await this.writeSite(subject, before || STANDARD_SITE);
    for (const page of tracked) await this.deps.pages.unpublish(subject, page.id);

    await this.setting(subject, "kit.active", "");
    await this.setting(subject, "kit.textsId", "");
    await this.setting(subject, "kit.previous", false);
    await this.forget(subject, "kitState.before");
    await this.record(subject, "kit.deactivate", { kitId: active });
  }

  /** Aplică din nou kitul scos mai devreme, cu tema, textele, meniurile și paginile așa cum au rămas. */
  async bringBack(subject: PermissionSubject | null): Promise<KitSwitchResult> {
    assertKitWrite(subject);
    const [active, saved] = await Promise.all([
      this.deps.settings.get("kit.active"),
      this.deps.settings.get("kitState.saved"),
    ]);
    if (active !== "" || saved === false) {
      throw new CmsError("CMS_KIT_STATE", "Nu există un kit de adus înapoi.");
    }
    // singurul kit de azi; unul nou își va păstra identificatorul în starea salvată
    const kit = KITS[0]!;
    await this.rememberStandard(subject);
    const current = await this.deps.branding.getConfig();
    await this.setting(subject, "kit.previous", current);
    await this.useTheme(subject, saved.theme, current);
    await this.writeSite(subject, saved);

    const result: KitSwitchResult = { pagesPublished: [], pagesSkipped: [] };
    const tracked = await this.trackedPages();
    for (const { id, pending } of saved.republish) {
      const page = tracked.find((entry) => entry.id === id);
      if (!page) continue;
      try {
        if (pending) await restorePage(this.deps, subject, id, pending);
        else await this.deps.pages.publish(subject, id);
        result.pagesPublished.push(page.slug);
      } catch (error) {
        // între timp adresa a luat-o altă pagină: rămâne ciornă, restul kitului revine
        if (!(error instanceof DomainError)) throw error;
        result.pagesSkipped.push(page.slug);
      }
    }

    await this.setting(subject, "kit.active", kit.id);
    await this.setting(subject, "kit.textsId", saved.textsId);
    await this.forget(subject, "kitState.saved");
    await this.record(subject, "kit.restore", { kitId: kit.id, ...result });
    return result;
  }

  // ---------------------------------------------------------------- pași

  private async createPages(subject: PermissionSubject, texts: KitTexts) {
    const created: string[] = [];
    const skipped: string[] = [];
    for (const page of texts.pages) {
      if (await this.pageAt(page.slug)) {
        skipped.push(page.slug);
        continue;
      }
      await this.createPage(subject, texts, page);
      created.push(page.slug);
    }
    return { created, skipped };
  }

  /** O pagină de servicii nouă (ciornă), ținută minte ca pagină a kitului. */
  private async createPage(
    subject: PermissionSubject,
    texts: KitTexts,
    page: KitPage,
  ): Promise<string> {
    const { id } = await this.deps.pages.create(subject, { title: page.title, slug: page.slug });
    await this.keep(subject, "kitState.pages", [
      ...(await this.trackedPages()),
      { id, textsId: texts.id, slug: page.slug },
    ]);
    await this.deps.pages.saveDraft(subject, id, {
      title: page.title,
      slug: page.slug,
      seoTitle: page.title,
      seoDescription: page.description,
      noindex: false,
      blocks: pageBlocksOf(page),
    });
    return id;
  }

  /** Textele de pornire peste o pagină a kitului; adresa (poate schimbată) și ce a adăugat proprietarul rămân. */
  private async rewritePage(subject: PermissionSubject, id: string, page: KitPage): Promise<void> {
    const current = await this.deps.pages.get(subject, id);
    await this.deps.pages.saveDraft(subject, id, {
      title: page.title,
      slug: current.slug ?? page.slug,
      seoTitle: page.title,
      seoDescription: page.description,
      noindex: current.noindex,
      blocks: replaceKitSections(current.blocks, pageBlocksOf(page)),
    });
  }

  private async writeHome(
    subject: PermissionSubject,
    kit: Kit,
    texts: KitTexts,
    publish: boolean,
  ): Promise<void> {
    const { id } = await this.deps.pages.createHome(subject);
    const current = await this.deps.pages.get(subject, id);
    await this.deps.pages.saveDraft(subject, id, {
      title: current.title,
      seoTitle: texts.home.seoTitle,
      seoDescription: texts.home.seoDescription,
      noindex: current.noindex,
      blocks: carryMedia(current.blocks, homeBlocksOf(kit, texts)),
    });
    if (publish) await this.deps.pages.publish(subject, id);
  }

  /** Meniul de sus și legăturile din subsol spre paginile kitului. Întoarce `true` dacă meniul de sus e cel al kitului. */
  private async writeMenus(
    subject: PermissionSubject,
    texts: KitTexts,
    replace: boolean,
  ): Promise<boolean> {
    const menus = await this.deps.menus.list(subject);
    const isFree = (key: MenuKey) =>
      replace || (menus.find((menu) => menu.key === key)?.items.length ?? 0) === 0;

    if (isFree("footer-info")) {
      const links = [];
      for (const { slug, title } of texts.pages) {
        const page = await this.pageAt(slug);
        if (page) {
          links.push({ label: title, linkType: "page", targetId: page.id, openInNewTab: false });
        }
      }
      await this.deps.menus.save(subject, "footer-info", links);
    }
    if (!isFree("header-extra")) return false;
    await this.deps.menus.save(
      subject,
      "header-extra",
      texts.menu.map((item) => ({ ...item, linkType: "url", openInNewTab: false })),
    );
    return true;
  }

  private async activate(subject: PermissionSubject, kit: Kit, texts: KitTexts): Promise<void> {
    const [active, current] = await Promise.all([
      this.deps.settings.get("kit.active"),
      this.deps.branding.getConfig(),
    ]);
    // tema kitului deja pusă (asistentul de instalare) nu e «aspectul dinainte»
    if (active === "" && current.preset !== kit.preset) {
      await this.setting(subject, "kit.previous", current);
    }
    // o reaplicare păstrează culorile ajustate din admin
    if (current.preset !== kit.preset) {
      await this.deps.writes.saveBranding(kitTheme(kit, current), this.actor(subject));
    }
    await this.setting(subject, "kit.active", kit.id);
    await this.useTexts(subject, texts);
  }

  private async useTexts(subject: PermissionSubject, texts: KitTexts): Promise<void> {
    await this.setting(subject, "kit.textsId", texts.id);
    // titlul magazinului urmează setul de texte, dar unul scris de proprietar rămâne
    const title = await this.deps.settings.get("kit.shopTitle");
    const isStarting = KIT_TEXTS.some((other) => other.shopTitle === title);
    if ((title === "" || isStarting) && title !== texts.shopTitle) {
      await this.setting(subject, "kit.shopTitle", texts.shopTitle);
    }
  }

  // ---------------------------------------------------------------- cele două fețe ale magazinului

  /** Pagina de start și meniurile de acum. */
  private async readSite(subject: PermissionSubject): Promise<SavedSite> {
    const home = await this.deps.db.page.findUnique({ where: { key: HOME_PAGE_KEY } });
    return {
      home: home ? readPage(home) : null,
      headerExtra: await readMenu(this.deps.menus, subject, "header-extra"),
      footerInfo: await readMenu(this.deps.menus, subject, "footer-info"),
    };
  }

  private async writeSite(subject: PermissionSubject, site: SavedSite): Promise<void> {
    const { id } = await this.deps.pages.createHome(subject);
    await restorePage(this.deps, subject, id, site.home ?? (await this.standardHome(subject, id)));
    await restoreMenu(this.deps, subject, "header-extra", site.headerExtra);
    await restoreMenu(this.deps, subject, "footer-info", site.footerInfo);
  }

  /** Pagina de start cu care pornește un magazin fără kit. */
  private async standardHome(subject: PermissionSubject, id: string): Promise<SavedPage> {
    const { title, noindex } = await this.deps.pages.get(subject, id);
    const content = {
      title,
      seoTitle: "",
      seoDescription: "",
      noindex,
      blocks: defaultHomeBlocks(),
    };
    return { ...content, published: content };
  }

  /** Magazinul de dinainte de kit, o singură dată; cât kitul e aplicat nu se mai atinge. */
  private async rememberStandard(subject: PermissionSubject): Promise<void> {
    if ((await this.deps.settings.get("kit.active")) !== "") return;
    if ((await this.deps.settings.get("kitState.before")) !== false) return;
    await this.keep(subject, "kitState.before", await this.readSite(subject));
  }

  /** Paginile create de kit care mai există. */
  private async trackedPages() {
    const tracked = await this.deps.settings.get("kitState.pages");
    if (tracked.length === 0) return tracked;
    const rows = await this.deps.db.page.findMany({
      where: { id: { in: tracked.map((page) => page.id) } },
      select: { id: true },
    });
    const alive = new Set(rows.map((row) => row.id));
    return tracked.filter((page) => alive.has(page.id));
  }

  private async publishedPages(tracked: readonly { id: string }[]) {
    const rows = await this.deps.db.page.findMany({
      where: { id: { in: tracked.map((page) => page.id) }, status: "published" },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => {
      const state = readPage(row);
      return { id: row.id, pending: hasPendingChanges(state) ? state : null };
    });
  }

  /** O temă păstrată, cu logo-ul, iconița și imaginea de partajare de acum. */
  private useTheme(subject: PermissionSubject, theme: BrandingConfig, current: BrandingConfig) {
    const { logoUrl, faviconUrl, ogImageUrl } = current;
    return this.deps.writes.saveBranding(
      { ...theme, logoUrl, faviconUrl, ogImageUrl },
      this.actor(subject),
    );
  }

  private keep(subject: PermissionSubject, key: KitStateKey, value: unknown) {
    return this.deps.writes.saveKitState(key, value, this.actor(subject));
  }

  private async forget(
    subject: PermissionSubject,
    key: "kitState.before" | "kitState.saved",
  ): Promise<void> {
    if ((await this.deps.settings.get(key)) !== false) await this.keep(subject, key, false);
  }

  // ---------------------------------------------------------------- ajutoare

  private pageAt(slug: string) {
    return this.deps.db.page.findFirst({
      where: { OR: [{ slug }, { publishedSlug: slug }] },
      select: { id: true },
    });
  }

  private actor(subject: PermissionSubject) {
    const installer = subject.roles.includes("installer");
    return { id: installer ? null : subject.userId, label: subject.email };
  }

  private setting(subject: PermissionSubject, key: string, value: unknown) {
    return this.deps.writes.updateSetting({ key, value }, this.actor(subject));
  }

  private record(
    subject: PermissionSubject,
    action: string,
    after: Record<string, unknown> & { kitId: KitId },
  ) {
    const actor = this.actor(subject);
    return this.deps.audit.record({
      actorId: actor.id,
      actorLabel: actor.label,
      action,
      entity: "setting",
      entityId: "kit.active",
      after,
    });
  }
}
