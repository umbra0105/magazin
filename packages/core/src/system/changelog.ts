/**
 * Citirea `CHANGELOG.md` (Faza 19): format simplu, o secțiune `## [versiune] - data` pe versiune. Textul rămâne text simplu
 * (ecranul îl afișează ca text, nu ca HTML).
 */
import { readFile } from "node:fs/promises";
import { compareSemver, isValidSemver } from "@ecom/config";

export interface ChangelogEntry {
  version: string;
  date: string;
  body: string;
}

export const CHANGELOG_ENTRY_LIMIT = 50;
const BODY_LIMIT = 3000;
const HEADING = /^##\s+\[?([^\]\s]+)\]?(?:\s*-\s*(.*))?$/;

export function parseChangelog(text: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = [];
  let current: { version: string; date: string; lines: string[] } | null = null;
  const close = () => {
    if (current && isValidSemver(current.version)) {
      entries.push({
        version: current.version,
        date: current.date,
        body: current.lines.join("\n").trim().slice(0, BODY_LIMIT),
      });
    }
    current = null;
  };
  for (const line of text.split(/\r?\n/)) {
    const heading = HEADING.exec(line);
    if (heading) {
      close();
      current = {
        version: heading[1] ?? "",
        date: (heading[2] ?? "").trim().slice(0, 40),
        lines: [],
      };
    } else if (current) {
      current.lines.push(line);
    }
  }
  close();
  return entries
    .sort((a, b) => compareSemver(b.version, a.version))
    .slice(0, CHANGELOG_ENTRY_LIMIT);
}

/** Primul fișier care există dintre candidați (rădăcina imaginii, apoi rădăcina depozitului în dezvoltare). */
export async function readChangelog(candidates: readonly string[]): Promise<ChangelogEntry[]> {
  for (const path of candidates) {
    try {
      return parseChangelog(await readFile(path, "utf8"));
    } catch {
      // încearcă următorul
    }
  }
  return [];
}
