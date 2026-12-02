"use server";

import { z } from "zod";
import { getBannerService } from "@/lib/cms-admin";
import { productFailure as failure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile bannerelor (Faza 16c). Toate cer `content.write`, verificat aici ȘI în serviciu; validarea, auditul și
 * invalidarea cache-ului sunt în serviciu.
 */

const id = z.string().min(1).max(40);
const META = { entity: "banner" } as const;

export const createBanner = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const created = await getBannerService().create(subject, input);
      return { ok: true as const, id: created.id };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.banner.create", ...META },
);

export const saveBanner = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: bannerId, ...data } = z.looseObject({ id }).parse(input);
      await getBannerService().update(subject, bannerId, data);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.banner.update", ...META },
);

export const setBannerActive = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const data = z.object({ id, isActive: z.boolean() }).parse(input);
      await getBannerService().setActive(subject, data.id, data.isActive);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.banner.activate", ...META },
);

export const deleteBanner = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      await getBannerService().delete(subject, z.object({ id }).parse(input).id);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.banner.delete", ...META },
);
