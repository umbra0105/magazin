import { SECURITY_WRITE_MAX, getSettingSchema, type SettingKey } from "../settings/registry";

/**
 * Ecranul «Securitate» (Faza 18a): câmpurile din grupurile `auth.*` și `import.*`, plus domeniile permise pentru pozele
 * din linkuri; limitele lor (din schema registrului, cu plafonul de scriere) și salvarea. Logică pură: citirea și scrierea vin din aplicație (scrierea prin `AdminWrites`,
 * care verifică permisiunea și scrie jurnalul).
 */
export const SECURITY_SCREEN_SECTIONS = [
  // prima: e singurul câmp care poate fi refuzat la scriere, deci se scrie înaintea celorlalte
  { id: "twoFactor", keys: ["auth.requireAdminTwoFactor"] },
  { id: "proxy", keys: ["auth.trustedProxyHops", "auth.behindCloudflare"] },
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
  { id: "images", keys: ["imageImport.allowedHosts"] },
] as const satisfies ReadonlyArray<{ id: string; keys: readonly SettingKey[] }>;

export type SecuritySectionId = (typeof SECURITY_SCREEN_SECTIONS)[number]["id"];
export type SecurityScreenKey = (typeof SECURITY_SCREEN_SECTIONS)[number]["keys"][number];

const MB = 1024 * 1024;
/** Mărimile în octeți se arată și se scriu în MB. */
const IN_MEGABYTES: ReadonlySet<SettingKey> = new Set<SettingKey>([
  "import.maxUploadBytes",
  "import.maxUncompressedBytes",
]);

/** Câte domenii acceptă lista (plafonul din schema registrului). */
const MAX_HOSTS = 50;

export interface SecurityField {
  key: SettingKey;
  kind: "boolean" | "integer" | "megabytes" | "hosts";
  /** Limitele în unitatea afișată (0 la bife; la domenii: câte). */
  min: number;
  max: number;
}

interface NumberSchema {
  minValue: number | null;
  maxValue: number | null;
}

export function securityField(key: SettingKey): SecurityField {
  const schema = getSettingSchema(key) as unknown as { unwrap: () => unknown };
  const initial = getSettingSchema(key)!.parse(undefined) as unknown;
  if (typeof initial === "boolean") return { key, kind: "boolean", min: 0, max: 0 };
  if (Array.isArray(initial)) return { key, kind: "hosts", min: 0, max: MAX_HOSTS };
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
  if (field.kind === "hosts") return (value as string[]).join("\n");
  const number = value as number;
  return String(field.kind === "megabytes" ? Math.round((number / MB) * 100) / 100 : number);
}

/** Un domeniu pe linie (sau separate prin virgulă); cele nevalide se întorc cu numele, ca să fie arătate. */
function parseHosts(
  field: SecurityField,
  raw: unknown,
): { value: string[] } | { invalid: string[] } | null {
  if (typeof raw !== "string") return null;
  const entries = raw
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  const schema = getSettingSchema(field.key)!;
  const invalid = entries.filter((entry) => !schema.safeParse([entry]).success);
  if (invalid.length > 0) return { invalid };
  const list = schema.safeParse([
    ...new Set(entries.map((e) => (schema.parse([e]) as string[])[0])),
  ]);
  return list.success ? { value: list.data as string[] } : null;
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

export interface SecurityFieldError {
  min: number;
  max: number;
  /** Doar la domenii: intrările care nu sunt nume de domeniu. */
  invalid?: string[];
}

export type SaveSecurityResult =
  | { ok: true; changed: number }
  | { ok: false; errors: Partial<Record<SettingKey, SecurityFieldError>> };

/**
 * Salvează formularul: un câmp neschimbat (aceeași formă ca valoarea păstrată) nu se atinge; dacă un câmp schimbat e
 * greșit, nu se scrie nimic. Cheile din afara ecranului se ignoră.
 */
export async function saveSecuritySettings(
  deps: SecurityScreenDeps,
  values: Readonly<Record<string, unknown>>,
): Promise<SaveSecurityResult> {
  const changes: Array<[SettingKey, unknown]> = [];
  const errors: Partial<Record<SettingKey, SecurityFieldError>> = {};
  for (const key of SECURITY_SCREEN_SECTIONS.flatMap(
    (section) => section.keys as readonly SettingKey[],
  )) {
    const field = securityField(key);
    const raw = values[key];
    const current = await deps.read(key);
    if (raw === formatSecurityValue(field, current)) continue;
    if (field.kind === "hosts") {
      const hosts = parseHosts(field, raw);
      const limits = { min: field.min, max: field.max };
      if (!hosts) errors[key] = limits;
      else if ("invalid" in hosts) errors[key] = { ...limits, invalid: hosts.invalid };
      else if (hosts.value.join("\n") !== formatSecurityValue(field, current)) {
        changes.push([key, hosts.value]);
      }
      continue;
    }
    const parsed = parse(field, raw);
    if (!parsed) errors[key] = { min: field.min, max: field.max };
    else if (parsed.value !== current) changes.push([key, parsed.value]);
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  for (const [key, value] of changes) await deps.write(key, value);
  return { ok: true, changed: changes.length };
}
