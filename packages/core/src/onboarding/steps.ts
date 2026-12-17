import type { FeatureKey } from "../features/registry";
import type { PermissionKey } from "../rbac/catalog";

/**
 * Pașii checklistului «Primii pași» din Panou (Faza 18d), în ordinea afișării. Fiecare pas se DERIVĂ din starea reală
 * (nu se bifează de mână), cu o singură excepție: memento-ul pentru `APP_KEY`, a cărui confirmare e a Owner-ului.
 */
export const ONBOARDING_STEP_IDS = [
  "company",
  "logo",
  "email",
  "legal",
  "products",
  "demo",
  "shipping",
  "payments",
  "invoicing",
  "security",
  "appKey",
  "invite",
] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEP_IDS)[number];

/** Permisiunea ecranului-țintă, sau `owner` (doar rolul Owner: memento-ul `APP_KEY`). */
export type OnboardingAccess = PermissionKey | "owner";

export interface OnboardingStepDefinition {
  id: OnboardingStepId;
  /** Același drept ca elementul din meniu spre care trimite pasul: fără el, pasul nu există pentru utilizator. */
  access: OnboardingAccess;
  /** Dacă pasul aparține unei funcții opționale, apare doar cu ea pornită. */
  feature?: FeatureKey;
  /** Un pas obligatoriu ține cardul pe ecran; unul opțional nu. */
  required: boolean;
}

export const ONBOARDING_STEPS: readonly OnboardingStepDefinition[] = [
  { id: "company", access: "settings.read", required: true },
  { id: "logo", access: "settings.read", required: true },
  { id: "email", access: "email.configure", required: true },
  { id: "legal", access: "legal.read", required: true },
  { id: "products", access: "products.read", required: true },
  { id: "demo", access: "products.write", required: true },
  { id: "shipping", access: "settings.read", required: true },
  // ramburs și transfer bancar nu cer configurare; cardul depinde de felul de a vinde al magazinului
  { id: "payments", access: "payments.configure", required: false },
  { id: "invoicing", access: "invoices.configure", required: true },
  { id: "security", access: "settings.security.write", required: true },
  { id: "appKey", access: "owner", required: true },
  { id: "invite", access: "users.manage", required: false },
];
