import type { Prisma } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { z } from "zod";
import { inTx } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { STOREFRONT_CHROME_TAG } from "../storefront/revalidation";
import {
  CMS_TAG,
  MENU_DEFAULT_DEPTH,
  MENU_KEYS,
  MENU_LABEL_MAX,
  MENU_LINK_TYPES,
  MENU_MAX_ITEMS,
  type MenuKey,
  type MenuLinkType,
} from "./constants";
import { CmsError, cmsValidationError, type CmsIssue } from "./errors";
import { LINK_MESSAGE, isSafeLink } from "./links";
import { readMenus, type MenuItemView, type MenuView } from "./menu-read";
import {
  resolveTargets,
  searchTargetOptions,
  targetKey,
  type TargetOption,
  type TargetRef,
} from "./menu-targets";
import type { CmsDeps } from "./page-service";
import { parseInput } from "./page-support";

/**
 * Meniurile vitrinei (Faza 16a). Citirea cere `content.read`, salvarea cere `content.write`, verificate AICI. Salvarea
 * înlocuiește toate elementele meniului într-o singură tranzacție, scrie `cms.menu.update` (numere, tipuri și id-uri, fără
 * etichete sau adrese) și invalidează cadrul vitrinei.
 */

const label = z
  .string({ error: "Eticheta este obligatorie." })
  .trim()
  .min(1, { error: "Eticheta este obligatorie." })
  .max(MENU_LABEL_MAX, { error: `Eticheta are cel mult ${MENU_LABEL_MAX} de caractere.` });

const itemFields = {
  label,
  linkType: z.enum(MENU_LINK_TYPES, { error: "Alege tipul legăturii." }),
  targetId: z.string().trim().max(40).nullish(),
  url: z.string().trim().nullish(),
  openInNewTab: z.boolean({ error: "Valoare invalidă." }),
  hidden: z.boolean({ error: "Valoare invalidă." }).optional(),
};

interface ItemInput {
  label: string;
  linkType: MenuLinkType;
  targetId?: string | null | undefined;
  url?: string | null | undefined;
  openInNewTab: boolean;
  hidden?: boolean | undefined;
  children?: ItemInput[] | undefined;
}

const item: z.ZodType<ItemInput> = z.lazy(() =>
  z.object({ ...itemFields, children: z.array(item).max(MENU_MAX_ITEMS).optional() }),
);

const itemsSchema = z.object({ items: z.array(item, { error: "Lista de elemente lipsește." }) });

/** Un element de meniu în forma în care se salvează (și în care stă în ciorna magazinului). */
export interface MenuItemDraft {
  label: string;
  linkType: MenuLinkType;
  targetId: string | null;
  url: string | null;
  openInNewTab: boolean;
  hidden: boolean;
  children: MenuItemDraft[];
}

type CleanItem = MenuItemDraft;

/** Elementele citite din bază (sau cele implicite), aduse la forma de salvare. */
export const menuDraftItems = (items: readonly MenuItemView[]): MenuItemDraft[] =>
  items.map((one) => ({
    label: one.label,
    linkType: one.linkType,
    targetId: one.linkType === "url" ? null : (one.targetId ?? ""),
    url: one.linkType === "url" ? (one.url ?? "") : null,
    openInNewTab: one.openInNewTab,
    hidden: one.hidden,
    children: menuDraftItems(one.children),
  }));

const flatten = (items: readonly CleanItem[]): CleanItem[] =>
  items.flatMap((one) => [one, ...flatten(one.children)]);

const depthOf = (items: readonly ItemInput[]): number =>
  items.length === 0 ? 0 : 1 + Math.max(...items.map((one) => depthOf(one.children ?? [])));

function clean(items: readonly ItemInput[], at: string, issues: CmsIssue[]): CleanItem[] {
  return items.map((one, index) => {
    const path = `${at}.${index}`;
    const isUrl = one.linkType === "url";
    const url = isUrl ? (one.url ?? "") : null;
    const targetId = isUrl ? null : (one.targetId ?? "");
    if (isUrl && !isSafeLink(url ?? ""))
      issues.push({ path: `${path}.url`, message: LINK_MESSAGE });
    if (!isUrl && targetId === "")
      issues.push({ path: `${path}.targetId`, message: "Alege ținta legăturii." });
    return {
      label: one.label,
      linkType: one.linkType,
      targetId,
      url,
      openInNewTab: one.openInNewTab,
      hidden: one.hidden ?? false,
      children: clean(one.children ?? [], `${path}.children`, issues),
    };
  });
}

const menuAudit = (items: readonly { linkType: string; targetId: string | null }[]) => ({
  itemCount: items.length,
  // «itemTypes», nu «linkTypes»: jurnalul maschează orice câmp cu «link» în nume (linkurile din emailuri conțin jetoane)
  itemTypes: items.map((one) => one.linkType),
  targetIds: items.flatMap((one) => (one.targetId ? [one.targetId] : [])),
});

export class MenuService {
  constructor(private readonly deps: CmsDeps) {}

  /** Același serviciu, scriind în tranzacția apelantului (publicarea ciornei magazinului). */
  withDb(db: CmsDeps["db"]): MenuService {
    return new MenuService({ ...this.deps, db });
  }

  async list(subject: PermissionSubject | null): Promise<MenuView[]> {
    assertCan(subject, "content.read");
    return readMenus(this.deps.db);
  }

  async searchTargets(
    subject: PermissionSubject | null,
    linkType: string,
    query: string,
  ): Promise<TargetOption[]> {
    assertCan(subject, "content.read");
    const type = MENU_LINK_TYPES.find((t) => t === linkType);
    if (!type || type === "url")
      throw cmsValidationError([{ path: "linkType", message: "Tip de țintă necunoscut." }]);
    return searchTargetOptions(this.deps.db, type, query);
  }

  /**
   * Aceleași verificări ca la salvare (formă, adrese, adâncime, ținte noi), fără nicio scriere: pentru ciorna magazinului.
   * Întoarce elementele în forma de salvare.
   */
  async check(
    subject: PermissionSubject | null,
    key: string,
    items: unknown,
  ): Promise<MenuItemDraft[]> {
    assertCan(subject, "content.write");
    const { menuKey, parsed, wanted } = this.validate(key, items);
    const menu = await this.deps.db.menu.findUnique({ where: { key: menuKey } });
    this.assertDepth(parsed, menu?.maxDepth ?? MENU_DEFAULT_DEPTH[menuKey]);
    const previous = menu
      ? await this.deps.db.menuItem.findMany({ where: { menuId: menu.id } })
      : [];
    await this.assertNewTargetsExist(this.deps.db, wanted, previous);
    return wanted;
  }

  private validate(key: string, items: unknown) {
    const menuKey = MENU_KEYS.find((k) => k === key);
    if (!menuKey) throw new CmsError("CMS_MENU_UNKNOWN", "Meniul nu există.");
    const parsed = parseInput(itemsSchema, { items }).items;
    const issues: CmsIssue[] = [];
    const wanted = clean(parsed, "items", issues);
    if (issues.length > 0) throw cmsValidationError(issues);
    if (flatten(wanted).length > MENU_MAX_ITEMS) {
      throw cmsValidationError([
        { path: "items", message: `Un meniu are cel mult ${MENU_MAX_ITEMS} de elemente.` },
      ]);
    }
    return { menuKey, parsed, wanted };
  }

  private assertDepth(items: readonly ItemInput[], maxDepth: number): void {
    if (depthOf(items) <= maxDepth) return;
    throw new CmsError(
      "CMS_MENU_TOO_DEEP",
      maxDepth === 1
        ? "Acest meniu este o listă simplă: nu are subelemente."
        : `Meniul are cel mult ${maxDepth} niveluri.`,
    );
  }

  async save(subject: PermissionSubject | null, key: string, items: unknown): Promise<void> {
    assertCan(subject, "content.write");
    const { menuKey, parsed, wanted } = this.validate(key, items);
    const change = await inTx(this.deps.db, async (tx) => {
      const menu = await this.lockMenu(tx, menuKey);
      this.assertDepth(parsed, menu.maxDepth);
      const previous = await tx.menuItem.findMany({
        where: { menuId: menu.id },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      });
      await this.assertNewTargetsExist(tx, wanted, previous);
      await tx.menuItem.deleteMany({ where: { menuId: menu.id } });
      await this.insert(tx, menu.id, null, wanted);
      await tx.menu.update({
        where: { id: menu.id },
        data: { updatedAt: this.deps.now?.() ?? new Date() },
      });
      return { before: menuAudit(previous), after: menuAudit(flatten(wanted)) };
    });
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action: "cms.menu.update",
      entity: "menu",
      entityId: menuKey,
      ...change,
    });
    try {
      await this.deps.invalidate?.([CMS_TAG, STOREFRONT_CHROME_TAG]);
    } catch (error) {
      getLogger().warn({ err: error }, "invalidarea cache-ului de meniuri a eșuat");
    }
  }

  private async lockMenu(tx: Prisma.TransactionClient, key: MenuKey) {
    const menu = await tx.menu.upsert({
      where: { key },
      create: { key, maxDepth: MENU_DEFAULT_DEPTH[key] },
      update: {},
    });
    await tx.$queryRaw`SELECT id FROM menu WHERE id = ${menu.id} FOR UPDATE`;
    return menu;
  }

  /** O țintă adăugată acum trebuie să existe; una aflată deja în meniu poate fi ștearsă între timp și rămâne marcată. */
  private async assertNewTargetsExist(
    tx: CmsDeps["db"],
    wanted: readonly CleanItem[],
    previous: readonly { linkType: string; targetId: string | null }[],
  ): Promise<void> {
    const known = new Set(previous.map((row) => `${row.linkType}:${row.targetId}`));
    const added: { ref: TargetRef; path: string }[] = [];
    const collect = (items: readonly CleanItem[], at: string): void =>
      items.forEach((one, index) => {
        if (
          one.linkType !== "url" &&
          one.targetId &&
          !known.has(`${one.linkType}:${one.targetId}`)
        ) {
          added.push({
            ref: { linkType: one.linkType, targetId: one.targetId },
            path: `${at}.${index}.targetId`,
          });
        }
        collect(one.children, `${at}.${index}.children`);
      });
    collect(wanted, "items");
    if (added.length === 0) return;
    const found = await resolveTargets(
      tx,
      added.map((a) => a.ref),
    );
    const issues = added
      .filter((a) => !found.has(targetKey(a.ref)))
      .map((a) => ({ path: a.path, message: "Ținta aleasă nu mai există. Alege alta." }));
    if (issues.length > 0) throw cmsValidationError(issues);
  }

  private async insert(
    tx: Prisma.TransactionClient,
    menuId: string,
    parentId: string | null,
    items: readonly CleanItem[],
  ): Promise<void> {
    for (const [position, { children, ...data }] of items.entries()) {
      const row = await tx.menuItem.create({ data: { ...data, menuId, parentId, position } });
      if (children.length > 0) await this.insert(tx, menuId, row.id, children);
    }
  }
}
