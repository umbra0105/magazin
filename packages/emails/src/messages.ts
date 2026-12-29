/**
 * Acordul românesc al numerelor cu unitate: 1 oră, 2 ore, 19 ore, 20 de ore, 24 de ore, 101 ore.
 * Forma „de” apare de la 20 în sus (cu excepția terminațiilor 01-19). Textele emailurilor sunt în `texts.ts`.
 */
export function roForm(n: number): "one" | "few" | "many" {
  if (n === 1) return "one";
  const lastTwo = Math.abs(n) % 100;
  return n === 0 || (lastTwo >= 1 && lastTwo <= 19) ? "few" : "many";
}

/** Număr + unitate, cu acordul de mai sus. */
export function roCount(n: number, one: string, few: string, many: string): string {
  const form = roForm(n);
  if (form === "one") return `1 ${one}`;
  return form === "few" ? `${n} ${few}` : `${n} de ${many}`;
}
