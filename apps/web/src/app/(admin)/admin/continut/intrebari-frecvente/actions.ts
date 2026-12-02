"use server";

import { z } from "zod";
import { getFaqService } from "@/lib/cms-admin";
import { productFailure } from "@/lib/product-action-support";
import { getFeatureFlags } from "@/lib/services";
import { withPermission } from "@/lib/session";
import { getMessages } from "@/messages";

/**
 * Acțiunile întrebărilor frecvente (Faza 16c). Toate cer `content.write`, verificat aici ȘI în serviciu, și flag-ul `faq`:
 * cu el oprit nu se scrie nimic. Validarea, curățarea răspunsului, auditul și invalidarea cache-ului sunt în serviciu.
 */

const id = z.string().min(1).max(40);
const withId = z.looseObject({ id });
const moveInput = z.object({ id, direction: z.enum(["up", "down"]) });
const QUESTION = { entity: "faq" } as const;
const CATEGORY = { entity: "faq_category" } as const;

type Failure = ReturnType<typeof productFailure>;

/** Rulează acțiunea doar cu funcția pornită; erorile cunoscute ajung în ecran cu mesajul lor. */
async function guarded<T extends object>(
  run: () => Promise<T>,
): Promise<(T & { ok: true }) | Failure> {
  if (!(await getFeatureFlags().isEnabled("faq"))) {
    return { ok: false, code: "FEATURE_DISABLED", message: getMessages().admin.faq.errors.off };
  }
  try {
    return { ...(await run()), ok: true as const };
  } catch (error) {
    return productFailure(error);
  }
}

export const createFaq = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => ({ id: (await getFaqService().create(subject, input)).id })),
  { action: "cms.faq.create", ...QUESTION },
);

export const saveFaq = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: faqId, ...data } = withId.parse(input);
      await getFaqService().update(subject, faqId, data);
      return {};
    }),
  { action: "cms.faq.update", ...QUESTION },
);

export const moveFaq = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const data = moveInput.parse(input);
      await getFaqService().move(subject, data.id, data.direction);
      return {};
    }),
  { action: "cms.faq.move", ...QUESTION },
);

export const deleteFaq = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      await getFaqService().delete(subject, withId.parse(input).id);
      return {};
    }),
  { action: "cms.faq.delete", ...QUESTION },
);

export const createFaqCategory = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => ({ id: (await getFaqService().createCategory(subject, input)).id })),
  { action: "cms.faq.categories.create", ...CATEGORY },
);

export const renameFaqCategory = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: categoryId, ...data } = withId.parse(input);
      await getFaqService().renameCategory(subject, categoryId, data);
      return {};
    }),
  { action: "cms.faq.categories.update", ...CATEGORY },
);

export const moveFaqCategory = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const data = moveInput.parse(input);
      await getFaqService().moveCategory(subject, data.id, data.direction);
      return {};
    }),
  { action: "cms.faq.categories.move", ...CATEGORY },
);

export const deleteFaqCategory = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      await getFaqService().deleteCategory(subject, withId.parse(input).id);
      return {};
    }),
  { action: "cms.faq.categories.delete", ...CATEGORY },
);
