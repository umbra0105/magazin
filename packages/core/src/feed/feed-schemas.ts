import { z } from "zod";

/**
 * Valoarea categoriei Google dintr-o corespondență (Faza 17d): un cod numeric din taxonomia Google sau calea în text («Home &
 * Garden > Pool & Spa»). Aceeași regulă ca CHECK-ul din baza de date (1–250 de caractere, fără spații la capete, fără
 * caractere de control), plus tăierea spațiilor înainte de salvare.
 */
export const googleCategorySchema = z
  .string()
  .trim()
  .min(1, "Categoria Google nu poate fi goală")
  .max(250, "Categoria Google are cel mult 250 de caractere")
  // eslint-disable-next-line no-control-regex -- caracterele de control sunt exact ce se refuză
  .refine((value) => !/[\u0000-\u001F\u007F-\u009F]/.test(value), "Fără caractere de control");
