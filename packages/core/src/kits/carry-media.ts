/**
 * La rescrierea paginii de start cu textele unui kit, fotografiile puse de proprietar trec în secțiunile de același fel:
 * textele se înlocuiesc (cu acordul cerut), fișierele nu se pierd. Serviciile și etapele se potrivesc după pictogramă sau
 * desen, restul listelor după poziție. O secțiune ascunsă rămâne ascunsă.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasMedia = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.some(hasMedia)
    : isRecord(value) && ("mediaId" in value || Object.values(value).some(hasMedia));

/** Cheia după care un element de listă își găsește perechea (serviciu: pictograma; etapă: desenul). */
const MATCH_KEYS = ["icon", "drawing"] as const;

function partner(previous: unknown[], item: unknown, index: number): unknown {
  if (!isRecord(item)) return previous[index];
  const key = MATCH_KEYS.find((name) => typeof item[name] === "string");
  if (!key) return previous[index];
  return previous.find((other) => isRecord(other) && other[key] === item[key]);
}

function carry(previous: unknown, next: unknown): unknown {
  if (next === null) return hasMedia(previous) ? previous : null;
  if (Array.isArray(next)) {
    if (!Array.isArray(previous)) return next;
    if (next.length === 0) return hasMedia(previous) ? previous : next;
    return next.map((item, index) => carry(partner(previous, item, index), item));
  }
  if (!isRecord(next) || !isRecord(previous)) return next;
  return Object.fromEntries(
    Object.entries(next).map(([key, value]) => [key, carry(previous[key], value)]),
  );
}

/** Atât ne trebuie dintr-o secțiune: felul, datele și dacă e ascunsă. */
interface Section {
  type: string;
  data: unknown;
  hidden?: boolean | undefined;
}

function pair<T extends Section, P extends Section>(previous: readonly P[], next: readonly T[]) {
  const free = [...previous];
  const sections = next.map((block) => {
    const at = free.findIndex((other) => other.type === block.type);
    if (at < 0) return block;
    const [old] = free.splice(at, 1);
    return {
      ...block,
      data: carry(old!.data, block.data),
      ...(old!.hidden && { hidden: true as const }),
    } as T;
  });
  return { sections, own: free };
}

export function carryMedia<T extends Section>(
  previous: readonly Section[],
  next: readonly T[],
): T[] {
  return pair(previous, next).sections;
}

/**
 * Ca `carryMedia`, dar secțiunile fără pereche (adăugate de proprietar, deci nescrise de kit) rămân și ele, înaintea
 * formularului de la final.
 */
export function replaceKitSections<T extends Section>(
  previous: readonly T[],
  next: readonly T[],
): T[] {
  const { sections, own } = pair(previous, next);
  const form = sections.map((block) => block.type).lastIndexOf("quoteForm");
  const at = form < 0 ? sections.length : form;
  return [...sections.slice(0, at), ...own, ...sections.slice(at)];
}
