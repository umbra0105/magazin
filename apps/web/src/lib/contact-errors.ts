import { getStoreMessages } from "@/messages/store";

/** Lungimile maxime ale formularului de contact, aceleași cu `CONTACT_LIMITS` din nucleu (un test le compară). */
export const CONTACT_MAX = {
  name: 120,
  email: 254,
  phone: 40,
  subject: 200,
  message: 5000,
} as const;

type TextField = keyof typeof CONTACT_MAX;
export type ContactField = TextField | "consent";

const isTextField = (name: string): name is TextField => Object.hasOwn(CONTACT_MAX, name);

/**
 * Textele câmpurilor pe care serverul le-a respins. El trimite doar numele lor, ca textele să fie cele din registru, pe care
 * magazinul le poate schimba. Telefonul și subiectul sunt opționale: singura lor greșeală posibilă este lungimea.
 */
export function contactFieldErrors(
  fields: readonly string[],
  values: Record<TextField, string>,
): Partial<Record<ContactField, string>> {
  const text = getStoreMessages().storefront.contact.errors;
  const found: Partial<Record<ContactField, string>> = {};
  for (const name of fields) {
    if (name === "consent") found.consent = text.consent;
    else if (isTextField(name)) {
      const tooLong = values[name].length > CONTACT_MAX[name];
      found[name] =
        tooLong || name === "phone" || name === "subject"
          ? text.tooLong(String(CONTACT_MAX[name]))
          : text[name];
    }
  }
  return found;
}
