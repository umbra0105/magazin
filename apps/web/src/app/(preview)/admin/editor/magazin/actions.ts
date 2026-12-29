"use server";

import type { PermissionSubject, StoreRevision } from "@ecom/core";
import { productFailure as failure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";
import { storeEditorState } from "@/lib/store-editor-state";
import { getStoreContentService } from "@/lib/store-content";

/**
 * Acțiunile editorului magazinului. Permisiunile (inclusiv `settings.write` pentru antet, subsol și logo), validarea,
 * jurnalul și invalidarea cache-ului sunt în serviciu; fiecare întoarce starea proaspătă, și la refuz.
 */
async function attempt<T extends object>(subject: PermissionSubject, run: () => Promise<T>) {
  try {
    const extra = await run();
    return { ok: true as const, ...extra, state: await storeEditorState(subject) };
  } catch (error) {
    const problem = failure(error);
    return { ...problem, state: await storeEditorState(subject) };
  }
}

const META = { entity: "store_content" } as const;
const write = (action: string) => ({ action, ...META });

export const saveStoreText = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    attempt(subject, () => getStoreContentService().saveText(subject, input)),
  write("cms.store.draft.save"),
);

export const saveStoreMenu = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    attempt(subject, () => getStoreContentService().saveMenu(subject, input)),
  write("cms.store.draft.save"),
);

export const saveStoreChrome = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    attempt(subject, () => getStoreContentService().saveChrome(subject, input)),
  write("cms.store.draft.save"),
);

export const revertStorePart = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    attempt(subject, () => getStoreContentService().revert(subject, input)),
  write("cms.store.draft.save"),
);

export const discardStoreDraft = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    attempt(subject, () => getStoreContentService().discard(subject, input)),
  write("cms.store.discard"),
);

export const publishStore = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    attempt(subject, () => getStoreContentService().publish(subject, input)),
  write("cms.store.publish"),
);

export const restoreStore = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    attempt(subject, () => getStoreContentService().restore(subject, input)),
  write("cms.store.restore"),
);

export const readStoreHistory = withPermission(
  "content.read",
  async (_input: unknown, subject) => {
    try {
      const revisions: StoreRevision[] = await getStoreContentService().history(subject);
      return { ok: true as const, revisions };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.store.history", ...META },
);
