/**
 * Versiuni semantice (semver 2.0), scrise aici, fără bibliotecă (decizia Fazei 19: fără dependențe noi). Cifrele sunt
 * `bigint`, ca o versiune cu cifre mari să nu piardă precizia; compararea e numerică, nu de text.
 */
export interface Semver {
  major: bigint;
  minor: bigint;
  patch: bigint;
  /** Identificatorii pre-lansării (`rc.1` → `["rc", "1"]`); gol la o versiune normală. */
  pre: string[];
  /** Metadatele de build (ignorate la comparare). */
  build: string;
}

const NUMERIC = /^(0|[1-9]\d*)$/;
const IDENTIFIER = /^[0-9A-Za-z-]+$/;
const MAX_LENGTH = 256;

function parseCore(part: string): bigint | null {
  return NUMERIC.test(part) ? BigInt(part) : null;
}

/** Citește o versiune strictă `major.minor.patch[-pre][+build]`; orice altceva (și orice nu e text) dă `null`. */
export function parseSemver(input: string): Semver | null {
  if (typeof input !== "string" || input.length === 0 || input.length > MAX_LENGTH) return null;
  const plus = input.indexOf("+");
  const build = plus === -1 ? null : input.slice(plus + 1);
  const withoutBuild = plus === -1 ? input : input.slice(0, plus);
  if (
    build !== null &&
    !(build.length > 0 && build.split(".").every((id) => IDENTIFIER.test(id)))
  ) {
    return null;
  }
  const dash = withoutBuild.indexOf("-");
  const preText = dash === -1 ? null : withoutBuild.slice(dash + 1);
  const coreText = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash);
  const parts = coreText.split(".");
  if (parts.length !== 3) return null;
  const major = parseCore(parts[0] ?? "");
  const minor = parseCore(parts[1] ?? "");
  const patch = parseCore(parts[2] ?? "");
  if (major === null || minor === null || patch === null) return null;
  let pre: string[] = [];
  if (preText !== null) {
    pre = preText.split(".");
    for (const id of pre) {
      if (!IDENTIFIER.test(id)) return null;
      // un identificator numeric nu are zerouri în față
      if (/^\d+$/.test(id) && !NUMERIC.test(id)) return null;
    }
  }
  return { major, minor, patch, pre, build: build ?? "" };
}

export function isValidSemver(input: string): boolean {
  return parseSemver(input) !== null;
}

function must(input: string): Semver {
  const parsed = parseSemver(input);
  if (!parsed) throw new Error(`Versiune invalidă: «${String(input).slice(0, 40)}»`);
  return parsed;
}

function cmp<T extends bigint | number>(a: T, b: T): -1 | 0 | 1 {
  return a < b ? -1 : a > b ? 1 : 0;
}

function comparePre(a: string[], b: string[]): -1 | 0 | 1 {
  // fără pre-lansare = mai mare decât orice pre-lansare
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    const x = a[i] as string;
    const y = b[i] as string;
    if (x === y) continue;
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) return cmp(BigInt(x), BigInt(y));
    // identificatorii numerici sunt mai mici decât cei alfanumerici
    if (xNumeric) return -1;
    if (yNumeric) return 1;
    return x < y ? -1 : 1;
  }
  return cmp(a.length, b.length);
}

/** -1, 0 sau 1; aruncă la o versiune invalidă (o comparare nu trebuie să dea un răspuns tăcut pe date greșite). */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const x = must(a);
  const y = must(b);
  return (
    cmp(x.major, y.major) ||
    cmp(x.minor, y.minor) ||
    cmp(x.patch, y.patch) ||
    comparePre(x.pre, y.pre)
  );
}

export type UpdateKind = "same" | "patch" | "minor" | "major" | "downgrade";

/**
 * Felul trecerii de la `current` la `candidate`: «downgrade» la orice scădere (inclusiv către o pre-lansare a aceleiași
 * versiuni), apoi după prima cifră care crește.
 */
export function classifyUpdate(current: string, candidate: string): UpdateKind {
  const order = compareSemver(current, candidate);
  if (order === 0) return "same";
  if (order === 1) return "downgrade";
  const from = must(current);
  const to = must(candidate);
  if (to.major !== from.major) return "major";
  if (to.minor !== from.minor) return "minor";
  return "patch";
}

/** Versiunea de core cerută de o extensie: `min` inclus, `max` exclus (opțional). */
export interface CoreRange {
  min: string;
  max?: string;
}

/** Fals și la o versiune sau un interval invalid (o extensie cu un interval greșit nu se încarcă). */
export function satisfiesCoreRange(version: string, range: CoreRange): boolean {
  try {
    if (compareSemver(version, range.min) < 0) return false;
    if (range.max !== undefined && compareSemver(version, range.max) >= 0) return false;
    return true;
  } catch {
    return false;
  }
}
