/** Mutarea și scoaterea elementelor dintr-o listă a editorului (fără efecte asupra listei primite). */

export function movedItem<T>(items: readonly T[], from: number, step: -1 | 1): T[] {
  const to = from + step;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

export const withoutItem = <T>(items: readonly T[], index: number): T[] =>
  items.filter((_, position) => position !== index);

export const replacedItem = <T>(items: readonly T[], index: number, item: T): T[] =>
  items.map((current, position) => (position === index ? item : current));

/**
 * Serverul numerotează erorile după poziția din lista trimisă (`steps.0.title`); după o mutare sau o scoatere, erorile
 * vechi ale listei nu mai stau la rândul lor, deci se șterg.
 */
export function withoutListErrors(
  errors: Readonly<Record<string, string>>,
  list: string,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(errors).filter(([path]) => path !== list && !path.startsWith(`${list}.`)),
  );
}
