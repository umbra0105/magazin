"use server";

import { z } from "zod";
import { FeedAdminError } from "@ecom/core";
import { ValidationError } from "@ecom/shared";
import { getFeedAdmin } from "@/lib/feed-admin";
import { merchantFeedEnabled } from "@/lib/feed";
import { productFailure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile ecranului «Feed Merchant» (Faza 17d). Cer `marketing.manage`, verificat aici ȘI în serviciu; cu funcția oprită nu fac
 * nimic. Jurnalul primește doar identificatorul categoriei și valorile corespondenței, niciodată date despre clienți.
 */
const META = { entity: "feed" } as const;

type Failure = { ok: false; code: string };

const failure = (error: unknown): Failure =>
  error instanceof FeedAdminError
    ? { ok: false, code: error.code }
    : error instanceof ValidationError
      ? { ok: false, code: "invalid" }
      : (productFailure(error) as Failure);

async function run<T extends object>(
  work: () => Promise<T>,
): Promise<({ ok: true } & T) | Failure> {
  if (!(await merchantFeedEnabled())) return { ok: false, code: "FEED_DISABLED" };
  try {
    return { ok: true, ...(await work()) };
  } catch (error) {
    return failure(error);
  }
}

const mappingInput = z.object({
  categoryId: z.string().min(1).max(64),
  googleCategory: z.string().max(1000).nullable(),
});

export const saveFeedMappingAction = withPermission(
  "marketing.manage",
  async (input: unknown, subject) => {
    const parsed = mappingInput.safeParse(input);
    if (!parsed.success) return { ok: false as const, code: "invalid" };
    return run(async () => {
      await getFeedAdmin().saveCategoryMapping(subject, parsed.data);
      return {};
    });
  },
  { action: "feed.mapping.save", entity: "feed_category_mapping" },
);

export const refreshFeedAction = withPermission(
  "marketing.manage",
  async (_input: unknown, subject) =>
    run(async () => {
      await getFeedAdmin().refresh(subject);
      return {};
    }),
  { action: "feed.refresh", ...META },
);

/** Setările feed-ului: fiecare valoare se validează cu schema ei din registru; se scrie doar ce s-a schimbat. */
export const saveFeedSettings = withPermission(
  "marketing.manage",
  async (raw: unknown, subject) => {
    const parsed = z.record(z.string(), z.unknown()).safeParse(raw);
    if (!parsed.success) return { ok: false as const, errors: { form: "invalid" } };
    const result = await getFeedAdmin().saveSettings(subject, parsed.data);
    return result.ok
      ? result
      : {
          ok: false as const,
          errors: Object.fromEntries(
            Object.entries(result.errors).map(([key, code]) => [key.replace(/^feed\./, ""), code]),
          ),
        };
  },
  { action: "feed-settings.update", entity: "setting" },
);
