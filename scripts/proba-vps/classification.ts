/**
 * `lista-pasi.txt`: fiecare pas din cele două liste primește exact o clasă. Rânduri:
 *   `@alias T|V <titlul secțiunii, exact>`   declară secțiunea
 *   `<poziții> A <probă>[+<probă>][~card]`   automat (poziții: `3`, `2-5`, `1,4`, `*` = toată secțiunea); cu `~card`,
 *                                            ce proba nu poate vedea (un email primit, aspectul) rămâne la proprietar
 *   `<poziții> M <card>`                     manual (al proprietarului)
 *   `<poziții> N <motiv>`                    nu se aplică pe server
 *   `<poziții> D <alias>[:<poziții>]`        dublura unui pas din altă secțiune (implicit aceleași poziții)
 */
import type { ListSource, ListStep } from "./lists";

export type StepClass =
  | { kind: "A"; probes: string[]; rest: string | null }
  | { kind: "M"; card: string }
  | { kind: "N"; reason: string };

export interface ClassifiedStep extends ListStep {
  /** `null` = pas nou, încă neclasificat: apare în raport ca sărit. */
  cls: StepClass | null;
  /** Cheia pasului pe care îl dublează, dacă e dublură. */
  duplicateOf: string | null;
}

export interface ListSection {
  alias: string;
  source: ListSource;
  title: string;
}

interface Rule {
  positions: number[] | "*";
  kind: "A" | "M" | "N" | "D";
  value: string;
  line: number;
}

export interface Classification {
  sections: ListSection[];
  rules: Map<string, Rule[]>;
}

export const stepKey = (source: ListSource, title: string, position: number): string =>
  `${source}|${title}|${position}`;

function positions(spec: string, line: number): number[] | "*" {
  if (spec === "*") return "*";
  return spec.split(",").flatMap((part) => {
    const match = /^([0-9]+)(?:-([0-9]+))?$/.exec(part);
    if (!match) throw new Error(`Rândul ${line}: poziție greșită «${part}»`);
    const from = Number(match[1]);
    const to = Number(match[2] ?? match[1]);
    if (to < from) throw new Error(`Rândul ${line}: interval invers «${part}»`);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
}

export function parseClassification(content: string): Classification {
  const sections: ListSection[] = [];
  const rules = new Map<string, Rule[]>();
  let current: string | null = null;
  content.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const text = raw.trim();
    if (text === "" || text.startsWith("#")) return;
    const section = /^@(\S+)\s+([TV])\s+(.+)$/.exec(text);
    if (section) {
      current = section[1] ?? "";
      if (rules.has(current)) throw new Error(`Rândul ${line}: alias repetat «${current}»`);
      sections.push({
        alias: current,
        source: section[2] as ListSource,
        title: (section[3] ?? "").trim(),
      });
      rules.set(current, []);
      return;
    }
    const rule = /^(\S+)\s+([AMND])\s+(\S+)$/.exec(text);
    if (!rule || current === null) throw new Error(`Rândul ${line}: nu îl înțeleg: ${text}`);
    rules.get(current)?.push({
      positions: positions(rule[1] ?? "", line),
      kind: rule[2] as Rule["kind"],
      value: rule[3] ?? "",
      line,
    });
  });
  return { sections, rules };
}

/** Regula care se aplică unei poziții; două reguli pe aceeași poziție sunt o greșeală în listă. */
function ruleAt(list: Classification, alias: string, position: number): Rule | null {
  const found = (list.rules.get(alias) ?? []).filter(
    (rule) => rule.positions === "*" || rule.positions.includes(position),
  );
  if (found.length > 1)
    throw new Error(
      `Poziția ${position} din «${alias}» are două reguli (rândul ${found[1]?.line})`,
    );
  return found[0] ?? null;
}

function resolve(
  list: Classification,
  alias: string,
  position: number,
  depth = 0,
): { cls: StepClass; duplicateOf: string | null } | null {
  const rule = ruleAt(list, alias, position);
  if (!rule) return null;
  if (rule.kind === "A") {
    const [probes = "", rest] = rule.value.split("~");
    return { cls: { kind: "A", probes: probes.split("+"), rest: rest ?? null }, duplicateOf: null };
  }
  if (rule.kind === "M") return { cls: { kind: "M", card: rule.value }, duplicateOf: null };
  if (rule.kind === "N") return { cls: { kind: "N", reason: rule.value }, duplicateOf: null };
  if (depth > 2) throw new Error(`Dubluri în lanț la «${alias}» (rândul ${rule.line})`);
  const [target = "", spec] = rule.value.split(":");
  const section = list.sections.find((item) => item.alias === target);
  if (!section) throw new Error(`Rândul ${rule.line}: secțiune necunoscută «${target}»`);
  let targetPosition = position;
  if (spec !== undefined) {
    const own = rule.positions === "*" ? [position] : rule.positions;
    const wanted = positions(spec, rule.line);
    if (wanted === "*") throw new Error(`Rândul ${rule.line}: «*» nu merge la dubluri`);
    // o singură țintă pentru mai mulți pași e permisă; altfel potrivirea e unu la unu
    if (wanted.length !== 1 && wanted.length !== own.length)
      throw new Error(`Rândul ${rule.line}: numărul de poziții nu se potrivește`);
    targetPosition = wanted.length === 1 ? (wanted[0] ?? 0) : (wanted[own.indexOf(position)] ?? 0);
  }
  const inner = resolve(list, target, targetPosition, depth + 1);
  if (!inner) throw new Error(`Rândul ${rule.line}: dublură spre un pas neclasificat`);
  return { cls: inner.cls, duplicateOf: stepKey(section.source, section.title, targetPosition) };
}

export function classify(steps: readonly ListStep[], list: Classification): ClassifiedStep[] {
  const byTitle = new Map(
    list.sections.map((section) => [`${section.source}|${section.title}`, section.alias]),
  );
  return steps.map((step) => {
    const alias = byTitle.get(`${step.source}|${step.section}`);
    const found = alias === undefined ? null : resolve(list, alias, step.position);
    return { ...step, cls: found?.cls ?? null, duplicateOf: found?.duplicateOf ?? null };
  });
}
