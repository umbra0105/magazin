import { DomainError, ForbiddenError, ValidationError } from "@ecom/shared";
import { createWithAudit, type AuditActor, type AuditedActionSpec } from "../audit/with-audit";
import type { AuditService } from "../audit/audit-service";
import type { BrandingService, SaveBrandingResult } from "../branding/branding-service";
import type { FeatureKey } from "../features/registry";
import type { FeatureFlagService } from "../features/feature-flag-service";
import type {
  IntegrationCredentials,
  IntegrationService,
} from "../integrations/integration-service";
import type { DeniedAttempt } from "../rbac/can";
import type { PermissionKey } from "../rbac/catalog";
import {
  SECURITY_WRITE_MAX,
  getSettingSchema,
  isSecuritySettingKey,
  isSystemSettingKey,
  type SettingKey,
} from "../settings/registry";
import type { SettingsService } from "../settings/settings-service";
import { CATALOG_TAG } from "../catalog/catalog-support";
import { STOREFRONT_CHROME_TAG } from "../storefront/revalidation";

export interface AdminWriteDeps {
  audit: AuditService;
  settings: SettingsService;
  flags: FeatureFlagService;
  branding: BrandingService;
  integrations: IntegrationService;
  /**
   * Invalidare de cache (în aplicație: `revalidateTag`). Setările, flag-urile și brandingul se văd în cadrul vitrinei (header,
   * footer, meniu) și în paginile de catalog, deci o scriere reușită invalidează ambele; un eșec al invalidării nu anulează scrierea.
   */
  invalidate?: (tags: readonly string[]) => Promise<void> | void;
  /** Contul are 2FA activă? Cerut la pornirea comutatorului «obligatorie»; fără el, pornirea e refuzată. */
  twoFactorActive?: (userId: string) => Promise<boolean>;
}

/** Cine scrie o setare. Pentru cheile de securitate trebuie să poată dovedi permisiunea (`can`); fără ea, refuz. */
export interface SettingActor extends AuditActor {
  can?: (permission: PermissionKey) => boolean;
}

export interface SaveIntegrationCommand {
  type: string;
  provider: string;
  /** Înlocuiește integral credențialele existente; omis = rămân cele stocate. */
  credentials?: IntegrationCredentials;
  config?: unknown;
  isActive?: boolean;
}

/**
 * Starea unei integrări pentru jurnal: configurația, dacă e activă și DOAR NUMELE credențialelor
 * (`authFields`) și care dintre ele s-au înlocuit acum (`authFieldsChanged`). Numele sunt VALORI
 * într-un array, nu chei de obiect: o credențială numită `password` sau `apiKey` ar fi mascată de
 * regulile de redactare pe nume de câmp și ar pierde informația `modificat`. Valorile credențialelor
 * (nici măcar sufixul mascat `****abcd`) nu apar nicăieri.
 */
interface IntegrationAuditView {
  isActive: boolean;
  config: unknown;
  authFields: string[];
  authFieldsChanged: string[];
}

/**
 * Scrierile din admin, cu jurnal de audit. Fiecare scriere:
 *  - are actorul din sesiune (id + etichetă) și `requestId` din contextul cererii;
 *  - înregistrează doar ce s-a schimbat (diferențe, cu valoarea dinainte și de după); dacă nu s-a
 *    schimbat nimic, nu scrie nimic;
 *  - nu pune niciodată în jurnal valori sensibile: la integrări apar doar NUMELE credențialelor
 *    (`[modificat]` / `[ascuns]`), iar `AuditService` mai maschează orice câmp cu nume sensibil.
 * Permisiunea se verifică ÎNAINTE, în `withPermission` (aici se presupune acordată).
 */
export function createAdminWrites(deps: AdminWriteDeps) {
  const { audit, settings, flags, branding, integrations } = deps;

  const refreshStorefront = async (): Promise<void> => {
    try {
      await deps.invalidate?.([STOREFRONT_CHROME_TAG, CATALOG_TAG]);
    } catch {
      // scrierea e deja făcută; TTL-ul paginilor acoperă o invalidare ratată
    }
  };

  /** Împachetează o scriere cu `withAudit`, pentru actorul dat. */
  const audited =
    <I, O>(spec: AuditedActionSpec<I, O>, handler: (input: I) => Promise<O>) =>
    (input: I, actor: AuditActor): Promise<O> =>
      createWithAudit({ audit, getActor: async () => actor })({ ...spec, diff: true }, async (i) =>
        handler(i),
      )(input);

  const requireSettingKey = (key: string): SettingKey => {
    if (!getSettingSchema(key)) throw new ValidationError(`Setare necunoscută: ${key}`);
    return key as SettingKey;
  };

  /**
   * Forma valorii în jurnal. Jurnalul maschează după NUMELE câmpului («password», «verification»…), deci la cheile de
   * securitate (niciuna secretă) valoarea stă sub `value`, ca să se vadă ce a fost și ce e; cheia e în `entityId`.
   */
  const auditView = (key: string, value: unknown) =>
    isSecuritySettingKey(key) ? { value } : { [key]: value };

  const writeSetting = audited<{ key: string; value: unknown }, unknown>(
    {
      action: "settings.update",
      entity: "setting",
      entityId: (input) => input.key,
      before: async (input) =>
        auditView(input.key, await settings.get(requireSettingKey(input.key))),
      after: (stored, input) => auditView(input.key, stored),
    },
    // `set` validează cu schema din registru și întoarce valoarea stocată (normalizată).
    async (input) => {
      const stored = await settings.set(requireSettingKey(input.key), input.value);
      await refreshStorefront();
      return stored;
    },
  );

  /** Singura cale de scriere din admin: cheile de securitate cer `settings.security.write`, oricine ar apela. */
  const updateSetting = async (
    input: { key: string; value: unknown },
    actor: SettingActor,
  ): Promise<unknown> => {
    // cheile de sistem (instalatorul) nu se scriu din administrare, orice permisiune ar avea apelantul
    if (isSystemSettingKey(input.key)) {
      throw new ValidationError(`Setare de sistem: ${input.key} nu se poate modifica de aici`);
    }
    if (isSecuritySettingKey(input.key) && !actor.can?.("settings.security.write")) {
      throw new ForbiddenError("settings.security.write");
    }
    const max = SECURITY_WRITE_MAX[input.key];
    if (max !== undefined && typeof input.value === "number" && input.value > max) {
      throw new ValidationError(`Valoare invalidă pentru setarea ${input.key}: cel mult ${max}`);
    }
    if (input.key === "auth.requireAdminTwoFactor" && input.value !== false) {
      if (!actor.id || !(await deps.twoFactorActive?.(actor.id))) {
        throw new DomainError(
          "TWO_FACTOR_NEEDED_FIRST",
          "Activează întâi autentificarea în doi pași pentru contul tău",
        );
      }
    }
    return writeSetting(input, { id: actor.id, label: actor.label });
  };

  const setFeatureFlag = audited<{ key: FeatureKey; enabled: boolean }, { enabled: boolean }>(
    {
      action: "feature_flag.update",
      entity: "feature_flag",
      entityId: (input) => input.key,
      before: async (input) => ({ enabled: await flags.isEnabled(input.key) }),
    },
    async (input) => {
      await flags.setEnabled(input.key, input.enabled);
      await refreshStorefront();
      return { enabled: await flags.isEnabled(input.key) };
    },
  );

  const saveBranding = audited<unknown, SaveBrandingResult>(
    {
      action: "branding.update",
      entity: "branding",
      entityId: () => "default",
      before: () => branding.getConfig(),
      after: (result) => result.config,
    },
    // Validare strictă în serviciu; întoarce și avertismentele de contrast pentru apelant.
    async (input) => {
      const result = await branding.save(input);
      await refreshStorefront();
      return result;
    },
  );

  const integrationView = async (
    type: string,
    provider: string,
    changedCredentialKeys: readonly string[],
  ): Promise<IntegrationAuditView | null> => {
    const view = await integrations.getPublicView(type, provider);
    if (!view) return null;
    return {
      isActive: view.isActive,
      config: view.config,
      // Doar numele; valorile (mascate de `getPublicView`) nu se folosesc.
      authFields: Object.keys(view.credentials).sort(),
      authFieldsChanged: [...changedCredentialKeys].sort(),
    };
  };

  const saveIntegration = audited<SaveIntegrationCommand, IntegrationAuditView | null>(
    {
      action: "integration.update",
      entity: "integration",
      entityId: (input) => `${input.type}:${input.provider}`,
      before: async (input) => (await integrationView(input.type, input.provider, [])) ?? {},
    },
    async (input) => {
      await integrations.save(input);
      const changed = input.credentials ? Object.keys(input.credentials) : [];
      // `changed` = cheile primite acum (înlocuiesc integral credențialele): apar ca `[modificat]`.
      return integrationView(input.type, input.provider, changed);
    },
  );

  /**
   * Starea kitului de aspect (`kitState.*`): conține textele paginilor, deci în jurnal intră doar că s-a scris, nu ce.
   * Permisiunile le verifică serviciul kitului.
   */
  const saveKitState = async (
    key: "kitState.before" | "kitState.saved" | "kitState.pages",
    value: unknown,
    actor: AuditActor,
  ): Promise<void> => {
    await settings.set(key, value);
    await audit.record({
      actorId: actor.id,
      actorLabel: actor.label,
      action: "settings.update",
      entity: "setting",
      entityId: key,
      after: { stored: value !== false },
    });
  };

  return { updateSetting, setFeatureFlag, saveBranding, saveIntegration, saveKitState };
}

export type AdminWrites = ReturnType<typeof createAdminWrites>;

/**
 * Înregistrează în jurnal o încercare refuzată (rezultat `denied`): cine, ce acțiune, ce permisiune
 * lipsea și de ce. NU primește și nu înregistrează datele trimise cu încercarea (pot conține secrete).
 */
export async function recordDeniedAttempt(
  audit: AuditService,
  attempt: DeniedAttempt,
): Promise<void> {
  await audit.record({
    actorId: attempt.subject?.userId ?? null,
    actorLabel: attempt.subject?.email ?? null,
    action: attempt.action ?? "permission.check",
    entity: attempt.entity ?? "permission",
    entityId: attempt.permission,
    outcome: "denied",
    after: { permission: attempt.permission, reason: attempt.reason },
  });
}
