"use server";

import { z } from "zod";
import type { Block } from "@ecom/core";
import { getPresetService } from "@/lib/cms-admin";
import { blockThumbs } from "@/lib/cms-thumbs";
import { productFailure as failure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile blocurilor salvate (Faza 16b). Toate cer `content.write`, verificat aici ȘI în serviciu; validarea,
 * sanitizarea și auditul sunt în serviciu. Inserarea nu scrie nimic: întoarce o copie, iar pagina se schimbă la salvarea
 * ciornei.
 */

const id = z.string().min(1).max(40);
const withId = z.looseObject({ id });
const META = { entity: "block_preset" } as const;

export const saveBlockPreset = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const created = await getPresetService().create(subject, input);
      return { ok: true as const, id: created.id };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.preset.create", ...META },
);

export const renameBlockPreset = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const { id: presetId, ...change } = withId.parse(input);
      await getPresetService().rename(subject, presetId, change);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.preset.rename", ...META },
);

export const deleteBlockPreset = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      await getPresetService().delete(subject, withId.parse(input).id);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.preset.delete", ...META },
);

/** Lista pentru dialogul «Inserează bloc salvat», cu miniaturile imaginilor. */
export const loadBlockPresets = withPermission(
  "content.write",
  async (_input: unknown, subject) => {
    try {
      const presets = await getPresetService().list(subject);
      const thumbs = await blockThumbs(
        subject,
        presets.map((preset) => preset.block).filter((block): block is Block => block !== null),
      );
      return {
        ok: true as const,
        presets: presets.map(({ id: presetId, name, type, block }) => ({
          id: presetId,
          name,
          type,
          data: block ? (block.data as Record<string, unknown>) : null,
        })),
        thumbs,
      };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.preset.list", ...META },
);

export const insertBlockPreset = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    try {
      const block = await getPresetService().instantiate(subject, withId.parse(input).id);
      return { ok: true as const, block, thumbs: await blockThumbs(subject, [block]) };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.preset.insert", ...META },
);
