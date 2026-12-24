/**
 * Cota de TVA cu care lucrează magazinul (decizia utilizatorului, 2026-12-24). Firma neplătitoare de TVA
 * (`company.isVatPayer` oprit) are cota 0: prețurile afișate și plătite rămân aceleași, TVA-ul conținut e 0, iar la prețul de
 * partener nu se mai adaugă TVA peste prețul de achiziție. Comenzile și documentele existente își păstrează cota salvată pe ele.
 * Orice calcul nou de preț, comandă sau raport ia cota de aici, niciodată direct din `tax.standardRate`.
 */
export function storeVatPercent(
  tax: { standardRate: number },
  company: { isVatPayer: boolean },
): number {
  return company.isVatPayer ? tax.standardRate : 0;
}
