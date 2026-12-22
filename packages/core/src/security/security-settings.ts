import { SECURITY_WRITE_MAX, getSettingSchema, type SettingKey } from "../settings/registry";

/**
 * Ecranul «Securitate» (Faza 18a): câmpurile din grupurile `auth.*` și `import.*`, limitele lor (din schema registrului,
 * cu plafonul de scriere) și salvarea. Logică pură: citirea și scrierea vin din aplicație (scrierea prin `AdminWrites`,
 * care verifică permisiunea și scrie jurnalul).
 */
export const SECURITY_SCREEN_SECTIONS = [
  // prima: e singurul câmp care poate fi refuzat la scriere, deci se scrie înaintea celorlalte
  { id: "twoFactor", keys: ["auth.requireAdminTwoFactor"] },
  { id: "proxy", keys: ["auth.trustedProxyHops"] },
  {
    id: "login",
    keys: [
      "auth.loginMaxAttempts",
      "auth.loginWindowMinutes",
      "auth.loginIpMaxAttempts",
      "auth.loginRatePerMinutePerIp",
      "auth.lockoutMinutes",
      "auth.lockoutThreshold",
    ],
  },
  {
    id: "register",
    keys: ["auth.registerMaxAttempts", "auth.registerMaxPerIp", "auth.registerWindowMinutes"],
  },
  {
    id: "passwordReset",
    keys: [
      "auth.passwordResetMaxAttempts",
      "auth.passwordResetMaxPerIp",
      "auth.passwordResetWindowMinutes",
      "auth.passwordResetMinutes",
    ],
  },
  {
    id: "emailVerification",
    keys: [
      "auth.requireEmailVerification",
      "auth.emailVerificationHours",
      "auth.verificationResendMaxAttempts",
      "auth.verificationResendMaxPerIp",
      "auth.verificationResendWindowMinutes",
      "auth.verifyEmailMaxAttempts",
      "auth.verifyEmailWindowMinutes",
      "auth.unverifiedAccountRetentionDays",
    ],
  },
  {
    id: "sessions",
    keys: ["auth.minPasswordLength", "auth.customerSessionDays", "auth.adminSessionHours"],
  },
  {
    id: "invitations",
    keys: [
      "auth.adminInviteHours",
      "auth.adminInviteRetentionDays",
      "auth.adminInviteMaxPerHour",
      "auth.adminInviteAcceptMaxPerHour",
    ],
  },
  {
    id: "imports",
    keys: [
      "import.maxUploadBytes",
      "import.maxRows",
      "import.maxColumns",
      "import.maxCellLength",
      "import.maxUncompressedBytes",
      "import.maxZipEntries",
      "import.syncMaxRows",
      "import.retentionHours",
      "import.historyRetentionDays",
      "import.interruptedAfterMinutes",
      "import.uploadMaxAttempts",
      "import.uploadWindowMinutes",
      "import.reportDownloadMaxAttempts",
      "import.stepMaxAttempts",
      "import.refusedAuditMaxAttempts",
    ],
  },
] as const satisfies ReadonlyArray<{ id: string; keys: readonly SettingKey[] }>;

export type SecuritySectionId = (typeof SECURITY_SCREEN_SECTIONS)[number]["id"];
export type SecurityScreenKey = (typeof SECURITY_SCREEN_SECTIONS)[number]["keys"][number];

const MB = 1024 * 1024;
/** Mărimile în octeți se arată și se scriu în MB. */
const IN_MEGABYTES: ReadonlySet<SettingKey> = new Set<SettingKey>([
  "import.maxUploadBytes",
  "import.maxUncompressedBytes",
]);

export interface SecurityField {
  key: SettingKey;
  kind: "boolean" | "integer" | "megabytes";
  /** Limitele în unitatea afișată (0 la bife). */
  min: number;
  max: number;
}

interface NumberSchema {
  minValue: number | null;
  maxValue: number | null;
}

export function securityField(key: SettingKey): SecurityField {
  const schema = getSettingSchema(key) as unknown as { unwrap: () => unknown };
  if (typeof getSettingSchema(key)!.parse(undefined) === "boolean") {
    return { key, kind: "boolean", min: 0, max: 0 };
  }
  const number = schema.unwrap() as NumberSchema;
  const min = number.minValue ?? 0;
  const max = Math.min(
    number.maxValue ?? Number.MAX_SAFE_INTEGER,
    SECURITY_WRITE_MAX[key] ?? Infinity,
  );
  return IN_MEGABYTES.has(key)
    ? { key, kind: "megabytes", min: Math.max(1, Math.ceil(min / MB)), max: Math.floor(max / MB) }
    : { key, kind: "integer", min, max };
}

/** Valoarea păstrată, în forma din formular. */
export function formatSecurityValue(field: SecurityField, value: unknown): string | boolean {
  if (field.kind === "boolean") return value === true;
  const number = value as number;
  return String(field.kind === "megabytes" ? Math.round((number / MB) * 100) / 100 : number);
}

function parse(field: SecurityField, raw: unknown): { value: number | boolean } | null {
  if (field.kind === "boolean") return typeof raw === "boolean" ? { value: raw } : null;
  if (typeof raw !== "string" || !/^\s*\d{1,10}\s*$/.test(raw)) return null;
  const number = Number(raw);
  if (number < field.min || number > field.max) return null;
  return { value: field.kind === "megabytes" ? number * MB : number };
}

export interface SecurityScreenDeps {
  read: (key: SettingKey) => Promise<unknown>;
  write: (key: SettingKey, value: unknown) => Promise<void>;
}

export type SaveSecurityResult =
  | { ok: true; changed: number }
  | { ok: false; errors: Partial<Record<SettingKey, { min: number; max: number }>> };

/**
 * Salvează formularul: un câmp neschimbat (aceeași formă ca valoarea păstrată) nu se atinge; dacă un câmp schimbat e
 * greșit, nu se scrie nimic. Cheile din afara ecranului se ignoră.
 */
export async function saveSecuritySettings(
  deps: SecurityScreenDeps,
  values: Readonly<Record<string, unknown>>,
): Promise<SaveSecurityResult> {
  const changes: Array<[SettingKey, unknown]> = [];
  const errors: Partial<Record<SettingKey, { min: number; max: number }>> = {};
  for (const key of SECURITY_SCREEN_SECTIONS.flatMap(
    (section) => section.keys as readonly SettingKey[],
  )) {
    const field = securityField(key);
    const raw = values[key];
    const current = await deps.read(key);
    if (raw === formatSecurityValue(field, current)) continue;
    const parsed = parse(field, raw);
    if (!parsed) errors[key] = { min: field.min, max: field.max };
    else if (parsed.value !== current) changes.push([key, parsed.value]);
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  for (const [key, value] of changes) await deps.write(key, value);
  return { ok: true, changed: changes.length };
}
