/**
 * DOAR PENTRU DEZVOLTARE (Faza 18d): `npm.cmd run dev:neutrality` caută în fișierele urmărite de git termenii din
 * `local-data/neutralitate-termeni.txt` (un termen pe linie; fișierul îl creează utilizatorul și e ignorat de git) și afișează
 * doar `fișier:linie #număr`, niciodată termenul. Fără fișier, spune asta și nu face nimic altceva (verificările generice sunt în
 * testul de arhitectură `storefront-neutrality`). Citește doar acest fișier din `local-data/`. Numele `dev-*` îl ține în afara
 * imaginilor.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findTermHits, formatHits, parseTerms } from "./_dev-neutrality-scan";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const TERMS_FILE = `${root}local-data/neutralitate-termeni.txt`;
const TEXT_FILE =
  /\.(ts|tsx|mts|cts|js|mjs|cjs|json|md|css|yml|yaml|sh|ps1|sql|prisma|html|txt|env\.example)$/i;

if (!existsSync(TERMS_FILE)) {
  console.log(
    "Lipsește local-data/neutralitate-termeni.txt: nu caut termeni personali (rămân verificările generice).",
  );
  process.exit(0);
}

const terms = parseTerms(readFileSync(TERMS_FILE, "utf8"));
if (terms.length === 0) {
  console.log("Fișierul de termeni e gol: nu caut nimic.");
  process.exit(0);
}

const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, maxBuffer: 64 * 1024 * 1024 })
  .toString("utf8")
  .split("\0")
  .filter((path) => path !== "" && TEXT_FILE.test(path) && !path.startsWith("local-data/"));

const files = tracked.flatMap((path) => {
  try {
    return [{ path, content: readFileSync(`${root}${path}`, "utf8") }];
  } catch {
    return [];
  }
});

const lines = formatHits(findTermHits(files, terms));
console.log(
  `${terms.length} termeni, ${files.length} fișiere urmărite, ${lines.length} potriviri.`,
);
for (const line of lines) console.log(line);
process.exit(lines.length === 0 ? 0 : 1);
