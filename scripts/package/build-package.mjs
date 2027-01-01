// Construiește pe calculatorul tău folderul de instalare al magazinului (fără cod sursă): imaginile Docker exportate,
// fișierele Compose și Caddy, scripturile de server, scripturile de dublu-clic pentru PC și instrucțiunile.
//
//   node scripts/package/build-package.mjs --name NUME-FOLDER [--out CALE] [--skip-build]
//
// Cere Docker pornit și, pe Windows, Git pentru Windows (pentru `bash`). Serverul nu construiește nimic: doar încarcă.
//
// Pachetul nou se face într-un folder temporar de lângă cel cerut; cel vechi se înlocuiește doar după o construire reușită,
// iar la eșec rămâne neatins.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { forbiddenInImage, forbiddenInPackage, workspaceSources } from "./verify-contents.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** Proiectul Compose sub care se construiesc imaginile pachetului (nu cel al unei instalări sau al dezvoltării). */
const IMAGE_PROJECT = "ecom-pachet";

/** O oprire cu mesaj: se aruncă, nu iese din proces, ca folderele temporare să fie șterse. */
class BuildError extends Error {}

function fail(message) {
  throw new BuildError(message);
}

function options(argv) {
  const result = { name: "website-magazin", out: null, skipBuild: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--name" && argv[i + 1]) result.name = argv[++i];
    else if (argv[i] === "--out" && argv[i + 1]) result.out = argv[++i];
    else if (argv[i] === "--skip-build") result.skipBuild = true;
    else
      fail(
        `opțiune necunoscută: ${argv[i]}. Folosire: --name NUME-FOLDER [--out CALE] [--skip-build]`,
      );
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/.test(result.name)) {
    fail("numele folderului: litere, cifre, punct, cratimă sau liniuță de subliniere.");
  }
  return result;
}

/** «website-ABC» → «ABC» (sufixul numelui, folosit în numele instrucțiunilor și al folderelor de copii de pe PC). */
export function suffixOf(name) {
  const dash = name.indexOf("-");
  return dash > 0 && dash < name.length - 1 ? name.slice(dash + 1) : name;
}

function bashPath() {
  if (process.platform !== "win32") return "bash";
  const found = [
    "C:/Program Files/Git/bin/bash.exe",
    "C:/Program Files (x86)/Git/bin/bash.exe",
  ].find((path) => existsSync(path));
  return found ?? fail("nu găsesc Git Bash. Instalează Git pentru Windows.");
}

function run(command, args, extra = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...extra });
  if (result.status !== 0) fail(`comanda a eșuat: ${command} ${args.join(" ")}`);
}

/** Fișierele de sub /app din imagine (o singură comandă în container). */
function imageFiles(image) {
  const result = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "--network",
      "none",
      "--entrypoint",
      "find",
      image,
      "/app",
      "-type",
      "f",
      "-o",
      "-type",
      "l",
    ],
    { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );
  if (result.status !== 0) fail(`nu pot lista fișierele imaginii ${image}: ${result.stderr}`);
  return result.stdout.split("\n").filter(Boolean);
}

function verifyImage(image) {
  const files = imageFiles(image);
  if (files.length < 100)
    fail(`imaginea ${image} are doar ${files.length} fișiere: lista nu pare completă.`);
  const bad = [
    ...forbiddenInImage(files).map((entry) => `${entry.path} (${entry.reason})`),
    ...workspaceSources(files).map((path) => `${path} (pachet al proiectului în node_modules)`),
  ];
  if (bad.length > 0) {
    fail(
      `în imaginea ${image} au ajuns fișiere care nu au voie:\n  ${bad.slice(0, 30).join("\n  ")}\n  (${bad.length} în total)`,
    );
  }
  console.log(
    `Imagine verificată: ${image} (${files.length} fișiere, nicio sursă, test sau .env).`,
  );
}

/** Un fișier text copiat cu sfârșituri de linie LF (scripturile cu CRLF nu rulează pe Linux). */
function copyLf(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, readFileSync(join(root, from), "utf8").replace(/\r\n/g, "\n"));
}

/** Pentru Windows: CRLF; `bom` pentru PowerShell 5.1 și Notepad, ca diacriticele să fie citite corect. */
function writeWindows(to, text, { bom }) {
  mkdirSync(dirname(to), { recursive: true });
  const body = text.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
  writeFileSync(to, (bom ? "\uFEFF" : "") + body, "utf8");
}

function sha256File(path) {
  return new Promise((done, reject) => {
    const hash = createHash("sha256");
    createReadStream(path)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => done(hash.digest("hex")))
      .on("error", reject);
  });
}

function listFiles(dir) {
  const result = [];
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else result.push(relative(dir, path).replaceAll("\\", "/"));
    }
  };
  walk(dir);
  return result.sort();
}

/** Șterge un folder făcut de acest script (instrucțiunile din el sunt doar pentru citire). */
function removeFolder(dir) {
  if (!existsSync(dir)) return;
  for (const file of listFiles(dir)) chmodSync(join(dir, file), 0o666);
  rmSync(dir, { recursive: true, force: true });
}

/** Pune folderul nou în locul celui vechi; dacă nu se poate, cel vechi rămâne (sau revine) cum era. */
export function replaceFolder(fresh, target) {
  if (!existsSync(fresh)) throw new Error(`folderul nou nu există: ${fresh}`);
  const old = join(dirname(target), `.${basename(target)}.vechi-${process.pid}-${Date.now()}`);
  const replacing = existsSync(target);
  if (replacing) renameSync(target, old);
  try {
    renameSync(fresh, target);
  } catch (error) {
    if (replacing) renameSync(old, target);
    throw error;
  }
  try {
    removeFolder(old);
  } catch {
    console.warn(`Atenție: folderul vechi a rămas în ${old}; îl poți șterge tu.`);
  }
}

async function main() {
  const { name, out, skipBuild } = options(process.argv.slice(2));
  const target = resolve(out ?? join(root, "local-data", "pachet", name));
  if (target === root || root.startsWith(target)) fail("folderul de ieșire nu poate fi depozitul.");
  // se înlocuiește doar un folder făcut tot de acest script
  if (
    existsSync(target) &&
    !existsSync(join(target, "server", "SUME.sha256")) &&
    readdirSync(target).length > 0
  ) {
    fail(
      `${target} există și nu pare un pachet făcut de acest script; alege alt --out sau golește-l tu.`,
    );
  }

  mkdirSync(dirname(target), { recursive: true });
  // lângă folderul cerut, deci pe același disc: înlocuirea e o simplă redenumire
  const staging = mkdtempSync(join(dirname(target), `.${basename(target)}.nou-`));
  process.once("SIGINT", () => {
    removeFolder(staging);
    process.exit(130);
  });
  let keep = false;
  try {
    const summary = await assemble({ name, skipBuild, folder: staging });
    try {
      replaceFolder(staging, target);
    } catch (error) {
      keep = true;
      fail(
        `pachetul nou e gata în ${staging}, dar nu pot înlocui ${target}. Închide ferestrele și programele ` +
          `care au deschis ceva din folderul vechi și construiește din nou. (${error.message})`,
      );
    }
    console.log(`\nPachet gata: ${target}`);
    console.log(summary);
  } finally {
    if (!keep) removeFolder(staging);
  }
}

/** Construiește imaginile și umple `folder` cu tot pachetul; întoarce rezumatul de afișat. */
async function assemble({ name, skipBuild, folder }) {
  const suffix = suffixOf(name);
  const bash = bashPath();
  const work = mkdtempSync(join(tmpdir(), "ecom-pachet-"));
  try {
    const compose = (...args) => [
      "compose",
      "-p",
      IMAGE_PROJECT,
      "-f",
      "docker/docker-compose.prod.yml",
      "--env-file",
      join(work, "build.env"),
      ...args,
    ];
    const env = { ...process.env, ECOM_IMAGE_PREFIX: IMAGE_PROJECT };
    if (!skipBuild) {
      // Compose cere toate variabilele chiar și la construire: valori de unică folosință, care nu ajung în imagini
      const secret = () => randomBytes(24).toString("hex");
      writeFileSync(
        join(work, "build.env"),
        [
          "APP_URL=https://pachet.invalid",
          `APP_KEY=${randomBytes(32).toString("base64")}`,
          `POSTGRES_PASSWORD=${secret()}`,
          `APP_DB_PASSWORD=${secret()}`,
          `REDIS_PASSWORD=${secret()}`,
          "SENTRY_DSN=",
          "",
        ].join("\n"),
      );
      // pe rând: două construiri deodată cer prea multă memorie
      run("docker", compose("build", "app"), { env });
      run("docker", compose("build", "worker"), { env });
    }
    for (const service of ["app", "worker"]) verifyImage(`${IMAGE_PROJECT}-${service}:current`);

    const images = join(folder, "server", "images");
    mkdirSync(images, { recursive: true });
    run(bash, [
      "scripts/release-pack.sh",
      "--project",
      IMAGE_PROJECT,
      "--out",
      images.replaceAll("\\", "/"),
    ]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  for (const script of [
    "install",
    "backup",
    "backup-daily",
    "drive",
    "schedule-backups",
    "restore",
    "update",
    "prepare-server",
    "lib/package-common",
    "lib/semver",
  ]) {
    copyLf(`scripts/${script}.sh`, join(folder, "server", "scripts", `${script}.sh`));
  }
  for (const file of ["docker-compose.prod.yml", "Caddyfile", "env.production.example"]) {
    copyLf(`docker/${file}`, join(folder, "server", "docker", file));
  }
  for (const file of ["CHANGELOG.md", "THIRD-PARTY-NOTICES.md"]) {
    copyLf(file, join(folder, "server", file));
  }

  const fill = (text) => text.replaceAll("{{NUME}}", name).replaceAll("{{SUFIX}}", suffix);
  const pc = "scripts/package/pc";
  for (const file of readdirSync(join(root, pc))) {
    const text = fill(readFileSync(join(root, pc, file), "utf8"));
    writeWindows(join(folder, "pc", file), text, {
      bom: file.endsWith(".ps1") || file.endsWith(".txt"),
    });
  }
  const instructions = join(folder, `instructiuni-${suffix}.txt`);
  writeWindows(
    instructions,
    fill(readFileSync(join(root, "docs/package/instructiuni.sablon.txt"), "utf8")),
    {
      bom: true,
    },
  );

  // sumele fișierelor de pe server, ca încărcarea să se poată verifica acolo cu `sha256sum -c SUME.sha256`
  const serverDir = join(folder, "server");
  const sums = [];
  for (const file of listFiles(serverDir)) {
    sums.push(`${await sha256File(join(serverDir, file))}  ${file}`);
  }
  writeFileSync(join(serverDir, "SUME.sha256"), `${sums.join("\n")}\n`);

  const files = listFiles(folder);
  const extra = forbiddenInPackage(files);
  if (extra.length > 0) fail(`în folder au ajuns fișiere neașteptate: ${extra.join(", ")}`);
  chmodSync(instructions, 0o444);

  const bytes = files.reduce((total, file) => total + statSync(join(folder, file)).size, 0);
  return `${files.length} fișiere, ${(bytes / 1024 / 1024).toFixed(0)} MB.`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(
      `Eroare: ${error instanceof BuildError ? error.message : (error.stack ?? error)}`,
    );
    process.exitCode = 1;
  }
}
