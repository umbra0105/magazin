/**
 * Checklistul «Primii pași» legat de serviciile aplicației (Faza 18d). Toată logica e în `@ecom/core` (`onboarding/`); aici doar
 * dependențele și adresele ecranelor spre care trimite fiecare pas. Nimic din ce ajunge la pagină nu e o valoare: doar pași și stări.
 */
import {
  createOnboardingActions,
  createOnboardingReaders,
  evaluateOnboarding,
  type OnboardingActions,
  type OnboardingStepId,
  type OnboardingView,
  type PermissionSubject,
} from "@ecom/core";
import { getDb, type PrismaClient } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { getInvoicingConfig } from "./invoicing";
import { getPaymentConfig } from "./payments";
import { getBranding, getFeatureFlags, getSettings } from "./services";

/** Ecranul existent spre care trimite fiecare pas (aceleași adrese ca în meniu: un test le verifică). `null` = pasul nu are ecran. */
export const ONBOARDING_HREFS: Record<OnboardingStepId, string | null> = {
  company: "/admin/setari/firma",
  logo: "/admin/setari/aspect",
  email: "/admin/setari/email",
  legal: "/admin/continut/pagini-legale",
  products: "/admin/produse",
  demo: "/admin/setari/date-demo",
  shipping: "/admin/setari/livrare",
  payments: "/admin/setari/plati",
  invoicing: "/admin/setari/facturare",
  security: "/admin/setari/securitate",
  appKey: null,
  invite: "/admin/setari/utilizatori",
};

export function getOnboardingActions(): OnboardingActions {
  const db = getDb();
  return createOnboardingActions({
    transaction: (fn) => db.$transaction((tx) => fn(tx as unknown as PrismaClient)),
  });
}

/**
 * Starea pentru Panou. Nu strică niciodată Panoul: dacă tot calculul pică, cardul pur și simplu nu se arată (și se scrie
 * doar codul erorii în jurnal).
 */
export async function loadOnboarding(subject: PermissionSubject): Promise<OnboardingView | null> {
  try {
    const readers = createOnboardingReaders({
      db: getDb(),
      settings: getSettings(),
      branding: getBranding(),
      cardProvider: async () => (await getPaymentConfig().activeCardProvider()) !== null,
      invoicing: async () => (await getInvoicingConfig().activeProvider()) !== null,
    });
    return await evaluateOnboarding(subject, {
      readers,
      isEnabled: (feature) => getFeatureFlags().isEnabled(feature),
      production: process.env.NODE_ENV === "production",
    });
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    getLogger().warn(
      { code: typeof code === "string" ? code : null },
      "checklistul «Primii pași» nu s-a putut calcula",
    );
    return null;
  }
}
