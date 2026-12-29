"use server";

import { z } from "zod";
import { getPageService } from "@/lib/cms-admin";
import { editorState } from "@/lib/cms-editor-state";
import { productFailure as failure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile editorului de pe pagină. Scrierile cer `content.write` (aici și în serviciu) și spun de la ce variantă a
 * ciornei au plecat; validarea, curățarea textului, auditul și invalidarea cache-ului sunt în serviciul paginilor.
 * Fiecare întoarce ciorna proaspătă, ca ecranul să arate exact ce e salvat.
 */

const id = z.string().min(1).max(40);
const write = z.looseObject({ id, baseStamp: z.string().min(1).max(80) });
const META = { entity: "page" } as const;

export const saveEditedBlocks = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: pageId, ...change } = write.parse(input);
      await getPageService().saveBlocks(subject, pageId, change);
      return { ok: true as const, state: await editorState(subject, pageId) };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.update", ...META },
);

export const publishEditedPage = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: pageId, baseStamp } = write.parse(input);
      await getPageService().publish(subject, pageId, { baseStamp });
      return { ok: true as const, state: await editorState(subject, pageId) };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.publish", ...META },
);

export const discardEditedDraft = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: pageId, baseStamp } = write.parse(input);
      await getPageService().discardDraft(subject, pageId, { baseStamp });
      return { ok: true as const, state: await editorState(subject, pageId) };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.discard", ...META },
);

export const restoreEditedRevision = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: pageId, ...choice } = write.parse(input);
      const restored = await getPageService().restoreRevision(subject, pageId, choice);
      return {
        ok: true as const,
        state: await editorState(subject, pageId),
        missing: restored.missing,
      };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.restore", ...META },
);

export const readPageHistory = withPermission(
  "content.read",
  async (input: unknown, subject) => {
    try {
      const { id: pageId } = z.object({ id }).parse(input);
      return { ok: true as const, revisions: await getPageService().history(subject, pageId) };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.history", ...META },
);
