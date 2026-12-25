import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import {
  InstallClosedError,
  PRESETS,
  KITS,
  KIT_TEXTS,
  STANDARD_PRESET_KEYS,
  adminBrandStyle,
  configFromPreset,
  hasDemoData,
  loadMinPasswordLength,
  resolveAdminBrand,
  type InstallWizard,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { AdminSurface } from "@/components/admin/admin-surface";
import { InstallWizardUi } from "@/components/install/install-wizard";
import type { InstallData } from "@/components/install/types";
import { loadSmtpState } from "@/lib/email-admin";
import { MIGRATE_COMMAND, getInstallWizard } from "@/lib/install";
import { INSTALL_COOKIE } from "@/lib/install-handler";
import { getBranding, getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

/**
 * Asistentul de instalare (Faza 18c). Poarta se verifică la fiecare cerere: după instalare pagina nu mai există (404).
 * Fără antetul și subsolul vitrinei și fără cadrul adminului; suprafața și tokenii adminului.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: getMessages().install.metaTitle,
  robots: { index: false, follow: false, nocache: true },
};

/** Ce arată pașii. Fără bază de date rămân doar cerințele. */
async function loadData(
  wizard: InstallWizard,
  token: string | undefined,
  database: "open" | "unknown",
): Promise<InstallData> {
  const requirements = await wizard.requirements(token);
  const branding = await getBranding()
    .getConfig()
    .catch(() => configFromPreset("minimal"));
  const base: InstallData = {
    requirements,
    migrateCommand: MIGRATE_COMMAND,
    appUrl: process.env.APP_URL ?? "",
    store: { storeName: "", timezone: "", taxRate: "", countries: "" },
    company: {
      legalName: "",
      vatId: "",
      tradeRegisterNo: "",
      isVatPayer: true,
      phone: "",
      email: "",
      street: "",
      city: "",
      county: "",
      postalCode: "",
      country: "RO",
      iban: "",
      bankName: "",
    },
    appearance: {
      preset: branding.preset,
      accent: branding.colors.light.accent,
      logoUrl: branding.logoUrl,
      faviconUrl: branding.faviconUrl,
      kit: KITS.find((kit) => kit.preset === branding.preset)?.id ?? "",
      kitTexts: KIT_TEXTS[0]!.id,
    },
    kits: KITS.map((kit) => ({
      id: kit.id,
      name: kit.name,
      description: kit.description,
      preset: kit.preset,
      accent: PRESETS[kit.preset].colors.light.accent,
    })),
    kitTexts: KIT_TEXTS.map(({ id, name, description }) => ({ id, name, description })),
    presets: STANDARD_PRESET_KEYS.map((key) => ({
      key,
      label: PRESETS[key].label,
      accent: PRESETS[key].colors.light.accent,
    })),
    previewSettings: {
      headerVariant: "default",
      footerVariant: "default",
      containerWidth: "xl",
      cardLayout: "vertical",
      announcementEnabled: false,
      announcementText: "",
      announcementHref: "",
      announcementTone: "brand",
    },
    smtp: {
      host: "",
      port: 587,
      secure: false,
      user: "",
      isActive: false,
      passwordSaved: false,
      exists: false,
      fromName: "",
      fromAddress: "",
      replyTo: "",
      internalRecipients: "",
    },
    minPasswordLength: 0,
    demoExists: false,
  };
  if (database !== "open") return base;

  try {
    const settings = getSettings();
    const [general, regional, tax, company, appearance, email, smtp, minLength, demo] =
      await Promise.all([
        settings.getGroup("general"),
        settings.getGroup("regional"),
        settings.getGroup("tax"),
        settings.getGroup("company"),
        settings.getGroup("appearance"),
        settings.getGroup("email"),
        loadSmtpState(),
        loadMinPasswordLength(getDb()),
        hasDemoData(getDb()),
      ]);
    return {
      ...base,
      store: {
        storeName: general.storeName,
        timezone: regional.timezone,
        taxRate: String(tax.standardRate),
        countries: regional.allowedCountries.join(", "),
      },
      company: {
        legalName: company.legalName,
        vatId: company.vatId,
        tradeRegisterNo: company.tradeRegisterNo,
        isVatPayer: company.isVatPayer,
        phone: company.phone,
        email: company.email,
        ...company.address,
        iban: company.iban,
        bankName: company.bankName,
      },
      previewSettings: appearance,
      smtp: {
        ...smtp,
        fromName: email.fromName,
        fromAddress: email.fromAddress,
        replyTo: email.replyTo,
        internalRecipients: email.internalRecipients.join("\n"),
      },
      minPasswordLength: minLength,
      demoExists: demo,
    };
  } catch {
    // bază nemigrată: doar cerințele, care spun ce lipsește
    return base;
  }
}

export default async function InstallPage() {
  const token = (await cookies()).get(INSTALL_COOKIE)?.value;
  const wizard = getInstallWizard();
  const view = await wizard.view(token).catch((error: unknown) => {
    if (error instanceof InstallClosedError) notFound();
    throw error;
  });
  const data = view.stage === "steps" ? await loadData(wizard, token, view.database) : null;
  const colors = await getBranding()
    .getConfig()
    .then((config) => config.colors)
    .catch(() => configFromPreset("minimal").colors);

  return (
    <AdminSurface brandStyle={adminBrandStyle(resolveAdminBrand(colors)) as CSSProperties}>
      <InstallWizardUi view={view} data={data} />
    </AdminSurface>
  );
}
