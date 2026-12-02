"use server";

import { z } from "zod";
import { getPageService } from "@/lib/cms-admin";
import { withVisibility } from "@/lib/cms-products";
import { productFailure as failure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile paginilor de conținut (Faza 16a). Toate cer `content.write`, verificat aici ȘI în serviciu; validarea,
 * sanitizarea, auditul și invalidarea cache-ului sunt în serviciu.
 */

const id = z.string().min(1).max(40);
const withId = z.looseObject({ id });
const META = { entity: "page" } as const;

export const createContentPage = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const created = await getPageService().create(subject, input);
      return { ok: true as const, id: created.id };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.create", ...META },
);

export const createHomePage = withPermission(
  "content.write",
  async (_input: unknown, subject) => {
    try {
      const created = await getPageService().createHome(subject);
      return { ok: true as const, id: created.id };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.create", ...META },
);

export const saveContentDraft = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: pageId, ...draft } = withId.parse(input);
      await getPageService().saveDraft(subject, pageId, draft);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.update", ...META },
);

/** «Publică» salvează întâi ce e pe ecran, apoi publică: nu se publică o ciornă mai veche decât ce vede administratorul. */
export const publishContentPage = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: pageId, ...draft } = withId.parse(input);
      const service = getPageService();
      await service.saveDraft(subject, pageId, draft);
      await service.publish(subject, pageId);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.publish", ...META },
);

/** Înlocuiește blocurile ciornei cu o copie a unui șablon; varianta publicată nu se atinge. */
export const applyContentTemplate = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: pageId, ...choice } = withId.parse(input);
      const { blocks } = await getPageService().applyTemplate(subject, pageId, choice);
      return { ok: true as const, blocks };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.apply_template", ...META },
);

export const unpublishContentPage = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      await getPageService().unpublish(subject, withId.parse(input).id);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.unpublish", ...META },
);

export const deleteContentPage = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      await getPageService().delete(subject, withId.parse(input).id);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.page.delete", ...META },
);

/** Căutarea produselor de pus într-un bloc «Produse»: doar titlu, SKU și dacă se văd azi în magazin. */
export const searchChosenProducts = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { q } = z.object({ q: z.string().max(80) }).parse(input);
      const found = await getPageService().searchProducts(subject, q);
      return { ok: true as const, products: await withVisibility(found) };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.products.search", entity: "product" },
);

export const describeChosenProducts = withPermission(
  "content.read",
  async (input: unknown, subject) => {
    try {
      const { ids } = z.object({ ids: z.array(id).max(12) }).parse(input);
      const found = await getPageService().chosenProducts(subject, ids);
      return { ok: true as const, products: await withVisibility(found) };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.products.read", entity: "product" },
);
