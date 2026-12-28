import { z } from "zod";
import { MEDIA_ID_PATTERN } from "../../catalog/rich-text/rules";
import { LINK_MESSAGE, isSafeLink } from "../links";

/**
 * Cărămizile blocurilor: fiecare câmp are o descriere (din care editorul din admin își desenează formularul) și o schemă Zod
 * cu mesaje în română. Un bloc nou se compune din ele, într-un singur loc (`definitions.ts`).
 */

export type FieldSpec = { readonly name: string; readonly when?: FieldCondition } & (
  | { readonly kind: "text"; readonly max: number; readonly required?: boolean }
  | { readonly kind: "textarea"; readonly max: number }
  | { readonly kind: "link" }
  | { readonly kind: "media" }
  | { readonly kind: "boolean" }
  | { readonly kind: "integer"; readonly min: number; readonly max: number }
  | { readonly kind: "choice"; readonly options: readonly string[] }
  | { readonly kind: "categories"; readonly max: number }
  | { readonly kind: "brands"; readonly max: number }
  | { readonly kind: "collection" }
  /** Un tip de lucrare (portofoliu), ales din listă; gol = toate. */
  | { readonly kind: "workType" }
  | { readonly kind: "products"; readonly max: number }
  | { readonly kind: "richText" }
  | {
      readonly kind: "items";
      readonly min: number;
      readonly max: number;
      readonly fields: readonly FieldSpec[];
    }
);

/** Câmpul se arată (și contează) doar când alt câmp al aceluiași bloc are (`equals`) sau nu are (`not`) o valoare. */
export type FieldCondition = { readonly field: string } & (
  | { readonly equals: string; readonly not?: never }
  | { readonly not: string; readonly equals?: never }
);

export interface MediaFieldValue {
  mediaId: string;
  alt: string;
}

export const ALT_MAX = 300;

export const requiredText = (max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .min(1, { error: message })
    .max(max, { error: `Cel mult ${max} de caractere.` });

export const optionalText = (max: number) =>
  z
    .string({ error: "Valoare invalidă." })
    .trim()
    .max(max, { error: `Cel mult ${max} de caractere.` });

/** O legătură opțională: goală sau o adresă sigură. */
export const linkValue = z
  .string({ error: LINK_MESSAGE })
  .trim()
  .refine((value) => value === "" || isSafeLink(value), { error: LINK_MESSAGE });

/** O imagine din biblioteca media, cu text alternativ obligatoriu; `null` = fără imagine. */
export const mediaValue = z
  .strictObject(
    {
      mediaId: z
        .string({ error: "Alege imaginea din biblioteca media." })
        .regex(MEDIA_ID_PATTERN, { error: "Alege imaginea din biblioteca media." }),
      alt: requiredText(ALT_MAX, "Textul alternativ al imaginii este obligatoriu."),
    },
    { error: "Alege imaginea din biblioteca media." },
  )
  .nullable();

export const intBetween = (min: number, max: number) =>
  z
    .number({ error: `Alege un număr între ${min} și ${max}.` })
    .int({ error: `Alege un număr între ${min} și ${max}.` })
    .min(min, { error: `Alege un număr între ${min} și ${max}.` })
    .max(max, { error: `Alege un număr între ${min} și ${max}.` });

export const choice = <const T extends readonly [string, ...string[]]>(options: T) =>
  z.enum(options, { error: "Alege una dintre variante." });

export const recordIds = (max: number) =>
  z
    .array(
      z
        .string({ error: "Valoare invalidă." })
        .min(1, { error: "Valoare invalidă." })
        .max(40, { error: "Valoare invalidă." }),
      { error: "Valoare invalidă." },
    )
    .max(max, { error: `Cel mult ${max}.` });

/** Un buton are și text, și adresă, sau niciuna. */
export function pairedLink<T extends Record<string, unknown>>(
  label: keyof T & string,
  href: keyof T & string,
) {
  return (value: T, context: z.RefinementCtx): void => {
    // un câmp opțional care lipsește din bloc e ca unul gol
    const hasLabel = (value[label] ?? "") !== "";
    const hasHref = (value[href] ?? "") !== "";
    if (hasLabel && !hasHref) {
      context.addIssue({ code: "custom", path: [href], message: "Scrie și adresa butonului." });
    }
    if (!hasLabel && hasHref) {
      context.addIssue({ code: "custom", path: [label], message: "Scrie și textul butonului." });
    }
  };
}

/**
 * Un element dintr-o listă de bloc. `hidden` îl ține în ciornă, dar nu îl arată nimănui; lipsește din blocurile vechi,
 * deci nu le schimbă.
 */
export const listEntry = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject({ ...shape, hidden: z.boolean({ error: "Valoare invalidă." }).optional() });

export const listOf = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item, { error: `Între ${min} și ${max} elemente.` })
    .min(min, { error: `Adaugă cel puțin ${min === 1 ? "un element" : `${min} elemente`}.` })
    .max(max, { error: `Cel mult ${max} elemente.` });
