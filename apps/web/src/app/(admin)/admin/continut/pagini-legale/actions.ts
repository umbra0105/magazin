"use server";

import { z } from "zod";
import { sanitizeLegalHtml } from "@ecom/core";
import { getLegalService } from "@/lib/legal-admin";
import { productFailure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile paginilor legale (Faza 16d). Ciornele cer `legal.write`, iar «revizuit juridic» și publicarea `legal.publish`
 * (doar Owner), verificate aici ȘI în serviciu. Validarea, curățarea textului, regulile de publicare, auditul și
 * invalidarea cache-ului sunt în serviciu.
 */

const id = z.string().min(1).max(40);
const withId = z.looseObject({ id });
const ENTITY = { entity: "legal_document_version" } as const;

type Failure = ReturnType<typeof productFailure>;

async function guarded<T extends object>(
  run: () => Promise<T>,
): Promise<(T & { ok: true }) | Failure> {
  try {
    return { ...(await run()), ok: true as const };
  } catch (error) {
    return productFailure(error);
  }
}

export const createLegalDraft = withPermission(
  "legal.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { kind } = z.object({ kind: z.string() }).parse(input);
      return { id: (await getLegalService().createDraft(subject, kind)).id };
    }),
  { action: "legal.draft.create", ...ENTITY },
);

export const generateLegalDraft = withPermission(
  "legal.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { kind, ...options } = z.looseObject({ kind: z.string() }).parse(input);
      const service = getLegalService();
      const made = await service.generate(subject, kind, options);
      const draft = await service.getVersion(subject, made.id);
      return {
        id: made.id,
        revision: made.revision,
        title: draft.title,
        content: sanitizeLegalHtml(draft.contentHtml),
      };
    }),
  { action: "legal.draft.generate", ...ENTITY },
);

export const saveLegalDraft = withPermission(
  "legal.write",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: versionId, ...data } = withId.parse(input);
      const service = getLegalService();
      const result = await service.saveDraft(subject, versionId, data);
      const draft = await service.getVersion(subject, versionId);
      return {
        revision: result.revision,
        changed: result.changed,
        title: draft.title,
        content: draft.contentHtml,
      };
    }),
  { action: "legal.draft.update", ...ENTITY },
);

export const markLegalReviewed = withPermission(
  "legal.publish",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: versionId, ...data } = withId.parse(input);
      await getLegalService().markReviewed(subject, versionId, data);
      return {};
    }),
  { action: "legal.review", ...ENTITY },
);

export const publishLegalVersion = withPermission(
  "legal.publish",
  async (input: unknown, subject) =>
    guarded(async () => {
      const { id: versionId, ...data } = withId.parse(input);
      await getLegalService().publish(subject, versionId, data);
      return {};
    }),
  { action: "legal.publish", ...ENTITY },
);
