import { createHash } from "node:crypto";
import { Prisma } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { z } from "zod";
import type { SettingActor } from "../../admin/admin-writes";
import type { AuditService } from "../../audit/audit-service";
import { themeContentSchema } from "../../branding/theme-style";
import { inTx, type Db } from "../../db-tx";
import { assertCan, type PermissionSubject } from "../../rbac/can";
import { STOREFRONT_CHROME_TAG } from "../../storefront/revalidation";
import { CMS_TAG, MENU_KEYS, STORE_TEXTS_TAG, type MenuKey } from "../constants";
import { CmsError, cmsValidationError } from "../errors";
import { readMenus } from "../menu-read";
import { menuDraftItems, type MenuItemDraft, type MenuService } from "../menu-service";
import { canonicalJson } from "../page-support";
import { addRevision, REVISIONS_KEPT } from "../revisions";
import {
  CHROME_FIELDS,
  LOGO_FIELDS,
  type ChromeField,
  type ChromeValues,
  type StoreAppearance,
} from "./appearance";
import { cleanText, textProblem, type TextRule } from "./text-rules";

export type { TextRule };

/**
 * Părțile comune ale magazinului editate direct pe site: textele fixe, meniurile, antetul, subsolul și logo-ul
 * (mini-faza `editor-magazin`). Totul se strânge într-o ciornă; publicul vede doar ce s-a publicat.
 *
 *  - Citirea cere `content.read`; texte și meniuri cer `content.write`; antetul, subsolul și logo-ul cer în plus
 *    `settings.write`, ca ecranul «Aspect».
 *  - Fără suprascrieri pe tăcute: ciorna are o versiune (doi oameni în editor), iar meniurile și setările schimbate între
 *    timp din ecranele lor ies la publicare ca nepotriviri (`conflicts`), până se alege ce rămâne.
 */

export const STORE_SCOPE = "store";
const ROW = "default";

export interface ChromeChange {
  value: string | null;
  /** Valoarea publicată când a început modificarea. */
  base: string | null;
  /** Logo-ul arătat de tema de bază, când diferă de `value` (doar după o revenire). */
  shown?: string | null;
}

export interface StoreDraft {
  /** `null` = revenire la textul din cod. */
  texts: Record<string, string | null>;
  menus: Partial<Record<MenuKey, { items: MenuItemDraft[]; base: string }>>;
  chrome: Partial<Record<ChromeField, ChromeChange>>;
}

export interface StorePublic {
  texts: Record<string, string>;
  /** Logo-ul publicat din editor (tema de bază). */
  logoMediaId: string | null;
}

export interface StoreState {
  published: StorePublic & {
    chrome: ChromeValues;
    menus: Record<MenuKey, MenuItemDraft[]>;
  };
  draft: StoreDraft;
  version: number;
  /** Părțile schimbate în ciornă: `text:<cheie>`, `menu:<cheie>`, `chrome:<câmp>`. */
  changes: string[];
  /** Părțile din ciornă schimbate între timp din alt ecran. */
  conflicts: string[];
}

/** Cum arată magazinul cu ciorna aplicată (previzualizarea din editor). */
export interface StorePreview {
  texts: Record<string, string>;
  menus: Partial<Record<MenuKey, MenuItemDraft[]>>;
  chrome: ChromeValues;
  logoMediaId: string | null;
}

export interface StoreRevision {
  number: number;
  publishedAt: Date;
  authorName: string | null;
  changedTexts: number;
}

interface StoreSnapshot {
  texts: Record<string, string>;
  logoMediaId: string | null;
  menus: Record<MenuKey, MenuItemDraft[]>;
  chrome: ChromeValues;
  media: Record<string, string>;
}

interface Row {
  texts: Record<string, string>;
  draft: StoreDraft;
  logoMediaId: string | null;
  version: number;
}

export interface StoreContentDeps {
  db: Db;
  audit: AuditService;
  menus: MenuService;
  appearance: StoreAppearance;
  /** Regula unui text, din catalogul aplicației; `undefined` dacă textul nu există. */
  textRule: (key: string) => TextRule | undefined;
  invalidate?: (tags: readonly string[]) => Promise<void> | void;
  now?: () => Date;
}

const emptyDraft = (): StoreDraft => ({ texts: {}, menus: {}, chrome: {} });

const hashOf = (value: unknown): string =>
  createHash("sha256").update(canonicalJson(value)).digest("hex");

const same = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b);

const conflict = (message: string, parts: readonly string[] = []) =>
  new CmsError("CMS_DRAFT_CONFLICT", message, { parts: [...parts] });

const staleDraft = () =>
  conflict("Ciorna a fost schimbată în alt loc. Reîncarcă editorul și mai încearcă.");

const invalid = (path: string, message: string) => cmsValidationError([{ path, message }]);

const changesOf = (draft: StoreDraft): string[] => [
  ...Object.keys(draft.texts).map((key) => `text:${key}`),
  ...Object.keys(draft.menus).map((key) => `menu:${key}`),
  ...Object.keys(draft.chrome).map((field) => `chrome:${field}`),
];

const mergeTexts = (
  published: Record<string, string>,
  draft: StoreDraft["texts"],
): Record<string, string> => {
  const merged = { ...published };
  for (const [key, value] of Object.entries(draft)) {
    if (value === null) delete merged[key];
    else merged[key] = value;
  }
  return merged;
};

const versionSchema = z.number().int().min(0);
const textInput = z.object({
  key: z.string().min(1).max(200),
  value: z.string().max(20_000).nullable(),
  version: versionSchema,
});
const menuInput = z.object({ key: z.enum(MENU_KEYS), items: z.unknown(), version: versionSchema });
const chromeInput = z.object({
  field: z.enum(CHROME_FIELDS),
  value: z.string().max(2000).nullable(),
  version: versionSchema,
});
const partInput = z.object({ part: z.string().min(3).max(220), version: versionSchema });
const versionInput = z.object({ version: versionSchema });
const publishInput = z.object({ version: versionSchema, overwrite: z.boolean().optional() });
const restoreInput = z.object({ number: z.number().int(), version: versionSchema });

function parsed<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw invalid("input", "Date invalide.");
  return result.data;
}

const taglineSchema = z.string().trim().max(200, { error: "Cel mult 200 de caractere." });

const actorOf = (subject: PermissionSubject): SettingActor => ({
  id: subject.userId,
  label: subject.email,
});

/**
 * Textele publicate ale magazinului, pentru cine nu are serviciul întreg (lucrătorul care trimite emailurile). Doar citire,
 * fără permisiune: sunt textele pe care le vede oricine.
 */
export async function readPublishedStoreTexts(db: Db): Promise<Record<string, string>> {
  const row = await db.storeContent.findUnique({ where: { key: ROW }, select: { texts: true } });
  return (row?.texts ?? {}) as Record<string, string>;
}

export class StoreContentService {
  constructor(private readonly deps: StoreContentDeps) {}

  /** Ce vede orice vizitator: fără permisiune. */
  async publicTexts(): Promise<StorePublic> {
    const row = await this.readRow(this.deps.db);
    return { texts: row.texts, logoMediaId: row.logoMediaId };
  }

  async read(subject: PermissionSubject | null): Promise<StoreState> {
    assertCan(subject, "content.read");
    const row = await this.readRow(this.deps.db);
    const [menus, chrome] = await Promise.all([
      this.publishedMenus(this.deps.db),
      this.deps.appearance.read(),
    ]);
    return {
      published: { texts: row.texts, logoMediaId: row.logoMediaId, menus, chrome },
      draft: row.draft,
      version: row.version,
      changes: changesOf(row.draft),
      conflicts: this.conflictsOf(row.draft, menus, chrome),
    };
  }

  async preview(subject: PermissionSubject | null): Promise<StorePreview> {
    assertCan(subject, "content.read");
    const row = await this.readRow(this.deps.db);
    const chrome = { ...(await this.deps.appearance.read()) };
    for (const [field, change] of Object.entries(row.draft.chrome)) {
      chrome[field as ChromeField] = change.value;
    }
    const logo = row.draft.chrome.logoMediaId;
    return {
      texts: mergeTexts(row.texts, row.draft.texts),
      menus: Object.fromEntries(
        Object.entries(row.draft.menus).map(([key, menu]) => [key, menu.items]),
      ),
      chrome,
      logoMediaId: logo ? (logo.shown === undefined ? logo.value : logo.shown) : row.logoMediaId,
    };
  }

  async saveText(subject: PermissionSubject | null, input: unknown): Promise<{ version: number }> {
    assertCan(subject, "content.write");
    const { key, value, version } = parsed(textInput, input);
    const rule = this.deps.textRule(key);
    if (!rule) throw invalid("value", "Textul nu mai există. Reîncarcă pagina.");
    let text: string | null = null;
    if (value !== null) {
      text = cleanText(value);
      const problem = textProblem(rule, text);
      if (problem) throw invalid("value", problem);
      // textul original scris de mână e tot o revenire
      if (text === rule.original) text = null;
    } else if (rule.locked) {
      throw invalid("value", textProblem(rule, "") as string);
    }
    return this.mutate(subject, version, `text:${key}`, (draft, row) => {
      const published = row.texts[key] ?? null;
      const before = key in draft.texts ? (draft.texts[key] ?? null) : published;
      if (text === published) delete draft.texts[key];
      else draft.texts[key] = text;
      return { before: { value: before }, after: { value: text } };
    });
  }

  async saveMenu(subject: PermissionSubject | null, input: unknown): Promise<{ version: number }> {
    assertCan(subject, "content.write");
    const { key, items, version } = parsed(menuInput, input);
    const wanted = items === null ? null : await this.deps.menus.check(subject, key, items);
    const published = (await this.publishedMenus(this.deps.db))[key];
    return this.mutate(subject, version, `menu:${key}`, (draft) => {
      const before = draft.menus[key]?.items ?? published;
      if (wanted === null || same(wanted, published)) delete draft.menus[key];
      else draft.menus[key] = { items: wanted, base: draft.menus[key]?.base ?? hashOf(published) };
      return { before: { items: before.length }, after: { items: (wanted ?? published).length } };
    });
  }

  async saveChrome(
    subject: PermissionSubject | null,
    input: unknown,
  ): Promise<{ version: number }> {
    assertCan(subject, "content.write");
    assertCan(subject, "settings.write");
    const data = parsed(chromeInput, input);
    const value = await this.chromeValue(data.field, data.value);
    const published = (await this.deps.appearance.read())[data.field];
    return this.mutate(subject, data.version, `chrome:${data.field}`, (draft, row) => {
      const previous = draft.chrome[data.field];
      const before = previous ? previous.value : published;
      // un logo pus din «Aspect» ajunge la tema de bază abia după ce e ales și publicat de aici
      const unseen = data.field === "logoMediaId" && value !== null && value !== row.logoMediaId;
      if (value === published && !unseen) delete draft.chrome[data.field];
      else draft.chrome[data.field] = { value, base: previous ? previous.base : published };
      return { before: { value: before }, after: { value } };
    });
  }

  /** Renunță la o singură modificare din ciornă. */
  async revert(subject: PermissionSubject | null, input: unknown): Promise<{ version: number }> {
    assertCan(subject, "content.write");
    const { part, version } = parsed(partInput, input);
    const at = part.indexOf(":");
    const kind = part.slice(0, at);
    const name = part.slice(at + 1);
    return this.mutate(subject, version, part, (draft) => {
      const group = kind === "text" ? draft.texts : kind === "menu" ? draft.menus : draft.chrome;
      if (!(name in group)) return null;
      delete (group as Record<string, unknown>)[name];
      return { before: { part }, after: {} };
    });
  }

  async discard(subject: PermissionSubject | null, input: unknown): Promise<{ version: number }> {
    assertCan(subject, "content.write");
    const { version } = parsed(versionInput, input);
    const result = await inTx(this.deps.db, async (tx) => {
      const row = await this.lockRow(tx);
      if (row.version !== version) throw staleDraft();
      const parts = changesOf(row.draft);
      if (parts.length === 0) return { version, parts };
      await this.writeRow(tx, { draft: emptyDraft(), version: version + 1 });
      return { version: version + 1, parts };
    });
    if (result.parts.length > 0) {
      await this.record(subject, "cms.store.discard", ROW, { before: { parts: result.parts } });
    }
    return { version: result.version };
  }

  /**
   * Publică ciorna. `overwrite` = omul a văzut ce s-a schimbat între timp în alt ecran și a ales varianta din editor.
   */
  async publish(
    subject: PermissionSubject | null,
    input: unknown,
  ): Promise<{ published: string[] }> {
    assertCan(subject, "content.write");
    const { version, overwrite } = parsed(publishInput, input);
    const now = this.deps.now?.() ?? new Date();
    const parts = await inTx(this.deps.db, async (tx) => {
      const row = await this.lockRow(tx);
      if (row.version !== version) throw staleDraft();
      const changes = changesOf(row.draft);
      if (changes.length === 0) return [];
      const touchesSettings = Object.keys(row.draft.chrome).length > 0;
      if (touchesSettings) assertCan(subject, "settings.write");

      const menuService = this.deps.menus.withDb(tx);
      const menus = await this.publishedMenus(tx);
      const chrome = await this.deps.appearance.read();
      const conflicts = this.conflictsOf(row.draft, menus, chrome);
      if (conflicts.length > 0 && !overwrite) {
        throw conflict(
          "Unele părți au fost schimbate între timp din alt ecran. Alege ce rămâne.",
          conflicts,
        );
      }
      // toate meniurile se verifică înainte de prima scriere
      for (const [key, menu] of Object.entries(row.draft.menus)) {
        await menuService.check(subject, key, menu.items);
      }

      const before: Omit<StoreSnapshot, "media"> = {
        texts: row.texts,
        logoMediaId: row.logoMediaId,
        menus,
        chrome,
      };
      if ((await tx.contentRevision.count({ where: { scope: STORE_SCOPE } })) === 0) {
        await this.recordSnapshot(tx, before, { authorId: null, publishedAt: now });
      }

      for (const [key, menu] of Object.entries(row.draft.menus)) {
        await menuService.save(subject, key, menu.items);
      }
      let logoMediaId = row.logoMediaId;
      if (touchesSettings) {
        const patch: Partial<ChromeValues> = {};
        for (const [field, change] of Object.entries(row.draft.chrome)) {
          patch[field as ChromeField] = change.value;
        }
        await this.deps.appearance.write(patch, actorOf(subject));
        const logo = row.draft.chrome.logoMediaId;
        if (logo) logoMediaId = logo.shown === undefined ? logo.value : logo.shown;
      }
      const texts = mergeTexts(row.texts, row.draft.texts);
      await this.writeRow(tx, {
        texts,
        logoMediaId,
        draft: emptyDraft(),
        version: version + 1,
      });
      await this.recordSnapshot(
        tx,
        {
          texts,
          logoMediaId,
          menus: await this.publishedMenus(tx),
          chrome: await this.deps.appearance.read(),
        },
        { authorId: subject.userId, publishedAt: now },
      );
      return changes;
    });
    if (parts.length === 0) return { published: [] };
    await this.record(subject, "cms.store.publish", ROW, {
      after: { parts, overwrite: overwrite === true },
    });
    await this.invalidate();
    return { published: parts };
  }

  async history(subject: PermissionSubject | null): Promise<StoreRevision[]> {
    assertCan(subject, "content.read");
    const rows = await this.deps.db.contentRevision.findMany({
      where: { scope: STORE_SCOPE, entityId: ROW },
      orderBy: { number: "desc" },
      take: REVISIONS_KEPT,
      include: { author: { select: { name: true } } },
    });
    return rows.map((row) => ({
      number: row.number,
      publishedAt: row.publishedAt,
      authorName: row.author?.name ?? null,
      changedTexts: Object.keys((row.snapshot as unknown as StoreSnapshot).texts).length,
    }));
  }

  /** Pune o variantă publicată în ciornă (în locul ei); publicul se schimbă abia la publicare. */
  async restore(
    subject: PermissionSubject | null,
    input: unknown,
  ): Promise<{ version: number; lostMedia: string[] }> {
    assertCan(subject, "content.write");
    const { number, version } = parsed(restoreInput, input);
    const result = await inTx(this.deps.db, async (tx) => {
      const row = await this.lockRow(tx);
      if (row.version !== version) throw staleDraft();
      const found = await tx.contentRevision.findFirst({
        where: { scope: STORE_SCOPE, entityId: ROW, number },
      });
      if (!found) {
        throw new CmsError("CMS_REVISION_NOT_FOUND", "Varianta nu mai există. Reîncarcă pagina.");
      }
      const snapshot = found.snapshot as unknown as StoreSnapshot;
      const menus = await this.publishedMenus(tx);
      const chrome = await this.deps.appearance.read();
      const draft = emptyDraft();
      for (const key of new Set([...Object.keys(snapshot.texts), ...Object.keys(row.texts)])) {
        const value = snapshot.texts[key] ?? null;
        const rule = this.deps.textRule(key);
        // un text dispărut sau devenit obligatoriu într-o versiune nouă nu se readuce
        if (!rule || (value !== null && textProblem(rule, value) !== null)) continue;
        if (value !== (row.texts[key] ?? null)) draft.texts[key] = value;
      }
      for (const key of MENU_KEYS) {
        const items = snapshot.menus[key];
        if (items && !same(items, menus[key])) {
          draft.menus[key] = { items, base: hashOf(menus[key]) };
        }
      }
      const lost: string[] = [];
      for (const field of CHROME_FIELDS) {
        const value = snapshot.chrome[field];
        const isLogo = field === "logoMediaId";
        const shownDiffers = isLogo && snapshot.logoMediaId !== row.logoMediaId;
        if (value === undefined || (value === chrome[field] && !shownDiffers)) continue;
        if (LOGO_FIELDS.includes(field) && value !== null && !(await this.usableImage(tx, value))) {
          lost.push(snapshot.media[value] ?? value);
          continue;
        }
        draft.chrome[field] = {
          value,
          base: chrome[field],
          ...(isLogo && snapshot.logoMediaId !== value && { shown: snapshot.logoMediaId }),
        };
      }
      if (Object.keys(draft.chrome).length > 0) assertCan(subject, "settings.write");
      await this.writeRow(tx, { draft, version: version + 1 });
      return { version: version + 1, lostMedia: lost, parts: changesOf(draft) };
    });
    await this.record(subject, "cms.store.restore", ROW, {
      after: { revision: number, parts: result.parts },
    });
    return { version: result.version, lostMedia: result.lostMedia };
  }

  /* ---------- intern ---------- */

  private async chromeValue(field: ChromeField, value: string | null): Promise<string | null> {
    if (LOGO_FIELDS.includes(field)) {
      if (value === null || value === "") return null;
      if (!(await this.usableImage(this.deps.db, value))) {
        throw invalid("value", "Fotografia aleasă nu mai există. Alege alta.");
      }
      return value;
    }
    const schema =
      field === "tagline"
        ? taglineSchema
        : themeContentSchema.shape[field as "footerIntro" | "headerCtaHref"];
    const result = schema.safeParse(cleanText(value ?? ""));
    if (!result.success) {
      throw invalid("value", result.error.issues[0]?.message ?? "Valoare invalidă.");
    }
    return result.data;
  }

  private async usableImage(db: Db, id: string): Promise<boolean> {
    const row = await db.media.findFirst({
      where: { id, mime: { startsWith: "image/" }, status: { not: "failed" } },
      select: { id: true },
    });
    return row !== null;
  }

  private async publishedMenus(db: Db): Promise<Record<MenuKey, MenuItemDraft[]>> {
    const menus = await readMenus(db);
    return Object.fromEntries(
      menus.map((menu) => [menu.key, menuDraftItems(menu.items)]),
    ) as Record<MenuKey, MenuItemDraft[]>;
  }

  private conflictsOf(
    draft: StoreDraft,
    menus: Record<MenuKey, MenuItemDraft[]>,
    chrome: ChromeValues,
  ): string[] {
    const menuConflicts = Object.entries(draft.menus)
      .filter(([key, menu]) => {
        const current = menus[key as MenuKey];
        return hashOf(current) !== menu.base && !same(current, menu.items);
      })
      .map(([key]) => `menu:${key}`);
    const chromeConflicts = Object.entries(draft.chrome)
      .filter(([field, change]) => {
        const current = chrome[field as ChromeField];
        return current !== change.base && current !== change.value;
      })
      .map(([field]) => `chrome:${field}`);
    return [...menuConflicts, ...chromeConflicts];
  }

  private async readRow(db: Db): Promise<Row> {
    const row = await db.storeContent.findUnique({ where: { key: ROW } });
    const draft = (row?.draft ?? {}) as Partial<StoreDraft>;
    return {
      texts: (row?.texts ?? {}) as Record<string, string>,
      draft: { ...emptyDraft(), ...draft },
      logoMediaId: row?.logoMediaId ?? null,
      version: row?.version ?? 0,
    };
  }

  private async lockRow(tx: Prisma.TransactionClient): Promise<Row> {
    await tx.$executeRaw`
      INSERT INTO store_content (key, texts) VALUES (${ROW}, '{}'::jsonb) ON CONFLICT (key) DO NOTHING`;
    await tx.$queryRaw`SELECT key FROM store_content WHERE key = ${ROW} FOR UPDATE`;
    return this.readRow(tx);
  }

  private async writeRow(
    tx: Prisma.TransactionClient,
    data: {
      texts?: Record<string, string>;
      draft: StoreDraft;
      logoMediaId?: string | null;
      version: number;
    },
  ): Promise<void> {
    const { draft, ...rest } = data;
    await tx.storeContent.update({
      where: { key: ROW },
      data: {
        ...rest,
        draft:
          changesOf(draft).length === 0
            ? Prisma.DbNull
            : (draft as unknown as Prisma.InputJsonValue),
      },
    });
  }

  private async mutate(
    subject: PermissionSubject,
    version: number,
    part: string,
    change: (draft: StoreDraft, row: Row) => { before: object; after: object } | null,
  ): Promise<{ version: number }> {
    const result = await inTx(this.deps.db, async (tx) => {
      const row = await this.lockRow(tx);
      if (row.version !== version) throw staleDraft();
      const draft = structuredClone(row.draft);
      const diff = change(draft, row);
      if (!diff || same(draft, row.draft)) return { version, diff: null };
      await this.writeRow(tx, { draft, version: version + 1 });
      return { version: version + 1, diff };
    });
    if (result.diff) await this.record(subject, "cms.store.draft.save", part, result.diff);
    return { version: result.version };
  }

  private async recordSnapshot(
    tx: Prisma.TransactionClient,
    state: Omit<StoreSnapshot, "media">,
    by: { authorId: string | null; publishedAt: Date },
  ): Promise<void> {
    const ids = [state.chrome.logoMediaId, state.chrome.logoOnDarkMediaId, state.logoMediaId];
    const rows = await tx.media.findMany({
      where: { id: { in: ids.filter((id): id is string => id !== null) } },
      select: { id: true, originalName: true },
    });
    const full: StoreSnapshot = {
      ...state,
      media: Object.fromEntries(rows.map((row) => [row.id, row.originalName])),
    };
    await addRevision(
      tx,
      { scope: STORE_SCOPE, entityId: ROW },
      full,
      (a, b) => same({ ...a, media: null }, { ...b, media: null }),
      by,
    );
  }

  private async record(
    subject: PermissionSubject,
    action: string,
    entityId: string,
    change: { before?: unknown; after?: unknown },
  ): Promise<void> {
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "store_content",
      entityId,
      ...change,
    });
  }

  private async invalidate(): Promise<void> {
    try {
      await this.deps.invalidate?.([STORE_TEXTS_TAG, CMS_TAG, STOREFRONT_CHROME_TAG]);
    } catch (error) {
      getLogger().warn({ err: error }, "invalidarea cache-ului magazinului a eșuat");
    }
  }
}
