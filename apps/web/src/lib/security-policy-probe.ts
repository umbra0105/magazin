/**
 * Configurația politicii de securitate, citită de middleware (Edge: fără baza de date) de la aplicație, ca flagul de
 * mentenanță. Cache scurt în memoria procesului și o singură citire pentru cererile simultane. La eroare rămâne ultima
 * configurație cunoscută, iar fără una, cea mai strânsă (doar originea magazinului).
 */
import { emptyCspSources, type CspSources } from "@ecom/shared/security-headers";

export const SECURITY_POLICY_PATH = "/api/internal/security-policy";
/** Scurt: o setare schimbată (de exemplu ID-ul GA4) intră în politică aproape imediat. */
export const SECURITY_POLICY_CACHE_MS = 1_000;

export interface SecurityPolicyConfig {
  sources: CspSources;
  /** Valoarea antetului `Strict-Transport-Security`, sau `null` (nu se trimite). */
  hsts: string | null;
}

export const fallbackPolicyConfig = (): SecurityPolicyConfig => ({
  sources: emptyCspSources(),
  hsts: null,
});

export interface SecurityPolicyProbeDeps {
  /** Citește configurația de la aplicație. Poate arunca. */
  read: (origin: string) => Promise<SecurityPolicyConfig>;
  now: () => number;
}

export function createSecurityPolicyProbe(
  deps: SecurityPolicyProbeDeps,
): (origin: string) => Promise<SecurityPolicyConfig> {
  let cached: { value: SecurityPolicyConfig; at: number } | null = null;
  let inFlight: Promise<SecurityPolicyConfig> | null = null;
  return async (origin) => {
    if (cached && deps.now() - cached.at < SECURITY_POLICY_CACHE_MS) return cached.value;
    inFlight ??= deps
      .read(origin)
      .then((value) => {
        cached = { value, at: deps.now() };
        return value;
      })
      .catch(() => cached?.value ?? fallbackPolicyConfig())
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}
