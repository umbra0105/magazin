/**
 * Asistentul de instalare `/install` (Faza 18c): logica, fără React și fără HTTP. Fiecare acțiune trece ÎNTÂI prin poartă
 * (instalat → nu există) și prin sesiunea codului de instalare, apoi prin ordinea pașilor. Scrierile folosesc serviciile
 * din administrare (`AdminWrites`, branding), cu actorul «installer» până există Owner-ul.
 */
import { z } from "zod";
import type { PrismaClient } from "@ecom/db";
import { DomainError } from "@ecom/shared";
import type { AdminWrites } from "../admin/admin-writes";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import type { CounterStore } from "../auth/counter-store";
import { createOwnerAccount, createOwnerSchema, loadMinPasswordLength } from "../auth/create-admin";
import type { BrandingService } from "../branding/branding-service";
import { checkContrast, type ContrastWarning } from "../branding/contrast";
import { renderScopedThemeCss } from "../branding/css";
import { configFromPreset } from "../branding/presets";
import { PRESET_KEYS, type BrandingConfig } from "../branding/tokens";
import { KIT_IDS, KIT_TEXT_IDS } from "../kits/ids";
import { findKit } from "../kits/registry";
import { sanitizeFileName } from "../media/file-name";
import type { MediaService } from "../media/media-service";
import { planCompanySettings } from "../settings/company-input";
import { settingGroups, type SettingKey } from "../settings/registry";
import type { SettingsService } from "../settings/settings-service";
import {
  checkInstallCode,
  isCodeRequired,
  sessionIssuedAt,
  signInstallSession,
  type InstallCodeConfig,
} from "./code";
import { isInstalled, readInstallState, type InstallDb, type InstallState } from "./gate";
import { INSTALLER_ACTOR } from "./installer";
import type { Requirement } from "./requirements";
import { MediaError } from "../media/errors";
import {
  lockInstall,
  markInstallStep,
  readInstallValue,
  writeInstallValue,
  deleteInstallValue,
} from "./state";
import { INSTALL_STEPS, type InstallStep } from "./steps";

/** Asistentul nu există (instalare încheiată sau, în producție, fără cod): răspunsul e 404. */
export class InstallClosedError extends DomainError {
  constructor() {
    super("INSTALL_CLOSED", "Pagina nu există.");
  }
}

export class InstallSessionError extends DomainError {
  constructor() {
    super("INSTALL_SESSION", "Introdu din nou codul de instalare.");
  }
}

export class InstallStepError extends DomainError {
  constructor() {
    super("INSTALL_STEP_ORDER", "Termină întâi pașii de dinainte.");
  }
}

export class InstallUnavailableError extends DomainError {
  constructor() {
    super("INSTALL_DB_UNAVAILABLE", "Nu mă pot conecta la baza de date.");
  }
}

export type StepResult = { ok: true } | { ok: false; errors: Record<string, string> };

export type InstallView =
  | { stage: "missing-code"; reason: "absent" | "invalid" }
  | { stage: "code" }
  | {
      stage: "steps";
      database: Exclude<InstallState, "installed">;
      /** Există pasul codului de instalare (pentru lista de pași). */
      codeRequired: boolean;
      done: InstallStep[];
      current: InstallStep | "finalize";
    };

export interface InstallWizardDeps {
  db: InstallDb;
  /** O tranzacție a bazei (în aplicație, `$transaction` cu timp suficient pentru parolă). */
  transaction: <T>(fn: (tx: PrismaClient) => Promise<T>) => Promise<T>;
  writes: Pick<AdminWrites, "updateSetting" | "saveBranding">;
  settings: SettingsService;
  branding: BrandingService;
  counters: CounterStore;
  appKey: string;
  /** `APP_URL`: adresele fișierelor proprii se păstrează în temă ca simple căi. */
  appUrl: string;
  code: InstallCodeConfig;
  production: boolean;
  now?: () => number;
  requirements: () => Promise<Requirement[]>;
  media: Pick<MediaService, "upload">;
  audit: AuditService;
  content: {
    legalDrafts: () => Promise<number>;
    menus: () => Promise<number>;
    demo: () => Promise<unknown>;
    /** Aplică kitul ales (pe magazin gol, cu pagina și meniurile publicate); `null` îl scoate. */
    kit: (choice: KitChoice | null) => Promise<unknown>;
  };
}

const storeSchema = z.strictObject({
  storeName: z.string().max(200),
  timezone: z.string().max(80),
  taxRate: z.string().max(10),
  countries: z.string().max(200),
});

const companyStepSchema = z.strictObject({
  legalName: z.string(),
  vatId: z.string(),
  tradeRegisterNo: z.string(),
  isVatPayer: z.boolean(),
  phone: z.string(),
  email: z.string(),
  street: z.string(),
  city: z.string(),
  county: z.string(),
  postalCode: z.string(),
  country: z.string(),
  iban: z.string(),
  bankName: z.string(),
});

const appearanceSchema = z
  .strictObject({
    preset: z.enum(PRESET_KEYS),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    logoUrl: z.string().max(500).nullable().optional(),
    faviconUrl: z.string().max(500).nullable().optional(),
    /** Kitul de aspect; gol = aspectul standard. */
    kit: z.enum(["", ...KIT_IDS]).optional(),
    kitTexts: z.enum(KIT_TEXT_IDS).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.kit && !value.kitTexts) {
      ctx.addIssue({ code: "custom", path: ["kitTexts"], message: "kitTexts" });
    }
  });

const adminSchema = z.strictObject({
  name: z.string().max(200),
  email: z.string().max(254),
  password: z.string().max(200),
  passwordConfirm: z.string().max(200),
});

const fieldErrors = (fields: readonly string[]): StepResult => ({
  ok: false,
  errors: Object.fromEntries(fields.map((field) => [field, field])),
});

type KitChoice = NonNullable<z.output<(typeof settingGroups.install)["kit"]>>;

const contentSchema = z.strictObject({
  legalDrafts: z.boolean(),
  menus: z.boolean(),
  demo: z.boolean(),
});

/** Sigla și iconița din asistent: mici; limita generală a bibliotecii media rămâne cea din setări. */
export const INSTALL_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const DEMO_LOCK_SECONDS = 120;

const issueFields = (error: z.ZodError): string[] => [
  ...new Set(error.issues.map((issue) => String(issue.path[0] ?? "form"))),
];

const isTimezone = (value: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/** Tema rezultată din alegerile pasului «Aspect», peste cea curentă (sigla și iconița se păstrează dacă nu se dau). */
function chosenBranding(
  current: BrandingConfig,
  input: z.infer<typeof appearanceSchema>,
): BrandingConfig {
  const { accent, logoUrl, faviconUrl } = input;
  // cu un kit, tema e a lui
  const preset = (input.kit && findKit(input.kit)?.preset) || input.preset;
  const base: BrandingConfig =
    preset === current.preset
      ? structuredClone(current)
      : {
          ...configFromPreset(preset),
          darkMode: current.darkMode,
          ogImageUrl: current.ogImageUrl,
          customCss: current.customCss,
          logoUrl: current.logoUrl,
          faviconUrl: current.faviconUrl,
        };
  base.colors.light.accent = accent.toLowerCase();
  if (logoUrl !== undefined) base.logoUrl = logoUrl;
  if (faviconUrl !== undefined) base.faviconUrl = faviconUrl;
  return base;
}

export function createInstallWizard(deps: InstallWizardDeps) {
  const now = deps.now ?? Date.now;
  const codeRequired = isCodeRequired(deps.code, deps.production);

  const openState = async (): Promise<Exclude<InstallState, "installed">> => {
    const state = await readInstallState(deps.db);
    if (state === "installed") throw new InstallClosedError();
    return state;
  };

  /** Sesiune valabilă: semnată, neexpirată și emisă după ultima revocare (finalizarea le revocă pe toate). */
  const hasSession = async (
    token: string | undefined,
    state: Exclude<InstallState, "installed">,
  ): Promise<boolean> => {
    if (!codeRequired) return true;
    if (deps.code.status !== "ok") return false;
    const issuedAt = sessionIssuedAt(token, {
      appKey: deps.appKey,
      code: deps.code.code,
      now: now(),
    });
    if (issuedAt === null) return false;
    if (state !== "open") return true;
    // bază nemigrată: nu există încă nimic revocat
    const revokedAt = await readInstallValue(deps.db, "sessionsRevokedAt").catch(() => 0);
    return issuedAt > revokedAt;
  };

  /** Poarta și sesiunea, la FIECARE cerere. */
  const authorize = async (
    token: string | undefined,
  ): Promise<Exclude<InstallState, "installed">> => {
    const state = await openState();
    if (codeRequired && deps.code.status !== "ok") throw new InstallClosedError();
    if (!(await hasSession(token, state))) throw new InstallSessionError();
    return state;
  };

  const doneSteps = async (): Promise<InstallStep[]> => readInstallValue(deps.db, "steps");

  const requireBefore = async (step: InstallStep | "finalize"): Promise<void> => {
    const done = new Set(await doneSteps());
    const before =
      step === "finalize" ? INSTALL_STEPS : INSTALL_STEPS.slice(0, INSTALL_STEPS.indexOf(step));
    if (!before.every((required) => done.has(required))) throw new InstallStepError();
  };

  const mark = (step: InstallStep) => deps.transaction((tx) => markInstallStep(tx, step));

  /** Poartă, sesiune, ordine; apoi scrierea; pasul se marchează doar dacă scrierea a reușit. */
  const step = async (
    token: string | undefined,
    name: InstallStep,
    work: () => Promise<StepResult>,
  ): Promise<StepResult> => {
    if ((await authorize(token)) !== "open") throw new InstallUnavailableError();
    await requireBefore(name);
    const result = await work();
    if (result.ok) await mark(name);
    return result;
  };

  const writeChanged = async (writes: Array<[SettingKey, unknown]>): Promise<void> => {
    for (const [key, value] of writes) {
      const current = await deps.settings.get(key);
      if (JSON.stringify(current) === JSON.stringify(value)) continue;
      await deps.writes.updateSetting({ key, value }, INSTALLER_ACTOR);
    }
  };

  /** Poartă, sesiune, bază disponibilă și ordinea pașilor: pentru o acțiune a pasului care nu îl încheie. */
  const assertStep = async (token: string | undefined, name: InstallStep): Promise<void> => {
    if ((await authorize(token)) !== "open") throw new InstallUnavailableError();
    await requireBefore(name);
  };

  return {
    authorize,
    assertStep,

    /** Doar poarta: 404 înaintea oricărei alte verificări. */
    async assertOpen(): Promise<void> {
      await openState();
    },

    async previewAppearance(
      token: string | undefined,
      raw: unknown,
    ): Promise<{ ok: true; css: string; warnings: ContrastWarning[] } | { ok: false }> {
      await assertStep(token, "appearance");
      const parsed = appearanceSchema.safeParse(raw);
      if (!parsed.success) return { ok: false };
      const config = chosenBranding(await deps.branding.getConfig(), parsed.data);
      return {
        ok: true,
        css: renderScopedThemeCss(config, "light"),
        warnings: checkContrast({ colors: config.colors, darkMode: config.darkMode }),
      };
    },

    /** Sigla sau iconița, prin conducta media (tipul real, pixelii și curățarea se verifică acolo). */
    async uploadImage(
      token: string | undefined,
      bytes: Buffer,
      fileName: string,
    ): Promise<{ url: string }> {
      await assertStep(token, "appearance");
      const media = await deps.settings.getGroup("media");
      if (bytes.length > Math.min(media.maxUploadBytes, INSTALL_IMAGE_MAX_BYTES)) {
        throw new MediaError("MEDIA_TOO_LARGE", "Fișierul e prea mare.");
      }
      const uploaded = await deps.media.upload({
        bytes,
        originalName: sanitizeFileName(fileName),
        uploadedById: null,
        limits: {
          allowedMimeTypes: media.allowedMimeTypes,
          maxInputPixels: media.maxInputPixels,
        },
      });
      await deps.audit.record({
        actorId: INSTALLER_ACTOR.id,
        actorLabel: INSTALLER_ACTOR.label,
        action: "media.upload",
        entity: "media",
        entityId: uploaded.id,
      });
      // cale locală pentru fișierele proprii: merge și pe http, și după o schimbare de domeniu; altă gazdă (S3) rămâne întreagă
      const own = deps.appUrl.replace(/\/+$/, "");
      const url = uploaded.url.startsWith(`${own}/`)
        ? uploaded.url.slice(own.length)
        : uploaded.url;
      return { url };
    },

    saveContent(token: string | undefined, raw: unknown): Promise<StepResult> {
      return step(token, "content", async () => {
        const parsed = contentSchema.safeParse(raw);
        if (!parsed.success) return fieldErrors(issueFields(parsed.error));
        if (parsed.data.legalDrafts) await deps.content.legalDrafts();
        if (parsed.data.menus) await deps.content.menus();
        if (parsed.data.demo) {
          // o singură creare o dată: două trimiteri simultane nu dublează datele demo
          const lock = await deps.counters.increment("install-demo", DEMO_LOCK_SECONDS);
          if (lock.count > 1) return fieldErrors(["demo"]);
          try {
            await deps.content.demo();
          } finally {
            await deps.counters.delete("install-demo");
          }
        }
        // după meniurile implicite și datele demo: meniul și pagina de start sunt ale kitului
        const kit = await readInstallValue(deps.db, "kit");
        if (kit) await deps.content.kit(kit);
        return { ok: true };
      });
    },

    async view(token: string | undefined): Promise<InstallView> {
      const state = await openState();
      if (codeRequired && deps.code.status !== "ok") {
        return { stage: "missing-code", reason: deps.code.status };
      }
      if (!(await hasSession(token, state))) return { stage: "code" };
      const done = state === "open" ? await doneSteps().catch(() => []) : [];
      const current = INSTALL_STEPS.find((name) => !done.includes(name)) ?? "finalize";
      return { stage: "steps", database: state, codeRequired, done, current };
    },

    async enterCode(
      given: string,
      ip: string | null,
    ): Promise<{ ok: true; token: string } | { ok: false }> {
      await openState();
      if (deps.code.status !== "ok") throw new InstallClosedError();
      const ok = await checkInstallCode({
        store: deps.counters,
        expected: deps.code.code,
        given: given.trim(),
        ip,
      });
      if (!ok) return { ok: false };
      return {
        ok: true,
        token: signInstallSession({ appKey: deps.appKey, code: deps.code.code, now: now() }),
      };
    },

    /** Token proaspăt pentru o sesiune încă valabilă (expirarea se numără de la ultima acțiune). */
    async renewSession(token: string | undefined): Promise<string | null> {
      if (deps.code.status !== "ok" || !(await hasSession(token, await openState()))) return null;
      return signInstallSession({ appKey: deps.appKey, code: deps.code.code, now: now() });
    },

    async requirements(token: string | undefined): Promise<Requirement[]> {
      await authorize(token);
      return deps.requirements();
    },

    async confirmRequirements(token: string | undefined): Promise<StepResult> {
      const state = await authorize(token);
      const failed = (await deps.requirements()).filter((item) => item.level === "fail");
      if (failed.length > 0) return fieldErrors(failed.map((item) => item.id));
      if (state !== "open") throw new InstallUnavailableError();
      await mark("requirements");
      return { ok: true };
    },

    saveStore(token: string | undefined, raw: unknown): Promise<StepResult> {
      return step(token, "store", async () => {
        const parsed = storeSchema.safeParse(raw);
        if (!parsed.success) return fieldErrors(issueFields(parsed.error));
        const input = parsed.data;
        const storeName = input.storeName.trim();
        const timezone = input.timezone.trim();
        const rate = input.taxRate.trim().replace(",", ".");
        const taxRate = settingGroups.tax.standardRate.safeParse(Number(rate));
        const countries = [
          ...new Set(
            input.countries
              .split(/[\s,;]+/)
              .filter((code) => code !== "")
              .map((code) => code.toUpperCase()),
          ),
        ];
        const wrong: string[] = [];
        if (storeName === "" || storeName.length > 100) wrong.push("storeName");
        if (!isTimezone(timezone)) wrong.push("timezone");
        if (!/^\d{1,3}(\.\d{1,2})?$/.test(rate) || !taxRate.success) wrong.push("taxRate");
        if (countries.length === 0 || !countries.every((code) => /^[A-Z]{2}$/.test(code))) {
          wrong.push("countries");
        }
        if (wrong.length > 0) return fieldErrors(wrong);
        await writeChanged([
          ["general.storeName", storeName],
          ["regional.timezone", timezone],
          ["tax.standardRate", taxRate.data],
          ["regional.allowedCountries", countries],
        ]);
        return { ok: true };
      });
    },

    saveCompany(token: string | undefined, raw: unknown): Promise<StepResult> {
      return step(token, "company", async () => {
        const parsed = companyStepSchema.safeParse(raw);
        if (!parsed.success) return fieldErrors(issueFields(parsed.error));
        // câmpurile care nu sunt în asistent rămân cum sunt
        const [company, contact, legal] = await Promise.all([
          deps.settings.getGroup("company"),
          deps.settings.getGroup("contact"),
          deps.settings.getGroup("legal"),
        ]);
        const plan = planCompanySettings({
          ...parsed.data,
          pickupHours: company.pickupHours,
          contactHours: company.contactHours,
          contactRetentionDays: String(contact.retentionDays),
          anpcUrl: legal.anpcUrl,
          salUrl: legal.salUrl,
          odrUrl: legal.odrUrl,
        });
        if (!plan.ok) return plan;
        await writeChanged(plan.writes);
        return { ok: true };
      });
    },

    saveAppearance(token: string | undefined, raw: unknown): Promise<StepResult> {
      return step(token, "appearance", async () => {
        const parsed = appearanceSchema.safeParse(raw);
        if (!parsed.success) return fieldErrors(issueFields(parsed.error));
        const { kit, kitTexts } = parsed.data;
        const choice = kit ? { kitId: kit, textsId: kitTexts! } : null;
        const previous = await readInstallValue(deps.db, "kit");
        const contentDone = (await doneSteps()).includes("content");
        // răzgândit după pasul de conținut: kitul se scoate înaintea temei alese
        if (!choice && previous && contentDone) await deps.content.kit(null);
        if (choice) await writeInstallValue(deps.db, "kit", choice);
        else if (previous) await deleteInstallValue(deps.db, "kit");
        const base = chosenBranding(await deps.branding.getConfig(), parsed.data);
        await deps.writes.saveBranding(base, INSTALLER_ACTOR);
        if (choice && contentDone) await deps.content.kit(choice);
        return { ok: true };
      });
    },

    /** Un pas a cărui scriere o face apelantul (email, conținut), cu aceeași poartă și aceeași ordine. */
    runStep(
      token: string | undefined,
      name: InstallStep,
      work: () => Promise<StepResult | void>,
    ): Promise<StepResult> {
      return step(token, name, async () => (await work()) ?? { ok: true });
    },

    /**
     * Contul de administrator și încheierea, într-o singură tranzacție: cont, indicator, revocarea sesiunilor, audit.
     * Blocarea și verificarea din interior fac ca două trimiteri simultane să dea un singur Owner.
     */
    async finalize(token: string | undefined, raw: unknown): Promise<StepResult> {
      if ((await authorize(token)) !== "open") throw new InstallUnavailableError();
      await requireBefore("finalize");
      const parsed = adminSchema.safeParse(raw);
      if (!parsed.success) return fieldErrors(issueFields(parsed.error));
      const { passwordConfirm, ...input } = parsed.data;
      const minLength = await loadMinPasswordLength(deps.db);
      const owner = createOwnerSchema(minLength).safeParse(input);
      if (!owner.success) return fieldErrors(issueFields(owner.error));
      if (passwordConfirm !== input.password) return fieldErrors(["passwordConfirm"]);

      try {
        await deps.transaction(async (tx) => {
          await lockInstall(tx);
          if (await isInstalled(tx)) throw new InstallClosedError();
          const created = await createOwnerAccount(tx, input, {
            actorId: null,
            actorLabel: INSTALLER_ACTOR.label,
          });
          const at = now();
          await writeInstallValue(tx, "completedAt", new Date(at).toISOString());
          await writeInstallValue(tx, "sessionsRevokedAt", at);
          await new AuditService(createPrismaAuditStore(tx)).record({
            actorId: created.userId,
            actorLabel: created.email,
            action: "install.completed",
            entity: "setting",
            entityId: "install.completedAt",
            after: { steps: [...INSTALL_STEPS] },
          });
        });
      } catch (error) {
        const code = error instanceof DomainError ? error.code : null;
        if (code === "ADMIN_EMAIL_TAKEN") return { ok: false, errors: { form: "account" } };
        if (code === "ADMIN_OWNER_EXISTS") throw new InstallClosedError();
        throw error;
      }
      await deps.settings.invalidate();
      return { ok: true };
    },
  };
}

export type InstallWizard = ReturnType<typeof createInstallWizard>;
