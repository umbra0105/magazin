/**
 * Lista ÎNCHISĂ a punctelor de extensie (Faza 19, decizia utilizatorului: cel mult 3 evenimente și 2 filtre, niciunul
 * în zona banilor). Evenimentele (`on`) sunt NOTIFICĂRI după commit: nu pot anula, bloca sau modifica nimic. Filtrele
 * (`filter`) sunt doar de prezentare (texte afișate). Nu există `price.calculate` și nu va exista.
 *
 * Fiecare eveniment are o schemă STRICTĂ: din rândul din bază ajunge la extensie doar ce e listat aici (niciodată
 * prețul de achiziție, parole, chei, token-uri sau date de card). `email` apare doar la `order.placed`, unde evenimentul îl cere.
 */
import { z } from "zod";

const isoDate = z.iso.datetime({ offset: true });

const orderBase = {
  /** Identificatorul rândului din jurnalul comenzii: același pentru aceeași notificare, ca un handler să poată deduplica. */
  eventId: z.string().min(1).max(64),
  orderId: z.string().min(1).max(64),
  orderNumber: z.string().min(1).max(64),
  occurredAt: isoDate,
};

export const EVENT_SCHEMAS = {
  /** Comanda a fost plasată (după commit). Cu emailul clientului: documentat în docs/EXTENSII.md și în INTREBARI-AVOCAT. */
  "order.placed": z
    .object({
      ...orderBase,
      currency: z.string().min(3).max(3),
      totalMinor: z.number().int().min(0),
      email: z.string().min(3).max(320),
    })
    .strict(),
  /** Plata comenzii a fost confirmată. */
  "order.paid": z.object(orderBase).strict(),
  /** Comanda a fost expediată. */
  "order.shipped": z.object(orderBase).strict(),
} as const;

export type ExtensionEventName = keyof typeof EVENT_SCHEMAS;
export type ExtensionEventPayload<E extends ExtensionEventName> = z.output<
  (typeof EVENT_SCHEMAS)[E]
>;
export const EVENT_NAMES = Object.keys(EVENT_SCHEMAS) as ExtensionEventName[];

/** Fără etichete HTML și fără caractere de control (în afară de tab, rând nou). */
function isPlainText(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === "<" || char === ">") return false;
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) return false;
    if (code === 127) return false;
  }
  return true;
}

const plainText = (max: number) =>
  z.string().max(max).refine(isPlainText, { error: "fără etichete sau caractere de control" });

export const FILTER_SCHEMAS = {
  /** Textul barei de anunț (doar textul; adresa și tonul rămân cele din setări). */
  "storefront.announcement": z.object({ text: plainText(200).min(1) }).strict(),
  /** Sloganul din subsolul vitrinei. */
  "storefront.tagline": z.object({ text: plainText(200) }).strict(),
} as const;

export type ExtensionFilterName = keyof typeof FILTER_SCHEMAS;
export type ExtensionFilterValue<F extends ExtensionFilterName> = z.output<
  (typeof FILTER_SCHEMAS)[F]
>;
export const FILTER_NAMES = Object.keys(FILTER_SCHEMAS) as ExtensionFilterName[];

export function isEventName(value: string): value is ExtensionEventName {
  return Object.hasOwn(EVENT_SCHEMAS, value);
}

export function isFilterName(value: string): value is ExtensionFilterName {
  return Object.hasOwn(FILTER_SCHEMAS, value);
}
