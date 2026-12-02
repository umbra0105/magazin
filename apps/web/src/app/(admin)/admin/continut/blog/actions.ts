"use server";

import { z } from "zod";
import { getBlogService } from "@/lib/cms-admin";
import { productFailure } from "@/lib/product-action-support";
import { describeEditorImages } from "@/lib/rich-text";
import { getFeatureFlags } from "@/lib/services";
import { withPermission } from "@/lib/session";
import { getMessages } from "@/messages";

/**
 * Acțiunile blogului (Faza 16c). Toate cer `content.write`, verificat aici ȘI în serviciu, și flag-ul `blog`: cu el oprit
 * nu se scrie nimic. Validarea, curățarea textului, auditul și invalidarea cache-ului sunt în serviciu.
 */

const id = z.string().min(1).max(40);
const withId = z.looseObject({ id });
const POST = { entity: "blog_post" } as const;
const CATEGORY = { entity: "blog_category" } as const;

type Failure = ReturnType<typeof productFailure>;

/** Rulează acțiunea doar cu blogul pornit; erorile cunoscute ajung în ecran cu mesajul lor. */
async function guarded<T extends object>(
  run: () => Promise<T>,
): Promise<(T & { ok: true }) | Failure> {
  if (!(await getFeatureFlags().isEnabled("blog"))) {
    return { ok: false, code: "FEATURE_DISABLED", message: getMessages().admin.blog.errors.off };
  }
  try {
    return { ...(await run()), ok: true as const };
  } catch (error) {
    return productFailure(error);
  }
}

export const createBlogPost = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => ({ id: (await getBlogService().create(subject, input)).id })),
  { action: "cms.blog.post.create", ...POST },
);

export const saveBlogPost = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: postId, ...data } = withId.parse(input);
      await getBlogService().save(subject, postId, data);
      return {};
    }),
  { action: "cms.blog.post.update", ...POST },
);

/** «Publică acum» salvează întâi ce e pe ecran: nu se publică un text mai vechi decât vede redactorul. */
export const publishBlogPost = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: postId, ...data } = withId.parse(input);
      const service = getBlogService();
      await service.save(subject, postId, data);
      await service.publishNow(subject, postId);
      return {};
    }),
  { action: "cms.blog.post.publish", ...POST },
);

export const scheduleBlogPost = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const {
        id: postId,
        publishAt,
        draft,
      } = z.object({ id, publishAt: z.string().max(40), draft: z.looseObject({}) }).parse(input);
      const service = getBlogService();
      await service.save(subject, postId, draft);
      await service.schedule(subject, postId, { publishAt });
      return {};
    }),
  { action: "cms.blog.post.schedule", ...POST },
);

export const unpublishBlogPost = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      await getBlogService().unpublish(subject, withId.parse(input).id);
      return {};
    }),
  { action: "cms.blog.post.unpublish", ...POST },
);

export const deleteBlogPost = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      await getBlogService().delete(subject, withId.parse(input).id);
      return {};
    }),
  { action: "cms.blog.post.delete", ...POST },
);

/** Adresele de previzualizare și textele alternative ale imaginilor alese pentru textul unui articol. */
export const describeBlogImages = withPermission(
  "content.write",
  async (input: unknown) =>
    guarded(async () => {
      const { ids } = z.object({ ids: z.array(id).min(1).max(20) }).parse(input);
      return { images: await describeEditorImages(ids) };
    }),
  { action: "cms.blog.images.read", entity: "media" },
);

export const createBlogCategory = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => ({ id: (await getBlogService().createCategory(subject, input)).id })),
  { action: "cms.blog.categories.create", ...CATEGORY },
);

export const saveBlogCategory = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: categoryId, ...data } = withId.parse(input);
      await getBlogService().updateCategory(subject, categoryId, data);
      return {};
    }),
  { action: "cms.blog.categories.update", ...CATEGORY },
);

export const moveBlogCategory = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const data = z.object({ id, direction: z.enum(["up", "down"]) }).parse(input);
      await getBlogService().moveCategory(subject, data.id, data.direction);
      return {};
    }),
  { action: "cms.blog.categories.move", ...CATEGORY },
);

export const deleteBlogCategory = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      await getBlogService().deleteCategory(subject, withId.parse(input).id);
      return {};
    }),
  { action: "cms.blog.categories.delete", ...CATEGORY },
);
