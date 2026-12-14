/**
 * Reguli pentru scripturile Bash ale pachetului (`install.sh`, `backup.sh`, `restore.sh`): se opresc la prima eroare,
 * iar secretele nu ajung în argumentele unui program (vizibile în `ps`) și nici pe ecran sau în jurnale.
 */
const SECRET_VARIABLE = /\$\{?[A-Za-z0-9_]*(PASSWORD|PAROLA|SECRET|APP_KEY|TOKEN)[A-Za-z0-9_]*/i;
/** Opțiuni care primesc parola pe linia de comandă. */
const PASSWORD_ARGUMENT =
  /(--requirepass|--password[ =]|redis-cli\s+[^|;]*\s-a\s|\bPGPASSWORD=\S+\s+\S)/;

/** Rândurile dintr-un heredoc (`<<EOF … EOF`) sunt text scris într-un fișier, nu argumente. */
function outsideHeredocs(text: string): Array<{ line: string; number: number }> {
  const out: Array<{ line: string; number: number }> = [];
  let end: string | null = null;
  text.split(/\r?\n/).forEach((line, index) => {
    if (end !== null) {
      if (line.trim() === end) end = null;
      return;
    }
    const start = /<<-?\s*["']?([A-Za-z_][A-Za-z0-9_]*)["']?/.exec(line);
    if (start) end = start[1] ?? null;
    out.push({ line, number: index + 1 });
  });
  return out;
}

export function shellScriptProblems(text: string): string[] {
  const problems: string[] = [];
  if (!text.startsWith("#!/usr/bin/env bash\n")) problems.push("lipsește «#!/usr/bin/env bash»");
  if (!/^set -euo pipefail$/m.test(text)) problems.push("lipsește «set -euo pipefail»");
  if (text.includes("\r")) problems.push("terminații de linie CRLF");

  for (const { line, number } of outsideHeredocs(text)) {
    const code = line.trim();
    if (code === "" || code.startsWith("#")) continue;
    if (/\bset\s+\+[a-z]*e/.test(code)) problems.push(`rândul ${number}: «set +e»`);
    if (/\bset\s+(-[a-z]*x|-o\s+xtrace)/.test(code)) problems.push(`rândul ${number}: «set -x»`);
    if (PASSWORD_ARGUMENT.test(code)) problems.push(`rândul ${number}: parolă în argumente`);
    if (!SECRET_VARIABLE.test(code)) continue;
    // Permise: atribuirea, un test `[[ … ]]` și scrierea cu `printf` (comandă internă) într-un fișier.
    const assignment =
      /^(export\s+|local\s+|readonly\s+)?[A-Za-z_][A-Za-z0-9_]*=("[^"]*"|'[^']*'|\$\([^)]*\)|[^\s;|&]*)$/;
    const condition = /^(if\s+|elif\s+|while\s+)?!?\s*\[\[?\s[^|;&]*\]\]?(\s*;\s*then|\s*;\s*do)?$/;
    const toFile = /^printf\s[^|]*>>?\s*"?\$?\{?[A-Za-z0-9_./-]+\}?"?$/;
    if (assignment.test(code) || condition.test(code) || toFile.test(code)) continue;
    problems.push(`rândul ${number}: secret într-o comandă sau afișat`);
  }
  return problems;
}
