import type { PermissionSubject } from "../rbac/can";
import { assertCan } from "../rbac/can";
import { getSettingSchema, type SettingKey } from "../settings/registry";

/**
 * Setarea Google Analytics 4 din administrare (Faza 17d). Citirea cere `marketing.read`, scrierea `marketing.manage`, verificate
 * AICI. ID-ul se validează cu schema din registru (forma `G-XXXXXXXXXX`: intră într-o adresă de script, deci nimic altceva nu
 * trece); scrierea trece prin `updateSetting`, care o înregistrează în jurnalul de audit. ID-ul nu e secret, dar nu e scris în cod.
 */
export interface AnalyticsAdminDeps {
  readMeasurementId: () => Promise<string | null>;
  isEnabled: () => Promise<boolean>;
  updateSetting: (key: SettingKey, value: unknown, subject: PermissionSubject) => Promise<void>;
}

export interface AnalyticsStatus {
  measurementId: string | null;
  /** Flag-ul `analytics`. */
  enabled: boolean;
  /** Se încarcă ceva (după acord): funcția pornită ȘI un ID valid. */
  loads: boolean;
}

export type SaveMeasurementIdResult = { ok: true } | { ok: false; error: "invalid" };

const KEY: SettingKey = "analytics.measurementId";

export class AnalyticsAdminService {
  constructor(private readonly deps: AnalyticsAdminDeps) {}

  async status(subject: PermissionSubject | null): Promise<AnalyticsStatus> {
    assertCan(subject, "marketing.read");
    const [measurementId, enabled] = await Promise.all([
      this.deps.readMeasurementId(),
      this.deps.isEnabled(),
    ]);
    return { measurementId, enabled, loads: enabled && measurementId !== null };
  }

  async saveMeasurementId(
    subject: PermissionSubject | null,
    raw: string,
  ): Promise<SaveMeasurementIdResult> {
    assertCan(subject, "marketing.manage");
    const trimmed = raw.trim();
    const schema = getSettingSchema(KEY);
    const parsed = schema?.safeParse(trimmed === "" ? null : trimmed);
    if (!parsed?.success) return { ok: false, error: "invalid" };
    const next = parsed.data as string | null;
    if ((await this.deps.readMeasurementId()) === next) return { ok: true };
    await this.deps.updateSetting(KEY, next, subject);
    return { ok: true };
  }
}
