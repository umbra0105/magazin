"use server";

import { z } from "zod";
import { getPortfolioService } from "@/lib/cms-admin";
import { productFailure } from "@/lib/product-action-support";
import { getFeatureFlags } from "@/lib/services";
import { withPermission } from "@/lib/session";
import { getMessages } from "@/messages";

/**
 * Acțiunile portofoliului (mini-faza `lucrari`). Toate cer `content.write`, verificat aici ȘI în serviciu, și funcția
 * `portfolio`: cu ea oprită nu se scrie nimic. Validarea, curățarea textului, auditul și cache-ul sunt în serviciu.
 */

const id = z.string().min(1).max(40);
const withId = z.looseObject({ id });
const move = z.object({ id, direction: z.enum(["up", "down"]) });
const WORK = { entity: "portfolio_work" } as const;
const TYPE = { entity: "portfolio_type" } as const;

type Failure = ReturnType<typeof productFailure>;

/** Rulează acțiunea doar cu funcția pornită; erorile cunoscute ajung în ecran cu mesajul lor. */
async function guarded<T extends object>(
  run: () => Promise<T>,
): Promise<(T & { ok: true }) | Failure> {
  if (!(await getFeatureFlags().isEnabled("portfolio"))) {
    return {
      ok: false,
      code: "FEATURE_DISABLED",
      message: getMessages().admin.portfolio.errors.off,
    };
  }
  try {
    return { ...(await run()), ok: true as const };
  } catch (error) {
    return productFailure(error);
  }
}

export const createPortfolioWork = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => ({ id: (await getPortfolioService().create(subject, input)).id })),
  { action: "cms.portfolio.work.create", ...WORK },
);

export const savePortfolioWork = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: workId, ...data } = withId.parse(input);
      await getPortfolioService().save(subject, workId, data);
      return {};
    }),
  { action: "cms.portfolio.work.update", ...WORK },
);

/** «Publică» salvează întâi ce e pe ecran: nu se publică o variantă mai veche decât vede administratorul. */
export const publishPortfolioWork = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: workId, ...data } = withId.parse(input);
      const service = getPortfolioService();
      await service.save(subject, workId, data);
      await service.publish(subject, workId);
      return {};
    }),
  { action: "cms.portfolio.work.publish", ...WORK },
);

export const unpublishPortfolioWork = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      await getPortfolioService().unpublish(subject, z.object({ id }).parse(input).id);
      return {};
    }),
  { action: "cms.portfolio.work.unpublish", ...WORK },
);

export const deletePortfolioWork = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      await getPortfolioService().delete(subject, z.object({ id }).parse(input).id);
      return {};
    }),
  { action: "cms.portfolio.work.delete", ...WORK },
);

export const movePortfolioWork = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const data = move.parse(input);
      await getPortfolioService().move(subject, data.id, data.direction);
      return {};
    }),
  { action: "cms.portfolio.work.move", ...WORK },
);

export const createPortfolioType = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => ({ id: (await getPortfolioService().createType(subject, input)).id })),
  { action: "cms.portfolio.type.create", ...TYPE },
);

export const renamePortfolioType = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: typeId, ...data } = withId.parse(input);
      await getPortfolioService().renameType(subject, typeId, data);
      return {};
    }),
  { action: "cms.portfolio.type.update", ...TYPE },
);

export const movePortfolioType = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const data = move.parse(input);
      await getPortfolioService().moveType(subject, data.id, data.direction);
      return {};
    }),
  { action: "cms.portfolio.type.move", ...TYPE },
);

export const deletePortfolioType = withPermission(
  "content.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      await getPortfolioService().deleteType(subject, z.object({ id }).parse(input).id);
      return {};
    }),
  { action: "cms.portfolio.type.delete", ...TYPE },
);
