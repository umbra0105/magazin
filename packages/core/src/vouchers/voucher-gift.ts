import { z } from "zod";
import { VoucherError } from "./voucher-errors";
import type { VoucherSettings } from "./voucher-settings";

/**
 * Datele destinatarului unui voucher cumpărat (decizia 11), scrise înainte de adăugarea în coș și păstrate pe linie: emailul
 * și un mesaj de cel mult 500 de caractere, text simplu, fără HTML. ⚠️ Sunt datele unui TERȚ: nu intră în loguri sau audit.
 */
export const VOUCHER_MESSAGE_MAX = 500;

export const voucherGiftSchema = z.object({
  recipientEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .email("Adresa de email a destinatarului nu este validă"),
  message: z
    .string()
    .trim()
    .max(VOUCHER_MESSAGE_MAX, `Mesajul are cel mult ${VOUCHER_MESSAGE_MAX} de caractere`)
    .refine((value) => !/[<>]/.test(value), "Mesajul este text simplu, fără HTML")
    .default(""),
});

export interface VoucherGift {
  recipientEmail: string;
  message: string | null;
}

export function parseVoucherGift(input: unknown): VoucherGift {
  const parsed = voucherGiftSchema.safeParse(input);
  if (!parsed.success) {
    // mesajul de eroare nu repetă ce a scris clientul
    throw new VoucherError(
      "VOUCHER_RECIPIENT_REQUIRED",
      parsed.error.issues[0]?.message ?? "Scrie emailul destinatarului",
    );
  }
  return {
    recipientEmail: parsed.data.recipientEmail,
    message: parsed.data.message === "" ? null : parsed.data.message,
  };
}

/** Un voucher se poate cumpăra doar cu flag-ul pornit, `taxMode` setat și la una dintre valorile din setări. */
export function giftVoucherSellable(settings: VoucherSettings, priceMinor: number): boolean {
  return settings.sellable && settings.denominations.includes(priceMinor);
}
