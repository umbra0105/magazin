import { ValidationError } from "@ecom/shared";
import { isPhoneNumber } from "@ecom/shared/phone";
import { z } from "zod";

/** Regulile formularului de contact (Faza 16c): limitele câmpurilor, mesajele lor și numărarea linkurilor. */
export const CONTACT_LIMITS = {
  name: 120,
  email: 254,
  phone: 40,
  subject: 200,
  message: 5000,
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** O singură linie: fără caractere de control, spațiile strânse. */
const line = (value: string): string => value.replace(/[\p{Cc}\s]+/gu, " ").trim();

/** Textul mesajului: rândurile rămân, celelalte caractere de control dispar. */
const block = (value: string): string =>
  value
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]/gu, "")
    .trim();

const text = (max: number, required: string, clean: (v: string) => string = line) =>
  z
    .string({ error: required })
    .transform(clean)
    .pipe(
      z
        .string()
        .min(1, { error: required })
        .max(max, { error: `Cel mult ${max} de caractere.` }),
    );

const optional = (max: number) =>
  z
    .string({ error: "Valoare invalidă." })
    .transform(line)
    .pipe(z.string().max(max, { error: `Cel mult ${max} de caractere.` }))
    .transform((value) => (value === "" ? null : value))
    .optional()
    .transform((value) => value ?? null);

const PHONE_REQUIRED = "Scrie numărul de telefon.";
const PHONE_INVALID = "Scrie un număr de telefon valid, cu cel puțin 6 cifre.";

const contactFields = z.strictObject({
  /** Formularul de ofertă cere și telefonul; restul regulilor sunt aceleași. */
  form: z.enum(["contact", "offer"], { error: "Valoare invalidă." }).optional(),
  name: text(CONTACT_LIMITS.name, "Scrie numele."),
  email: text(CONTACT_LIMITS.email, "Scrie adresa de email.", (v) => v.trim().toLowerCase()).pipe(
    z.string().regex(EMAIL, { error: "Scrie o adresă de email validă." }),
  ),
  phone: optional(CONTACT_LIMITS.phone),
  subject: optional(CONTACT_LIMITS.subject),
  message: text(CONTACT_LIMITS.message, "Scrie mesajul.", block),
  consent: z.literal(true, { error: "Bifează acordul ca să putem primi mesajul." }),
  /** Câmpul-capcană: un om nu îl vede și nu îl completează. */
  website: z.string().max(500).optional(),
  /** Jetonul de timp; verificat separat (lipsa sau forma lui greșită înseamnă spam, nu eroare). */
  token: z.string().max(200).optional(),
});

export const contactInputSchema = contactFields.superRefine((value, context) => {
  if (value.form !== "offer") return;
  if (value.phone === null) {
    context.addIssue({ code: "custom", path: ["phone"], message: PHONE_REQUIRED });
  } else if (!isPhoneNumber(value.phone)) {
    context.addIssue({ code: "custom", path: ["phone"], message: PHONE_INVALID });
  }
});

export type ContactInput = z.output<typeof contactInputSchema>;

export function parseContactInput(input: unknown): ContactInput {
  const parsed = contactInputSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? "form");
    fields[field] ??= issue.message;
  }
  throw new ValidationError("Date invalide.", { fields });
}

/** Câte adrese web apar în text. */
export function countLinks(...parts: (string | null)[]): number {
  return parts.join(" ").match(/https?:\/\/|\bwww\./gi)?.length ?? 0;
}
