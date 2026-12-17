/**
 * Checklistul «Primii pași» (Faza 18d): ce a rămas de configurat după asistentul `/install`. Logică pură, fără React și
 * fără HTTP; citirile vin prin cititoare (porturi), ca să se poată proba cu valori și cu erori.
 *
 * Reguli:
 *  - doar CITEȘTE starea: nu configurează nimic și nu atinge TVA, plăți, stoc, prețuri, facturare, comenzi, vouchere sau
 *    livrare (acolo doar un adevărat/fals);
 *  - un pas există doar dacă utilizatorul are permisiunea ecranului-țintă (și funcția e pornită): altfel cititorul lui nici
 *    nu se cheamă, deci nu scurge nimic;
 *  - rezultatul conține doar stări (id, stare, obligatoriu), niciodată valori: nicio cheie, parolă sau dată a firmei;
 *  - un pas care nu se poate verifica (eroare la citire) devine «unknown», fără să strice Panoul.
 */
import { getLogger } from "@ecom/shared";
import { proxyHopsWarning } from "../auth/deployment-warnings";
import type { FeatureKey } from "../features/registry";
import { OWNER_ROLE_KEY, can, type PermissionSubject } from "../rbac/can";
import { planCompanySettings } from "../settings/company-input";
import {
  ONBOARDING_STEPS,
  type OnboardingAccess,
  type OnboardingStepDefinition,
  type OnboardingStepId,
} from "./steps";

export type OnboardingStatus = "done" | "todo" | "unknown";

export interface OnboardingStep {
  id: OnboardingStepId;
  status: OnboardingStatus;
  required: boolean;
}

export interface OnboardingView {
  /** Cardul se arată: cel puțin un pas obligatoriu vizibil nu e făcut și lista nu e ascunsă. */
  show: boolean;
  /** Doar pașii pe care utilizatorul are voie să îi vadă. */
  steps: OnboardingStep[];
  /** Owner-ul poate ascunde lista și confirma memento-ul `APP_KEY`. */
  isOwner: boolean;
}

/** Datele firmei, așa cum sunt păstrate (citite din setări). */
export interface CompanyFacts {
  legalName: string;
  vatId: string;
  tradeRegisterNo: string;
  isVatPayer: boolean;
  phone: string;
  email: string;
  address: { street: string; city: string; county: string; postalCode: string; country: string };
  iban: string;
  bankName: string;
  pickupHours: string;
  contactHours: string;
  contactRetentionDays: number;
  anpcUrl: string;
  salUrl: string;
  odrUrl: string;
}

/** Ce citește checklistul. Fiecare metodă e o interogare mică; niciuna nu întoarce un secret. */
export interface OnboardingReaders {
  company(): Promise<CompanyFacts>;
  /** Există un logo încărcat în «Aspect». */
  logo(): Promise<boolean>;
  /** SMTP configurat (activ, complet) și un email de test trimis cu succes (după jurnal). */
  smtp(): Promise<{ configured: boolean; testSent: boolean }>;
  /** Tipurile de pagini legale care au o versiune PUBLICATĂ. */
  legalPublished(): Promise<readonly string[]>;
  /** Produse active ale magazinului (fără cele demo și fără produsul de sistem «Voucher cadou»). */
  activeProducts(): Promise<number>;
  /** Există date demo create de asistent. */
  demoData(): Promise<boolean>;
  /** Cel puțin o metodă de livrare activă (într-o zonă activă sau fără zonă). */
  activeShipping(): Promise<boolean>;
  /** Un furnizor de card activ și complet configurat (doar da/nu). */
  cardProvider(): Promise<boolean>;
  /** Integrarea de facturare activă și conectată (doar da/nu). */
  invoicing(): Promise<boolean>;
  proxyHops(): Promise<number>;
  /** Conturi cu acces în administrare. */
  adminCount(): Promise<number>;
  /** Starea păstrată în `Setting`: lista ascunsă, momentul confirmării memento-ului `APP_KEY` (gol = neconfirmat). */
  state(): Promise<{ hidden: boolean; appKeySavedAt: string }>;
}

export interface OnboardingDeps {
  readers: OnboardingReaders;
  isEnabled: (feature: FeatureKey) => Promise<boolean>;
  production: boolean;
  /** Doar pentru teste: alt set de pași. */
  definitions?: readonly OnboardingStepDefinition[];
}

/** În jurnal intră doar codul erorii, niciodată textul ei (poate cuprinde adrese sau valori de conectare). */
const errorCode = (error: unknown): string | null => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
};

const isOwner = (subject: PermissionSubject): boolean => subject.roles.includes(OWNER_ROLE_KEY);

function allowed(subject: PermissionSubject, access: OnboardingAccess): boolean {
  return access === "owner" ? isOwner(subject) : can(subject, access);
}

/** Câmpurile fără de care firma nu poate emite o factură: aceleași pe care le arată ecranul «Datele firmei» ca principale. */
function companyDone(facts: CompanyFacts): boolean {
  const filled = [
    facts.legalName,
    facts.vatId,
    facts.address.street,
    facts.address.city,
    facts.address.county,
    facts.email,
    facts.phone,
  ].every((value) => value.trim() !== "");
  if (!filled) return false;
  // aceeași validare ca ecranul «Datele firmei» și asistentul: funcția `planCompanySettings`
  return planCompanySettings({
    legalName: facts.legalName,
    vatId: facts.vatId,
    tradeRegisterNo: facts.tradeRegisterNo,
    isVatPayer: facts.isVatPayer,
    phone: facts.phone,
    email: facts.email,
    street: facts.address.street,
    city: facts.address.city,
    county: facts.address.county,
    postalCode: facts.address.postalCode,
    country: facts.address.country,
    iban: facts.iban,
    bankName: facts.bankName,
    pickupHours: facts.pickupHours,
    contactHours: facts.contactHours,
    contactRetentionDays: String(facts.contactRetentionDays),
    anpcUrl: facts.anpcUrl,
    salUrl: facts.salUrl,
    odrUrl: facts.odrUrl,
  }).ok;
}

/** Paginile legale fără de care magazinul nu se poate lansa. */
const REQUIRED_LEGAL = ["terms", "privacy"] as const;

interface Context {
  readers: OnboardingReaders;
  production: boolean;
  /** Starea păstrată, citită o dată (dacă nu s-a putut citi: `null`). */
  state: { hidden: boolean; appKeySavedAt: string } | null;
}

const flag = (value: boolean): OnboardingStatus => (value ? "done" : "todo");

const CHECKS: Record<OnboardingStepId, (ctx: Context) => Promise<OnboardingStatus>> = {
  company: async ({ readers }) => flag(companyDone(await readers.company())),
  logo: async ({ readers }) => flag(await readers.logo()),
  email: async ({ readers }) => {
    const smtp = await readers.smtp();
    return flag(smtp.configured && smtp.testSent);
  },
  legal: async ({ readers }) => {
    const published = new Set(await readers.legalPublished());
    return flag(REQUIRED_LEGAL.every((kind) => published.has(kind)));
  },
  products: async ({ readers }) => flag((await readers.activeProducts()) > 0),
  // pasul există doar cât există datele demo: aici «de făcut» e singura stare posibilă
  demo: async ({ readers }) => ((await readers.demoData()) ? "todo" : "done"),
  shipping: async ({ readers }) => flag(await readers.activeShipping()),
  payments: async ({ readers }) => flag(await readers.cardProvider()),
  invoicing: async ({ readers }) => flag(await readers.invoicing()),
  security: async ({ readers, production }) =>
    flag(
      proxyHopsWarning({
        isProduction: production,
        trustedProxyHops: await readers.proxyHops(),
      }) === null,
    ),
  appKey: async ({ state }) => {
    if (!state) throw new Error("starea nu se poate citi");
    return flag(state.appKeySavedAt !== "");
  },
  invite: async ({ readers }) => flag((await readers.adminCount()) > 1),
};

export async function evaluateOnboarding(
  subject: PermissionSubject,
  deps: OnboardingDeps,
): Promise<OnboardingView> {
  const owner = isOwner(subject);
  const definitions = deps.definitions ?? ONBOARDING_STEPS;

  // 1. doar pașii permiși și cu funcția pornită; ce nu se vede nu se citește
  const permitted = definitions.filter((step) => allowed(subject, step.access));
  const visible: OnboardingStepDefinition[] = [];
  for (const step of permitted) {
    if (!step.feature || (await deps.isEnabled(step.feature).catch(() => false))) {
      visible.push(step);
    }
  }
  if (visible.length === 0) return { show: false, steps: [], isOwner: owner };

  // 2. lista ascunsă de Owner: nu se mai citește nimic altceva
  const state = await deps.readers.state().catch((error: unknown) => {
    getLogger().warn(
      { code: errorCode(error) },
      "starea checklistului «Primii pași» nu s-a putut citi",
    );
    return null;
  });
  if (state?.hidden) return { show: false, steps: [], isOwner: owner };

  // 3. o interogare mică per pas, în paralel
  const context: Context = { readers: deps.readers, production: deps.production, state };
  const steps = await Promise.all(
    visible.map(async (step): Promise<OnboardingStep> => {
      try {
        return { id: step.id, status: await CHECKS[step.id](context), required: step.required };
      } catch (error) {
        getLogger().warn(
          { code: errorCode(error), step: step.id },
          "pasul checklistului nu s-a putut verifica",
        );
        return { id: step.id, status: "unknown", required: step.required };
      }
    }),
  );

  // «demo» fără date demo nu e un pas: dispare (nu se arată ca făcut)
  const shown = steps.filter((step) => !(step.id === "demo" && step.status === "done"));
  const show = shown.some((step) => step.required && step.status !== "done");
  return { show, steps: shown, isOwner: owner };
}
