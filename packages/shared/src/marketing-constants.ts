/**
 * Marketing prin email (Faza 17c): constante comune, sigure pentru componente de browser (fără importuri din `@ecom/core`).
 * Textul acordului e UNUL singur: ce vede clientul (subsol, comandă, cont) e ce se salvează la decizie.
 */
export const MARKETING_CONSENT_TEXT =
  "Vreau să primesc pe email oferte, noutăți și mementouri despre produsele rămase în coș. Mă pot dezabona oricând.";

export const NEWSLETTER_STATUSES = ["pending", "confirmed", "unsubscribed"] as const;
export type NewsletterStatus = (typeof NEWSLETTER_STATUSES)[number];

/** De unde vine abonarea: formularul din subsol, bifa de la comandă sau preferința din cont. */
export const NEWSLETTER_SOURCES = ["footer", "checkout", "account"] as const;
export type NewsletterSource = (typeof NEWSLETTER_SOURCES)[number];

export const ABANDONED_CART_STEPS = [1, 2, 3] as const;
export type AbandonedCartStep = (typeof ABANDONED_CART_STEPS)[number];

/** Numele câmpului-capcană ascuns din formularul de înscriere (un om nu îl completează). */
export const NEWSLETTER_TRAP_FIELD = "website";
