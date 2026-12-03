import { loadEnv } from "@ecom/config";
import { ContactService } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getMessages } from "@/messages";
import { getAudit } from "./admin-writes";
import { getCounterStore, getSettings } from "./services";

/** Serviciul mesajelor de contact (Faza 16c), cu dependențele aplicației. Drepturile se verifică în serviciu. */
export const getContactService = (): ContactService =>
  new ContactService({
    db: getDb(),
    audit: getAudit(),
    counter: getCounterStore(),
    appKey: loadEnv().APP_KEY,
    now: () => new Date(),
    readLimits: () => getSettings().getGroup("contact"),
    // versiunea stă lângă textul de informare: se schimbă odată cu el
    consentVersion: getMessages().storefront.contact.consentVersion,
  });
