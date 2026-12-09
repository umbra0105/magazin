"use server";

import { z } from "zod";
import { ReviewError, getSettingSchema, type SettingKey } from "@ecom/core";
import { getAdminWrites } from "@/lib/admin-writes";
import { productFailure } from "@/lib/product-action-support";
import { getReviewAdmin, reviewsEnabled } from "@/lib/reviews";
import { getSettings } from "@/lib/services";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile moderării recenziilor (Faza 17b). Cer `reviews.moderate` (setările, `settings.write`), verificat aici ȘI în serviciu;
 * cu funcția oprită nu fac nimic. Jurnalul primește doar id-uri, acțiunea și motivul (cod din lista fixă), niciodată textul.
 */
const id = z.string().min(1).max(64);
const META = { entity: "review" } as const;

const failure = (error: unknown) =>
  error instanceof ReviewError ? { ok: false as const, code: error.code } : productFailure(error);

async function run(work: () => Promise<void>) {
  if (!(await reviewsEnabled())) return { ok: false as const, code: "REVIEW_DISABLED" };
  try {
    await work();
    return { ok: true as const };
  } catch (error) {
    return failure(error);
  }
}

export const approveReview = withPermission(
  "reviews.moderate",
  async (input: unknown, subject) =>
    run(() => getReviewAdmin().approve(subject, z.object({ id }).parse(input).id)),
  { action: "review.approve", ...META },
);

export const rejectReview = withPermission(
  "reviews.moderate",
  async (input: unknown, subject) =>
    run(async () => {
      const data = z.object({ id, reason: z.string().max(40) }).parse(input);
      await getReviewAdmin().reject(subject, data.id, data.reason);
    }),
  { action: "review.reject", ...META },
);

export const replyToReview = withPermission(
  "reviews.moderate",
  async (input: unknown, subject) =>
    run(async () => {
      const data = z.object({ id, text: z.string().max(5_000) }).parse(input);
      await getReviewAdmin().reply(subject, data.id, data.text);
    }),
  { action: "review.reply", ...META },
);

export const deleteReviewReply = withPermission(
  "reviews.moderate",
  async (input: unknown, subject) =>
    run(() => getReviewAdmin().deleteReply(subject, z.object({ id }).parse(input).id)),
  { action: "review.reply_delete", ...META },
);

export const deleteReview = withPermission(
  "reviews.moderate",
  async (input: unknown, subject) =>
    run(() => getReviewAdmin().delete(subject, z.object({ id }).parse(input).id)),
  { action: "review.delete", ...META },
);

// ------------------------------------------------------------------------------------------------------------------ setări

const FIELDS = [
  "pageSize",
  "minCountToShow",
  "defaultDisplayName",
  "bodyMinLength",
  "bodyMaxLength",
  "maxPerCustomerPerDay",
  "maxPerIpPerHour",
  "requestsEnabled",
  "requestDelayDays",
  "requestMaxAgeDays",
  "unsubscribeValidDays",
  "infoText",
] as const;

const settingsInput = z.strictObject({
  pageSize: z.number(),
  minCountToShow: z.number(),
  defaultDisplayName: z.string().max(20),
  bodyMinLength: z.number(),
  bodyMaxLength: z.number(),
  maxPerCustomerPerDay: z.number(),
  maxPerIpPerHour: z.number(),
  requestsEnabled: z.boolean(),
  requestDelayDays: z.number(),
  requestMaxAgeDays: z.number(),
  unsubscribeValidDays: z.number(),
  infoText: z.string().max(5_000),
});

export type SaveReviewSettingsResult = { ok: true } | { ok: false; errors: Record<string, string> };

/** Setările recenziilor: fiecare valoare se validează cu schema ei din registru; doar ce s-a schimbat se scrie (cu audit). */
export const saveReviewSettings = withPermission(
  "settings.write",
  async (raw: unknown, subject): Promise<SaveReviewSettingsResult> => {
    const parsed = settingsInput.safeParse(raw);
    if (!parsed.success) return { ok: false, errors: { form: "invalid" } };
    const data = parsed.data;
    const errors: Record<string, string> = {};
    const next: [SettingKey, unknown][] = FIELDS.map((field) => [`reviews.${field}`, data[field]]);
    for (const [key, value] of next) {
      const schema = getSettingSchema(key);
      if (!schema || !schema.safeParse(value).success)
        errors[key.slice("reviews.".length)] = "invalid";
    }
    if (data.bodyMinLength > data.bodyMaxLength) errors["bodyMinLength"] = "cross";
    if (data.requestMaxAgeDays < data.requestDelayDays) errors["requestMaxAgeDays"] = "cross";
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    const settings = getSettings();
    for (const [key, value] of next) {
      const current = await settings.get(key);
      if (JSON.stringify(current) === JSON.stringify(value)) continue;
      await getAdminWrites().updateSetting(
        { key, value },
        { id: subject.userId, label: subject.email },
      );
    }
    return { ok: true };
  },
  { action: "review-settings.update", entity: "setting" },
);
