import { revalidateTag } from "next/cache";
import { LegalService, readLegalFacts } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAudit } from "./admin-writes";
import { getPaymentConfig } from "./payments";
import { getFeatureFlags, getSettings } from "./services";

/**
 * Serviciul paginilor legale în administrare (Faza 16d): audit, invalidarea cache-ului vitrinei și datele din care se
 * compun ciornele. Permisiunile se verifică în serviciu (și, la acțiuni, în `withPermission`).
 */
export const getLegalService = (): LegalService =>
  new LegalService({
    db: getDb(),
    audit: getAudit(),
    invalidate: (tags) => {
      for (const tag of tags) revalidateTag(tag);
    },
    facts: () =>
      readLegalFacts({
        settings: getSettings(),
        flags: getFeatureFlags(),
        cardProvider: async () => (await getPaymentConfig().activeCardProvider())?.code ?? null,
      }),
  });
