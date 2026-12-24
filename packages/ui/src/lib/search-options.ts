/** Căutarea într-o listă lungă de opțiuni (județe, localități): fără diacritice și majuscule, pe cuvinte. */

export interface SearchOption {
  value: string;
  label: string;
}

const normalize = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("ro-RO")
    .replace(/[\s-]+/g, " ")
    .trim();

/** Opțiunea al cărei text întreg e cel tastat (sau completat de browser). */
export function exactOption(
  options: readonly SearchOption[],
  query: string,
): SearchOption | undefined {
  const wanted = normalize(query);
  if (wanted === "") return undefined;
  return options.find((option) => normalize(option.label) === wanted);
}

/** Întâi ce începe cu textul, apoi unde un cuvânt începe cu el, apoi restul; în fiecare treaptă, ordinea listei. */
export function filterOptions(options: readonly SearchOption[], query: string): SearchOption[] {
  const wanted = normalize(query);
  if (wanted === "") return [...options];
  const words = wanted.split(" ");
  const ranks: SearchOption[][] = [[], [], []];
  for (const option of options) {
    const label = normalize(option.label);
    if (!words.every((word) => label.includes(word))) continue;
    const rank = label.startsWith(wanted) ? 0 : ` ${label}`.includes(` ${wanted}`) ? 1 : 2;
    ranks[rank]?.push(option);
  }
  return ranks.flat();
}
