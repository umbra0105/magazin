/**
 * Logica scriptului local `dev:neutrality` (Faza 18d, auditul de neutralitate, `docs/08` §6): caută în fișierele urmărite de git
 * termenii dintr-un fișier local (`local-data/neutralitate-termeni.txt`, un termen pe linie, ignorat de git) și raportează DOAR
 * `fișier:linie` și numărul termenului (poziția lui în fișier), niciodată termenul: rezultatul se poate lipi într-un raport fără să
 * scoată la iveală numele pe care îl caută.
 */
export interface ScanFile {
  path: string;
  content: string;
}

export interface TermHit {
  path: string;
  line: number;
  /** Poziția termenului în fișier, de la 1 (liniile goale și comentariile cu «#» nu se numără). */
  term: number;
}

/** Termenii: câte unul pe linie, fără spații la capete; liniile goale și cele cu «#» se ignoră. */
export function parseTerms(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

/** Fiecare potrivire (fără diferență de majuscule), cu linia ei; o linie cu mai mulți termeni dă mai multe rânduri. */
export function findTermHits(files: readonly ScanFile[], terms: readonly string[]): TermHit[] {
  const needles = terms.map((term) => term.toLowerCase());
  const hits: TermHit[] = [];
  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    lines.forEach((text, index) => {
      const lower = text.toLowerCase();
      needles.forEach((needle, termIndex) => {
        if (lower.includes(needle)) {
          hits.push({ path: file.path, line: index + 1, term: termIndex + 1 });
        }
      });
    });
  }
  return hits;
}

/** Rândurile raportului: `cale:linie #număr`. Nu conțin niciodată termenul. */
export function formatHits(hits: readonly TermHit[]): string[] {
  return hits.map((hit) => `${hit.path}:${hit.line} #${hit.term}`);
}
