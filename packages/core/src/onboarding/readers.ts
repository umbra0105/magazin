/**
 * Cititoarele reale ale checklistului (Faza 18d): interogări mici, doar de citire, care întorc stări (da/nu, numere), nu
 * valori. Nu citesc nicio credențială (parolă SMTP, chei de plată sau de facturare): pentru plăți și facturare se cheamă
 * funcțiile existente, care întorc doar «activ și complet configurat» sau nu.
 */
import type { PrismaClient } from "@ecom/db";
import type { BrandingService } from "../branding/branding-service";
import { SMTP_INTEGRATION, smtpConfigSchema } from "../email/smtp-config";
import { settingGroups } from "../settings/registry";
import type { SettingsService } from "../settings/settings-service";
import type { OnboardingReaders } from "./evaluate";
import { readOnboardingState } from "./state";

export type OnboardingReadDb = Pick<
  PrismaClient,
  | "setting"
  | "integration"
  | "auditLog"
  | "legalDocumentVersion"
  | "product"
  | "shippingMethod"
  | "user"
>;

export interface OnboardingReaderDeps {
  db: OnboardingReadDb;
  settings: Pick<SettingsService, "get" | "getGroup">;
  branding: Pick<BrandingService, "getConfig">;
  /** `true` dacă există un furnizor de card activ și complet configurat. */
  cardProvider: () => Promise<boolean>;
  /** `true` dacă integrarea de facturare e activă și conectată. */
  invoicing: () => Promise<boolean>;
}

/** Datele demo create de asistent, citite direct din bază (cheia de sistem `install.demoData`). */
async function demoIds(db: Pick<PrismaClient, "setting">): Promise<string[] | null> {
  const row = await db.setting.findUnique({ where: { key: "install.demoData" } });
  const parsed = settingGroups.install.demoData.parse(row?.value ?? undefined);
  return parsed ? parsed.productIds : null;
}

export function createOnboardingReaders(deps: OnboardingReaderDeps): OnboardingReaders {
  const { db, settings } = deps;
  return {
    async company() {
      const [company, contact, legal] = await Promise.all([
        settings.getGroup("company"),
        settings.getGroup("contact"),
        settings.getGroup("legal"),
      ]);
      return {
        legalName: company.legalName,
        vatId: company.vatId,
        tradeRegisterNo: company.tradeRegisterNo,
        isVatPayer: company.isVatPayer,
        phone: company.phone,
        email: company.email,
        address: company.address,
        iban: company.iban,
        bankName: company.bankName,
        pickupHours: company.pickupHours,
        contactHours: company.contactHours,
        contactRetentionDays: contact.retentionDays,
        anpcUrl: legal.anpcUrl,
        salUrl: legal.salUrl,
        odrUrl: legal.odrUrl,
      };
    },

    async logo() {
      return ((await deps.branding.getConfig()).logoUrl ?? "").trim() !== "";
    },

    async smtp() {
      const [row, email] = await Promise.all([
        db.integration.findUnique({
          where: {
            type_provider: { type: SMTP_INTEGRATION.type, provider: SMTP_INTEGRATION.provider },
          },
          // fără `credentials`: parola nu se citește
          select: { isActive: true, config: true },
        }),
        settings.getGroup("email"),
      ]);
      const configured =
        row?.isActive === true &&
        smtpConfigSchema.safeParse(row.config).success &&
        email.fromAddress.trim() !== "";
      if (!configured) return { configured: false, testSent: false };
      // rândul din jurnal se scrie doar după un email de test TRIMIS (vezi `sendSmtpTest`)
      const sent = await db.auditLog.count({
        where: {
          action: "email.smtp.test-email",
          entity: "integration",
          entityId: "smtp",
          outcome: "success",
        },
      });
      return { configured: true, testSent: sent > 0 };
    },

    async legalPublished() {
      const rows = await db.legalDocumentVersion.findMany({
        where: { status: "published" },
        select: { document: { select: { kind: true } } },
      });
      return rows.map((row) => row.document.kind);
    },

    async activeProducts() {
      const demo = (await demoIds(db)) ?? [];
      return db.product.count({
        where: {
          status: "active",
          deletedAt: null,
          isGiftVoucher: false,
          ...(demo.length > 0 && { id: { notIn: demo } }),
        },
      });
    },

    async demoData() {
      return (await demoIds(db)) !== null;
    },

    async activeShipping() {
      const count = await db.shippingMethod.count({
        where: { isActive: true, OR: [{ zoneId: null }, { zone: { isActive: true } }] },
      });
      return count > 0;
    },

    cardProvider: deps.cardProvider,
    invoicing: deps.invoicing,

    proxyHops() {
      return settings.get("auth.trustedProxyHops");
    },

    adminCount() {
      return db.user.count({ where: { roles: { some: {} } } });
    },

    state() {
      return readOnboardingState(db);
    },
  };
}
