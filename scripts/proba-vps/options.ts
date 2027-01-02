/** Argumentele și fișierul local al probei (funcții pure, testate în `test/proba-vps/options.test.ts`). */
export const CONFIG_PATH = "local-data/proba-vps/config.env";
export const REPORT_DIR = "local-data/proba-vps";

export const USAGE = [
  "Folosire:",
  "  npm.cmd run proba:vps -- --init",
  "  npm.cmd run proba:vps -- --server https://domeniul-tău --instalare-de-proba",
  "",
  "«--instalare-de-proba» este confirmarea ta că magazinul de la acea adresă este de probă și că ai o copie de siguranță.",
].join("\n");

export const CONFIG_TEMPLATE = `# Datele pentru proba automată. Fișierul rămâne doar pe calculatorul tău (folderul local-data nu intră în Git).
# Scrie valorile după semnul «=», fără spații în jur.

# Adresa de email unde ajung toate emailurile probei (comanda, contul de client, mesajele).
EMAIL_PROBA=

# Contul de probă pentru administrare: îl creezi DUPĂ copia de siguranță, ca restaurarea să-l șteargă.
# Cu rolul «Admin» (nu contul proprietarului): «Setări» → «Utilizatori» → «Invită», apoi deschizi linkul primit pe email.
CONT_EMAIL=
CONT_PAROLA=

# Doar pentru o probă pe calculatorul tău, cu certificat local: DA. Pe serverul real lasă gol.
CERTIFICAT_LOCAL=
`;

export type Args =
  | { kind: "init" }
  | { kind: "run"; server: string; headed: boolean }
  | { kind: "error"; message: string };

export function parseArgs(argv: readonly string[]): Args {
  const rest = [...argv];
  let server: string | null = null;
  let confirmed = false;
  let headed = false;
  let init = false;
  while (rest.length > 0) {
    const flag = rest.shift();
    if (flag === "--init") init = true;
    else if (flag === "--instalare-de-proba") confirmed = true;
    else if (flag === "--cu-fereastra") headed = true;
    else if (flag === "--server") server = rest.shift() ?? "";
    else return { kind: "error", message: `Argument necunoscut: ${flag ?? ""}` };
  }
  if (init) return { kind: "init" };
  if (!server) return { kind: "error", message: "Lipsește adresa serverului (--server)." };
  if (!confirmed)
    return {
      kind: "error",
      message: "Lipsește confirmarea că instalarea este de probă (--instalare-de-proba).",
    };
  let url: URL;
  try {
    url = new URL(server);
  } catch {
    return { kind: "error", message: "Adresa serverului nu este o adresă web." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    return {
      kind: "error",
      message: "Adresa serverului trebuie să înceapă cu https:// sau http://.",
    };
  if (url.username || url.password)
    return { kind: "error", message: "Nu pune utilizator sau parolă în adresă." };
  return { kind: "run", server: url.origin, headed };
}

export interface ProbeConfig {
  probeEmail: string;
  accountEmail: string;
  password: string;
  ignoreTls: boolean;
}

export type ConfigResult = { ok: true; config: ProbeConfig } | { ok: false; problems: string[] };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseConfig(content: string): ConfigResult {
  const values = new Map<string, string>();
  for (const line of content.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const match = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const raw = match[2] ?? "";
    const quoted = /^"(.*)"$/.exec(raw) ?? /^'(.*)'$/.exec(raw);
    values.set(match[1] ?? "", quoted ? (quoted[1] ?? "") : raw);
  }
  const get = (key: string): string => values.get(key) ?? "";
  const problems: string[] = [];
  for (const key of ["EMAIL_PROBA", "CONT_EMAIL"]) {
    if (!get(key)) problems.push(`Completează ${key}.`);
    else if (!EMAIL.test(get(key))) problems.push(`${key} nu este o adresă de email.`);
  }
  if (!get("CONT_PAROLA")) problems.push("Completează CONT_PAROLA.");
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    config: {
      probeEmail: get("EMAIL_PROBA"),
      accountEmail: get("CONT_EMAIL"),
      password: get("CONT_PAROLA"),
      ignoreTls: get("CERTIFICAT_LOCAL").toUpperCase() === "DA",
    },
  };
}

/** Înlocuiește datele de conectare din orice text afișat sau scris în raport. */
export function redactor(secrets: readonly string[]): (text: string) => string {
  const patterns = secrets
    .filter((secret) => secret.length >= 3)
    .sort((a, b) => b.length - a.length)
    .map((secret) => new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"));
  return (text) => patterns.reduce((out, pattern) => out.replace(pattern, "«ascuns»"), text);
}
