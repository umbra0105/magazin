"use server";

import { getOnboardingActions } from "@/lib/onboarding";
import { withPermission } from "@/lib/session";

/**
 * Cele două scrieri ale checklistului «Primii pași» din Panou (Faza 18d). Sunt ale Owner-ului: serviciul verifică rolul și
 * scrie starea și auditul într-o singură tranzacție, iar o a doua apăsare nu scrie nimic. Permisiunea de aici (`settings.write`)
 * doar închide ușa pentru conturile fără drept de scriere în setări, înaintea rolului.
 */
export type OnboardingActionResult = { ok: true; changed: boolean };

export const hideOnboardingAction = withPermission(
  "settings.write",
  async (_raw: unknown, subject): Promise<OnboardingActionResult> => ({
    ok: true,
    ...(await getOnboardingActions().hide(subject)),
  }),
  { action: "onboarding.hide", entity: "setting" },
);

export const confirmAppKeySavedAction = withPermission(
  "settings.write",
  async (_raw: unknown, subject): Promise<OnboardingActionResult> => ({
    ok: true,
    ...(await getOnboardingActions().confirmAppKeySaved(subject)),
  }),
  { action: "onboarding.appkey_saved", entity: "setting" },
);
