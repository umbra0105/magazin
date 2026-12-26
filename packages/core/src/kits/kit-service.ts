import { z } from "zod";
import type { AdminWrites } from "../admin/admin-writes";
import type { AuditService } from "../audit/audit-service";
import type { BrandingService } from "../branding/branding-service";
import { DEFAULT_PRESET, PRESETS, configFromPreset } from "../branding/presets";
import type { BrandingConfig } from "../branding/tokens";
import type { MenuKey } from "../cms/constants";
import type { MenuService } from "../cms/menu-service";
import type { PageService } from "../cms/page-service";
import { parseInput } from "../cms/page-support";
import type { Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import type { SettingsService } from "../settings/settings-service";
import { carryMedia } from "./carry-media";
import { KIT_IDS, KIT_TEXT_IDS, type KitId } from "./ids";
import { KIT_TEXTS, findKit, findKitTexts, homeBlocksOf, pageBlocksOf } from "./registry";
import type { Kit, KitTexts } from "./types";

/**
 * Aplicarea unui kit de aspect. Cere `settings.write` și `content.write`, verificate AICI. Ce se vede imediat: tema, antetul
 * și subsolul kitului. Conținutul se scrie ca CIORNĂ: paginile noi rămân nepublicate, pagina de start publicată nu se
 * atinge fără acord, o pagină care are deja adresa rămâne cum e, iar un meniu completat se înlocuiește doar cu acord.
 * Aspectul dinainte se păstrează, ca dezactivarea să-l aducă înapoi.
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

export interface KitApplyResult {
  pagesCreated: string[];
  pagesSkipped: string[];
  menuReplaced: boolean;
  homePublished: boolean;
}

export interface KitDeps {
  db: Db;
  audit: AuditService;
  pages: Pick<PageService, "create" | "createHome" | "get" | "saveDraft" | "publish">;
  menus: Pick<MenuService, "list" | "save">;
  branding: BrandingService;
  settings: SettingsService;
  writes: Pick<AdminWrites, "updateSetting" | "saveBranding">;
}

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

    const pages = await this.createPages(subject, texts);
    if (rewriteHome) await this.writeHome(subject, kit, texts, publishHome);
    const menuReplaced = await this.writeMenus(subject, texts, replaceMenu);
    await this.activate(subject, kit, texts);

    const result = {
      pagesCreated: pages.created,
      pagesSkipped: pages.skipped,
      menuReplaced,
      homePublished: publishHome,
    };
    await this.record(subject, "kit.apply", { kitId, textsId, ...result });
    return result;
  }

  /** Revine la aspectul standard. Paginile și meniurile rămân (sunt conținutul magazinului). */
  async deactivate(subject: PermissionSubject | null): Promise<void> {
    assertKitWrite(subject);
    const active = await this.deps.settings.get("kit.active");
    if (active === "") return;
    const [current, previous] = await Promise.all([
      this.deps.branding.getConfig(),
      this.deps.settings.get("kit.previous"),
    ]);
    const standard = PRESETS[current.preset].extra ? configFromPreset(DEFAULT_PRESET) : current;
    const base = previous || standard;
    await this.deps.writes.saveBranding(
      {
        ...base,
        logoUrl: current.logoUrl,
        faviconUrl: current.faviconUrl,
        ogImageUrl: current.ogImageUrl,
      },
      this.actor(subject),
    );
    await this.setting(subject, "kit.active", "");
    await this.setting(subject, "kit.textsId", "");
    await this.setting(subject, "kit.previous", false);
    await this.record(subject, "kit.deactivate", { kitId: active });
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
      const { id } = await this.deps.pages.create(subject, { title: page.title, slug: page.slug });
      await this.deps.pages.saveDraft(subject, id, {
        title: page.title,
        slug: page.slug,
        seoTitle: page.title,
        seoDescription: page.description,
        noindex: false,
        blocks: pageBlocksOf(page),
      });
      created.push(page.slug);
    }
    return { created, skipped };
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
    await this.setting(subject, "kit.textsId", texts.id);
    // titlul magazinului urmează setul de texte, dar unul scris de proprietar rămâne
    const title = await this.deps.settings.get("kit.shopTitle");
    const isStarting = KIT_TEXTS.some((other) => other.shopTitle === title);
    if ((title === "" || isStarting) && title !== texts.shopTitle) {
      await this.setting(subject, "kit.shopTitle", texts.shopTitle);
    }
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
