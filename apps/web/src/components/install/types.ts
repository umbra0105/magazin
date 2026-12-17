import type { PresetKey, Requirement } from "@ecom/core";
import type { SettingsForm } from "@/components/admin/appearance/appearance-form";
import type { SmtpFormProps } from "@/components/admin/email/smtp-form";

export interface StoreValues {
  storeName: string;
  timezone: string;
  taxRate: string;
  countries: string;
}

export interface CompanyStepValues {
  legalName: string;
  vatId: string;
  tradeRegisterNo: string;
  isVatPayer: boolean;
  phone: string;
  email: string;
  street: string;
  city: string;
  county: string;
  postalCode: string;
  country: string;
  iban: string;
  bankName: string;
}

export interface AppearanceValues {
  preset: PresetKey;
  accent: string;
  logoUrl: string | null;
  faviconUrl: string | null;
}

/** Ce primește interfața de la server. Nu conține codul de instalare, parole sau chei. */
export interface InstallData {
  requirements: Requirement[];
  migrateCommand: string;
  appUrl: string;
  store: StoreValues;
  company: CompanyStepValues;
  appearance: AppearanceValues;
  presets: { key: PresetKey; label: string; accent: string }[];
  previewSettings: SettingsForm;
  smtp: SmtpFormProps["initial"];
  minPasswordLength: number;
  demoExists: boolean;
}

export interface StepProps {
  onDone: () => void;
  onStale: () => void;
}
