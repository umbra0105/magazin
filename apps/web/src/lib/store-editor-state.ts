import "server-only";
import {
  MENU_KEYS,
  viewDraftItems,
  type ChromeValues,
  type MenuKey,
  type MenuItemView,
  type PermissionSubject,
  type StoreState,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { mediaThumbs } from "./banner-admin";
import { getMenuService } from "./cms-admin";
import { getStoreContentService } from "./store-content";

/** Ce arată editorul magazinului: valorile de acum (publicate, cu ciorna peste) și ce e nepublicat. */
export interface StoreEditorState {
  version: number;
  /** Textele care diferă de cele din cod, așa cum vor fi după publicare. */
  texts: Record<string, string>;
  chrome: ChromeValues;
  menus: { key: MenuKey; maxDepth: number; items: MenuItemView[] }[];
  thumbs: Record<string, string>;
  changes: string[];
  conflicts: string[];
}

export async function storeEditorState(subject: PermissionSubject): Promise<StoreEditorState> {
  const state: StoreState = await getStoreContentService().read(subject);
  const { draft, published } = state;

  const texts = { ...published.texts };
  for (const [key, value] of Object.entries(draft.texts)) {
    if (value === null) delete texts[key];
    else texts[key] = value;
  }
  const chrome = { ...published.chrome };
  for (const [field, change] of Object.entries(draft.chrome)) {
    chrome[field as keyof ChromeValues] = change.value;
  }
  const saved = await getMenuService().list(subject);
  const menus = await Promise.all(
    MENU_KEYS.map(async (key) => {
      const menu = saved.find((one) => one.key === key);
      const changed = draft.menus[key];
      return {
        key,
        maxDepth: menu?.maxDepth ?? 1,
        items: changed ? await viewDraftItems(getDb(), changed.items) : (menu?.items ?? []),
      };
    }),
  );
  return {
    version: state.version,
    texts,
    chrome,
    menus,
    thumbs: await mediaThumbs(subject, [chrome.logoMediaId, chrome.logoOnDarkMediaId]),
    changes: state.changes,
    conflicts: state.conflicts,
  };
}
