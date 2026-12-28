import { getStoreMessages } from "@/messages/store";
import { getSettings } from "./services";

/** Textul acordului de sub formularul de contact: operatorul și termenul de păstrare, din setări. */
export async function contactConsent(): Promise<string> {
  const settings = getSettings();
  const [company, general, contact] = await Promise.all([
    settings.getGroup("company"),
    settings.getGroup("general"),
    settings.getGroup("contact"),
  ]);
  const operator = company.legalName.trim() || general.storeName;
  return getStoreMessages().storefront.contact.consent(operator, contact.retentionDays);
}
