// Verifică ce ajunge în folderul de instalare și în imaginile livrate: fără surse TypeScript, fără teste, fără scripturi de
// dezvoltare, fără pagina de exemplu a componentelor, fără `.env` și fără date de probă. Folosit de build-package.mjs (care
// se oprește la prima abatere) și de testele de arhitectură (funcțiile sunt pure).

/** Fișierele din folderul de instalare: LISTĂ DE PERMISE, cu căi relative și «/». */
export const PACKAGE_FILES = [
  /^instructiuni-[A-Za-z0-9._-]+\.txt$/,
  /^pc\/(descarca-copia|restaureaza-copia)\.(cmd|ps1)$/,
  /^pc\/(comun\.ps1|server\.txt)$/,
  /^server\/scripts\/(install|backup|backup-daily|drive|schedule-backups|restore|update|prepare-server)\.sh$/,
  /^server\/scripts\/lib\/(package-common|semver)\.sh$/,
  /^server\/docker\/(docker-compose\.prod\.yml|Caddyfile|env\.production\.example)$/,
  /^server\/images\/ecom-release-[0-9A-Za-z.+-]+\.tar\.gz(\.sha256)?$/,
  /^server\/(CHANGELOG\.md|THIRD-PARTY-NOTICES\.md|SUME\.sha256)$/,
];

export function forbiddenInPackage(paths) {
  return paths.filter((path) => !PACKAGE_FILES.some((allowed) => allowed.test(path)));
}

/** Reguli pentru fișierele din imagini (căi absolute din container), în afara `node_modules`. */
const IMAGE_RULES = [
  ["sursă TypeScript", /\.(ts|tsx|mts|cts)$/, /\.d\.(ts|mts|cts)$/],
  // o hartă de surse poartă sursele întregi (`sourcesContent`)
  ["hartă de surse", /\.map$/],
  ["fișier de test", /\.(test|spec|e2e)\.[cm]?[jt]sx?$/],
  [
    "folder de teste",
    /(^|\/)(e2e|test|tests|__tests__|test-utils|test-results|playwright-report)\//,
  ],
  ["fișier de mediu", /(^|\/)\.env($|\.)/],
  ["date locale sau copii", /(^|\/)local-data\/|\.(sql\.gz|dump|bak)$/],
  ["pagină de exemplu a componentelor", /galerie-(componente|vitrina)/],
  ["script de dezvoltare", /(^|\/)(dev-[a-z0-9-]+)\.[cm]?js$|dev-flag/],
  ["unealtă de dezvoltare în depozit", /(^|\/)(\.git|\.github|\.husky|\.claude|docs)\//],
  ["instrucțiuni de agent", /(^|\/)(CLAUDE|AGENTS)\.md$/],
  ["date de probă", /\.(fixtures?)\.(json|ts|js)$|(^|\/)fixtures\//],
];

/**
 * Fișierele interzise dintr-o imagine. `paths` = toate fișierele de sub /app. `node_modules` e al bibliotecilor terțe și
 * nu se judecă după aceste reguli, cu o excepție: un `.env` rămâne interzis oriunde.
 */
export function forbiddenInImage(paths) {
  const found = [];
  for (const path of paths) {
    const inModules = path.includes("/node_modules/");
    for (const [reason, rule, except] of IMAGE_RULES) {
      if (inModules && reason !== "fișier de mediu") continue;
      if (!rule.test(path) || (except && except.test(path))) continue;
      // pachetele proiectului ajunse în node_modules se judecă la fel ca restul
      found.push({ path, reason });
      break;
    }
  }
  return found;
}

/** În `node_modules` nu au ce căuta pachetele proiectului (ar aduce sursele lor). */
export function workspaceSources(paths) {
  return paths.filter((path) => /\/node_modules\/@ecom\//.test(path));
}
