/**
 * Cititorul celor două liste de verificări (`docs/VERIFICARI.md`, din depozit, și `local-data/verificari-toate-fazele.txt`,
 * fișierul local al proprietarului). Funcții pure: primesc textul, întorc pașii. Fiecare pas are o cheie stabilă:
 * sursa, secțiunea și poziția în secțiune (numerele din liste se repetă în interiorul unei secțiuni).
 */
export type ListSource = "T" | "V";

export interface ListStep {
  source: ListSource;
  section: string;
  /** Poziția în secțiune, de la 1. */
  position: number;
  /** Numărul scris în listă («3», «S2»), doar pentru afișare. */
  label: string;
  text: string;
}

const clean = (text: string): string => text.replace(/\s+/g, " ").trim();

interface Draft {
  section: string;
  label: string;
  text: string;
}

function number(source: ListSource, drafts: Draft[]): ListStep[] {
  const seen = new Map<string, number>();
  return drafts.map((draft) => {
    const position = (seen.get(draft.section) ?? 0) + 1;
    seen.set(draft.section, position);
    return { source, position, ...draft, text: clean(draft.text) };
  });
}

/** Lista local\u0103 (text simplu): secțiuni între linii de «=», pași «Pas N», «[ ] N.» sau «N.». */
export function parseLocalList(content: string): ListStep[] {
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  const drafts: Draft[] = [];
  let section = "ANTET";
  let current: Draft | null = null;
  const push = (): void => {
    if (current) drafts.push(current);
    current = null;
  };
  const start = (label: string, text: string): void => {
    push();
    current = { section, label, text };
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (/^=+$/.test(line) && /^=+$/.test(lines[index + 2] ?? "")) {
      push();
      section = clean(lines[index + 1] ?? "");
      index += 2;
      continue;
    }
    const titled = /^===\s*(.+?)\s*===$/.exec(line);
    if (titled) {
      push();
      section = clean(titled[1] ?? "");
      continue;
    }
    if (/^ADMIN NOU, partea/.test(line)) {
      push();
      section = clean(line);
      continue;
    }
    const step = /^Pas\s+([0-9]+[a-z]?)\b(.*)$/.exec(line);
    if (step) {
      start(step[1] ?? "", step[2] ?? "");
      continue;
    }
    const boxed = /^\[ ?\]\s+(S?[0-9]+[a-z]?)\.?\s+(.*)$/.exec(line);
    if (boxed) {
      start(boxed[1] ?? "", boxed[2] ?? "");
      continue;
    }
    if (/^\[ \]\s+\S/.test(line)) {
      start("•", line.slice(3));
      continue;
    }
    const numbered = /^\s{0,2}([0-9]+)[.)]\s+(.*)$/.exec(line);
    if (numbered) {
      start(numbered[1] ?? "", numbered[2] ?? "");
      continue;
    }
    const open = current as Draft | null;
    if (!open) continue;
    if (/\[ \] OK\s+\[ \] Problem/.test(line)) push();
    else if (line.trim() === "") {
      if (!/FAC:|AȘTEPT:/.test(open.text)) push();
    } else open.text += ` ${line}`;
  }
  push();
  return number("T", drafts);
}

/** `docs/VERIFICARI.md`: `##` = faza, `###` = grupa; pași în tabel («| 3 | …»), numerotați («3. …») sau bife. */
export function parseDocsList(content: string): ListStep[] {
  const drafts: Draft[] = [];
  let heading = "ANTET";
  let sub = "";
  let fenced = false;
  let current: Draft | null = null;
  const section = (): string => (sub ? `${heading} / ${sub}` : heading);
  const push = (): void => {
    if (current) drafts.push(current);
    current = null;
  };
  for (const line of content.split(/\r?\n/)) {
    const fence = /^\s*```/.test(line);
    if (fence || fenced) {
      if (fence) fenced = !fenced;
      const open = current as Draft | null;
      if (open) open.text += ` ${line}`;
      continue;
    }
    const major = /^##\s+(.*)$/.exec(line);
    const minor = /^#{3,4}\s+(.*)$/.exec(line);
    if (major) {
      push();
      heading = clean(major[1] ?? "");
      sub = "";
      continue;
    }
    if (minor) {
      push();
      sub = clean(minor[1] ?? "");
      continue;
    }
    const row = /^\|\s*([0-9]+[a-z]?|[A-Z][0-9]+)\s*\|(.*)$/.exec(line);
    if (row) {
      push();
      drafts.push({ section: section(), label: row[1] ?? "", text: row[2] ?? "" });
      continue;
    }
    const numbered = /^\s{0,3}([0-9]+)[.)]\s+(.*)$/.exec(line);
    const checkbox = /^-\s+\[[ x]\]\s+(.*)$/.exec(line);
    if (numbered || checkbox) {
      push();
      current = {
        section: section(),
        label: numbered ? (numbered[1] ?? "") : "•",
        text: numbered ? (numbered[2] ?? "") : (checkbox?.[1] ?? ""),
      };
      continue;
    }
    const open = current as Draft | null;
    if (!open) continue;
    if (line.trim() === "" || line.startsWith("|")) push();
    else open.text += ` ${line}`;
  }
  push();
  return number("V", drafts);
}
