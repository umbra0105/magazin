/**
 * Harness pentru testele scripturilor de actualizare (Faza 19): o «lume» într-un folder temporar, cu o COPIE a folderului `scripts/`
 * (ca un mutant al lui update.sh să se poată rula), un docker FALS și un `df` FALS în PATH. Nu rulează Docker real și nu atinge
 * depozitul. Fiecare scenariu întoarce AFIRMAȚII (nume → adevărat/fals): testele normale cer că toate sunt adevărate, iar mutanții
 * (o linie de siguranță scoasă) cer că cel puțin una devine falsă.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { root } from "../support/repo-files";

export const BASH = (
  process.platform === "win32"
    ? ["C:/Program Files/Git/bin/bash.exe", "C:/Program Files (x86)/Git/bin/bash.exe"].find(
        existsSync,
      )
    : "bash"
) as string;

const posix = (value: string): string => value.replaceAll("\\", "/");

export interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
  output: string;
}

export interface World {
  dir: string;
  scripts: string;
  envFile: string;
  extensionsDir: string;
  backupDir: string;
  keyDir: string;
  fakeDir: string;
  /** Scrie un script (de exemplu un mutant) în copia lui `scripts/`. */
  setScript(name: string, text: string): void;
  readScript(name: string): string;
  /** Scrie un fișier în rădăcina lumii (de exemplu packages/config/src/version.ts). */
  write(relative: string, text: string): void;
  archive(version: string, options?: ArchiveOptions): string;
  run(script: string, args: string[], env?: Record<string, string>): RunResult;
  update(args: string[], env?: Record<string, string>): RunResult;
  calls(): string[];
  state(name: string): string;
  setState(name: string, value: string): void;
  tag(image: string): string | null;
  records(): string[];
  /** Jurnalul scris de update.sh (autoritar: la o întrerupere, stdout-ul procesului poate rămâne trunchiat pe Windows). */
  logText(): string;
  hashes(): { env: string; extensions: string };
  cleanup(): void;
}

export interface ArchiveOptions {
  /** Se strică suma de control din release.json. */
  corruptImages?: boolean;
  /** Un fișier în plus în arhivă. */
  extraFile?: boolean;
  /** Fără CHANGELOG.md în arhivă. */
  noChangelog?: boolean;
  /** Se strică arhiva însăși (octeți tăiați), cu suma de control a celei bune. */
  truncate?: boolean;
  /** `.sha256` greșit lângă arhivă. */
  wrongSidecar?: boolean;
}

const sha = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

function hashTree(path: string): string {
  if (!existsSync(path)) return "absent";
  const hash = createHash("sha256");
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      if (readdirSyncSafe(full)) {
        hash.update(`d:${name}\n`);
        walk(full);
      } else {
        hash.update(`f:${name}:${sha(readFileSync(full))}\n`);
      }
    }
  };
  walk(path);
  return hash.digest("hex");
}

function readdirSyncSafe(path: string): boolean {
  try {
    readdirSync(path);
    return true;
  } catch {
    return false;
  }
}

export const PROJECT = "ecomtest";
export const OLD = "0.1.0";

export function makeWorld(): World {
  const dir = mkdtempSync(join(tmpdir(), "ecom-update-"));
  const scripts = join(dir, "scripts");
  cpSync(join(root, "scripts"), scripts, { recursive: true });
  for (const name of ["update.sh", "backup.sh", "restore.sh", "release-pack.sh"]) {
    // fișierele sunt copiate cu LF; Git pe Windows poate pune CRLF la extragere: scripturile bash nu le suportă
    const path = join(scripts, name);
    writeFileSync(path, readFileSync(path, "utf8").replaceAll("\r\n", "\n"));
  }
  for (const name of ["package-common.sh", "semver.sh"]) {
    const path = join(scripts, "lib", name);
    writeFileSync(path, readFileSync(path, "utf8").replaceAll("\r\n", "\n"));
  }
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const fake = readFileSync(join(root, "test/update/fake-docker.sh"), "utf8").replaceAll(
    "\r\n",
    "\n",
  );
  writeFileSync(join(bin, "docker"), fake);
  writeFileSync(
    join(bin, "df"),
    readFileSync(join(root, "test/update/df"), "utf8").replaceAll("\r\n", "\n"),
  );
  chmodSync(join(bin, "docker"), 0o755);
  chmodSync(join(bin, "df"), 0o755);

  const fakeDir = join(dir, "fake");
  mkdirSync(join(fakeDir, "tags"), { recursive: true });
  const envFile = join(dir, "probe.env");
  writeFileSync(
    envFile,
    `APP_URL=https://magazin.exemplu.ro\nAPP_KEY=${Buffer.alloc(32, 9).toString("base64")}\nPOSTGRES_PASSWORD=a\nREDIS_PASSWORD=b\n`,
  );
  const extensionsDir = join(dir, "extensions");
  mkdirSync(join(extensionsDir, "salut"), { recursive: true });
  writeFileSync(join(extensionsDir, "salut", "extension.json"), '{"name":"salut"}\n');
  writeFileSync(join(extensionsDir, "salut", "index.mjs"), "export default () => {};\n");
  const backupDir = join(dir, "backups");
  const keyDir = join(dir, "chei");

  const world: World = {
    dir,
    scripts,
    envFile,
    extensionsDir,
    backupDir,
    keyDir,
    fakeDir,
    setScript: (name, text) => writeFileSync(join(scripts, name), text),
    readScript: (name) => readFileSync(join(scripts, name), "utf8"),
    write: (relative, text) => {
      const path = join(dir, relative);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, text);
    },
    state: (name) =>
      existsSync(join(fakeDir, name)) ? readFileSync(join(fakeDir, name), "utf8") : "",
    setState: (name, value) => writeFileSync(join(fakeDir, name), value),
    tag: (image) => {
      const file = join(fakeDir, "tags", image.replace(/[:/]/g, "_"));
      return existsSync(file) ? readFileSync(file, "utf8") : null;
    },
    calls: () => world.state("calls.log").split("\n").filter(Boolean),
    records: () => world.state("records.log").split("\n").filter(Boolean),
    logText: () =>
      existsSync(backupDir)
        ? readdirSync(backupDir)
            .filter((name) => name.startsWith("update-") && name.endsWith(".log"))
            .sort()
            .map((name) => readFileSync(join(backupDir, name), "utf8"))
            .join("\n")
        : "",
    hashes: () => ({ env: sha(readFileSync(envFile)), extensions: hashTree(extensionsDir) }),
    archive: (version, options = {}) => {
      const parts = join(dir, `parts-${version}`);
      rmSync(parts, { recursive: true, force: true });
      mkdirSync(parts);
      const images = `ecom-app:${version}=${version}\necom-worker:${version}=${version}\n`;
      writeFileSync(join(parts, "images.tar"), images);
      const imagesSha = options.corruptImages ? "0".repeat(64) : sha(images);
      const release = [
        "{",
        '  "format": 1,',
        `  "version": "${version}",`,
        '  "createdAt": "2026-12-17T10:00:00Z",',
        `  "appImage": "ecom-app:${version}",`,
        `  "workerImage": "ecom-worker:${version}",`,
        '  "notes": "Notă de probă",',
        `  "imagesSha256": "${imagesSha}"`,
        "}",
        "",
      ].join("\n");
      writeFileSync(join(parts, "release.json"), release);
      writeFileSync(
        join(parts, "SHA256SUMS"),
        `${sha(images)}  images.tar\n${sha(release)}  release.json\n`,
      );
      const names = ["release.json", "images.tar", "SHA256SUMS"];
      if (!options.noChangelog) {
        writeFileSync(
          join(parts, "CHANGELOG.md"),
          `# Jurnal\n\n## [${version}] - 2027-01-01\n\n- Schimbare de probă ${version}.\n\n## [0.0.1] - 2026-01-01\n\n- Veche.\n`,
        );
        names.push("CHANGELOG.md");
      }
      if (options.extraFile) {
        writeFileSync(join(parts, "evil.sh"), "echo evil\n");
        names.push("evil.sh");
      }
      const archive = join(dir, `ecom-release-${version}.tar.gz`);
      const packed = spawnSync(
        BASH,
        [
          "-c",
          'tar --force-local -C "$1" -czf "$2" "${@:3}"',
          "_",
          posix(parts),
          posix(archive),
          ...names,
        ],
        { encoding: "utf8" },
      );
      if (packed.status !== 0) throw new Error(`tar: ${packed.stderr}`);
      const good = readFileSync(archive);
      writeFileSync(`${archive}.sha256`, `${sha(good)}  ecom-release-${version}.tar.gz\n`);
      if (options.truncate) writeFileSync(archive, good.subarray(0, Math.floor(good.length / 2)));
      if (options.wrongSidecar) {
        writeFileSync(`${archive}.sha256`, `${"0".repeat(64)}  ecom-release-${version}.tar.gz\n`);
      }
      return posix(archive);
    },
    run: (script, args, env = {}) => {
      // `bin` trece în fața lui /usr/bin (Git Bash pe Windows îl pune primul): ca `df` fals să se vadă
      const result = spawnSync(
        BASH,
        [
          "-c",
          'export PATH="$(cygpath -u "$1" 2>/dev/null || printf %s "$1"):$PATH"; shift; exec "$BASH" "$@"',
          "_",
          posix(bin),
          posix(join(scripts, script)),
          ...args,
        ],
        {
          encoding: "utf8",
          cwd: dir,
          timeout: 120_000,
          input: "",
          env: {
            ...process.env,
            PATH: `${bin}${process.platform === "win32" ? ";" : ":"}${process.env["PATH"] ?? ""}`,
            FAKE_DIR: posix(fakeDir),
            ECOM_EXTENSIONS_DIR: posix(extensionsDir),
            ECOM_UPDATE_POLL: "1",
            ...env,
          },
        },
      );
      return {
        status: result.status,
        stdout: result.stdout,
        stderr: result.stderr,
        output: `${result.stdout}\n${result.stderr}`,
      };
    },
    update: (args, env = {}) =>
      world.run(
        "update.sh",
        [
          "--project",
          PROJECT,
          "--env-file",
          posix(envFile),
          "--backup-dir",
          posix(backupDir),
          "--key-dir",
          posix(keyDir),
          "--health-timeout",
          "1",
          ...args,
        ],
        env,
      ),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };

  // starea de pornire: versiunea veche rulează, cu 7 comenzi în bază
  world.setState("original_version", OLD);
  world.setState("running_app", OLD);
  world.setState("db_version", OLD);
  world.setState("orders", "7");
  for (const image of [`${PROJECT}-app:current`, `${PROJECT}-worker:current`]) {
    writeFileSync(join(fakeDir, "tags", image.replace(/[:/]/g, "_")), OLD);
  }
  return world;
}

/** Ce comenzi de modificare a făcut scriptul (docker fals), în ordine. */
export function mutatingCalls(world: World): string[] {
  return world
    .calls()
    .filter(
      (call) =>
        /^compose (stop|up|run|rm|build)\b/.test(call) ||
        /^compose exec .*pg_dump/.test(call) ||
        /^docker (load|tag)\b/.test(call),
    );
}

export const indexOfCall = (calls: string[], pattern: RegExp, from = 0): number =>
  calls.findIndex((call, index) => index >= from && pattern.test(call));
