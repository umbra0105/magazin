import type { LegalFacts } from "../facts";

/** Notele comune din capul fiecărei ciorne (doar în administrare). */
export function commonNotes(facts: LegalFacts): string[] {
  return [
    "Text-model generat din setările magazinului, nerevizuit juridic. Nu se publică până nu îl revizuiește un avocat.",
    "Locurile «[de completat: …]» trebuie completate sau șterse înainte de publicare.",
    `Vânzare presupusă doar în: ${facts.countries.join(", ")}.`,
    "Nu sunt citate acte normative: cele aplicabile le adaugă avocatul.",
  ];
}

/** Ce a considerat generatorul activ în momentul generării. */
export function activeNotes(facts: LegalFacts): string[] {
  const payments = [
    "ramburs",
    ...(facts.transfer ? ["transfer bancar"] : []),
    ...(facts.cardProvider ? ["card online"] : []),
  ];
  const delivery = ["curier", ...(facts.pickupEnabled ? ["ridicare personală"] : [])];
  return [
    `Metode de plată considerate active: ${payments.join(", ")}.`,
    `Metode de livrare considerate active: ${delivery.join(", ")}.`,
    facts.vouchers
      ? "Voucherele cadou sunt pornite: secțiunea lor e inclusă."
      : "Voucherele cadou nu se vând acum: secțiunea lor lipsește.",
    facts.loyalty
      ? "Punctele de loialitate sunt pornite: sunt menționate."
      : "Punctele de loialitate sunt oprite: nu sunt menționate.",
  ];
}
