/**
 * Instalarea oprită la mijloc (mini-faza `ghid-instalare`): `install.sh` rulat a doua oară continuă cu aceleași parole și
 * aceeași `APP_KEY`; unde nu se poate relua sigur, se oprește și spune ce faci. Docker și crontab sunt false.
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
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { BASH } from "../update/update-harness";
import { root } from "../support/repo-files";

const worlds: string[] = [];
afterAll(() => {
  for (const dir of worlds) rmSync(dir, { recursive: true, force: true });
});

const FAKE_DOCKER = `#!/usr/bin/env bash
echo "$*" >>"$FAKE_DIR/docker.log"
case "$1" in
  load) cat >/dev/null ;;
  volume) if [ -f "$FAKE_DIR/db-volume" ]; then exit 0; else exit 1; fi ;;
  compose)
    shift
    while [ $# -gt 0 ]; do
      case "$1" in -p | -f | --env-file) shift 2 ;; *) break ;; esac
    done
    case "$1" in
      up)
        touch "$FAKE_DIR/db-volume"
        if [ -f "$FAKE_DIR/fail-up" ]; then echo "eroare simulată" >&2; exit 1; fi
        ;;
      ps) printf 'app=healthy\\nworker=healthy\\npostgres=healthy\\nredis=healthy\\n' ;;
    esac
    ;;
esac
exit 0
`;
const FAKE_CRONTAB = `#!/usr/bin/env bash
file="$FAKE_DIR/crontab.txt"
if [ "$1" = "-l" ]; then [ -f "$file" ] || exit 1; cat "$file"; else cat >"$file"; fi
`;

const SECRETS = ["APP_KEY", "POSTGRES_PASSWORD", "APP_DB_PASSWORD", "REDIS_PASSWORD"] as const;

function world() {
  const dir = mkdtempSync(join(tmpdir(), "ecom-resume-"));
  worlds.push(dir);
  cpSync(join(root, "scripts"), join(dir, "scripts"), { recursive: true });
  mkdirSync(join(dir, "bin"));
  for (const [name, body] of Object.entries({ docker: FAKE_DOCKER, crontab: FAKE_CRONTAB })) {
    writeFileSync(join(dir, "bin", name), body);
    chmodSync(join(dir, "bin", name), 0o755);
  }
  const posix = dir.replaceAll("\\", "/");
  const env = join(dir, "docker/.env");
  const install = (args: string[] = ["--skip-build"], domain = "magazin.exemplu.ro") => {
    const command = `PATH="$(cd '${posix}/bin' && pwd):$PATH" exec bash '${posix}/scripts/install.sh' "$@"`;
    const result = spawnSync(BASH, ["-c", command, "bash", "--domain", domain, ...args], {
      encoding: "utf8",
      timeout: 90_000,
      env: { ...process.env, FAKE_DIR: posix },
    });
    return { ...result, output: result.stdout + result.stderr };
  };
  const value = (name: string) =>
    new RegExp(`^${name}=(.*)$`, "m").exec(readFileSync(env, "utf8"))?.[1] ?? "";
  const secrets = () => Object.fromEntries(SECRETS.map((name) => [name, value(name)]));
  const calls = () => {
    const log = join(dir, "docker.log");
    const text = existsSync(log) ? readFileSync(log, "utf8") : "";
    rmSync(log, { force: true });
    return text;
  };
  const flag = (name: string) => writeFileSync(join(dir, name), "");
  return { dir, env, install, value, secrets, calls, flag };
}

/** O arhivă de imagini validă (release.json, images.tar), ca cea din pachet. */
function releaseArchive(dir: string, version = "1.2.3"): string {
  const parts = join(dir, `release-${version}`);
  mkdirSync(parts);
  writeFileSync(join(parts, "images.tar"), "imagini");
  const sum = createHash("sha256").update("imagini").digest("hex");
  writeFileSync(
    join(parts, "release.json"),
    `{\n  "version": "${version}",\n  "imagesSha256": "${sum}"\n}\n`,
  );
  const archive = join(dir, `ecom-release-${version}.tar.gz`).replaceAll("\\", "/");
  const packed = spawnSync(
    BASH,
    [
      "-c",
      'tar --force-local -C "$1" -czf "$2" release.json images.tar',
      "_",
      parts.replaceAll("\\", "/"),
      archive,
    ],
    { encoding: "utf8" },
  );
  expect(packed.status, packed.stderr).toBe(0);
  return archive;
}

describe("install.sh reluat după o oprire", { timeout: 180_000 }, () => {
  it("o a doua rulare continuă cu aceleași parole și aceeași APP_KEY, fără să le afișeze", () => {
    const w = world();
    w.flag("fail-up");
    const first = w.install();
    expect(first.status).not.toBe(0);
    expect(first.output).toContain("rulează din nou aceeași comandă");
    const before = w.secrets();
    rmSync(join(w.dir, "fail-up"));

    const second = w.install();
    expect(second.status, second.output).toBe(0);
    expect(second.output).toContain("Gata. Magazinul: https://magazin.exemplu.ro");
    expect(w.secrets()).toEqual(before);
    for (const secret of Object.values(before)) {
      expect(first.output + second.output).not.toContain(secret);
    }
  });

  it("un domeniu scris greșit se corectează la a doua rulare, parolele rămân", () => {
    const w = world();
    expect(w.install(["--skip-build"], "magazim.exemplu.ro").status).toBe(0);
    const before = w.secrets();
    const fixed = w.install(["--skip-build"], "exemplu.ro");
    expect(fixed.status, fixed.output).toBe(0);
    expect(fixed.output).toContain("magazim.exemplu.ro");
    expect(w.value("APP_URL")).toBe("https://exemplu.ro");
    expect(w.value("SITE_ADDRESS")).toBe("exemplu.ro");
    expect(w.value("WWW_ADDRESS")).toBe("www.exemplu.ro");
    expect(w.secrets()).toEqual(before);
  });

  it("o instalare terminată, rulată din nou, nu schimbă versiunea, setarea proxy sau programarea", () => {
    const w = world();
    const archive = releaseArchive(w.dir);
    const first = w.install(["--images", archive]);
    expect(first.status, first.output).toBe(0);
    const firstCalls = w.calls();
    expect(firstCalls).toMatch(/^load$/m);
    expect(firstCalls).toContain("auth.trustedProxyHops");
    expect(existsSync(join(w.dir, "crontab.txt"))).toBe(true);
    writeFileSync(join(w.dir, "crontab.txt"), "");

    const again = w.install(["--images", archive]);
    expect(again.status, again.output).toBe(0);
    expect(again.output).toContain("update.sh");
    const againCalls = w.calls();
    expect(againCalls).not.toMatch(/^load$/m);
    expect(againCalls).not.toContain("auth.trustedProxyHops");
    expect(readFileSync(join(w.dir, "crontab.txt"), "utf8")).toBe("");
  });

  it("după o actualizare rămân două arhive în images/: o instalare terminată se poate rula din nou", () => {
    const w = world();
    mkdirSync(join(w.dir, "images"));
    cpSync(releaseArchive(w.dir, "1.2.3"), join(w.dir, "images/ecom-release-1.2.3.tar.gz"));
    const first = w.install([]);
    expect(first.status, first.output).toBe(0);
    cpSync(releaseArchive(w.dir, "1.10.0"), join(w.dir, "images/ecom-release-1.10.0.tar.gz"));
    w.calls();

    const again = w.install([]);
    expect(again.status, again.output).toBe(0);
    expect(w.calls()).not.toMatch(/^load$/m);
  });

  it("la prima instalare, două arhive opresc instalarea (nu aleg eu)", () => {
    const w = world();
    mkdirSync(join(w.dir, "images"));
    cpSync(releaseArchive(w.dir, "1.2.3"), join(w.dir, "images/ecom-release-1.2.3.tar.gz"));
    cpSync(releaseArchive(w.dir, "1.10.0"), join(w.dir, "images/ecom-release-1.10.0.tar.gz"));
    const result = w.install([]);
    expect(result.status).toBe(1);
    expect(result.output).toContain("mai multe arhive");
  });

  it("fără .env, dar cu baza existentă: se oprește, nu generează parole și spune ce faci", () => {
    const w = world();
    w.flag("db-volume");
    const result = w.install();
    expect(result.status).toBe(1);
    expect(result.output).toContain("ecom_postgres_data");
    expect(result.output).toContain("Instalarea nu se poate relua");
    expect(existsSync(w.env)).toBe(false);
  });

  it(".env fără APP_KEY, cu baza existentă: se oprește și nu atinge fișierul", () => {
    const w = world();
    expect(w.install().status).toBe(0);
    const broken = readFileSync(w.env, "utf8").replace(/^APP_KEY=.*$/m, "APP_KEY=");
    writeFileSync(w.env, broken);
    const result = w.install();
    expect(result.status).toBe(1);
    expect(result.output).toContain("APP_KEY");
    expect(result.output).toContain("Instalarea nu se poate relua");
    expect(readFileSync(w.env, "utf8")).toBe(broken);
  });

  it(".env incomplet, fără bază: completează doar ce lipsește", () => {
    const w = world();
    mkdirSync(join(w.dir, "docker"));
    writeFileSync(
      w.env,
      `APP_KEY=${Buffer.alloc(32, 7).toString("base64")}\nPOSTGRES_PASSWORD=abc123\n`,
    );
    const result = w.install();
    expect(result.status, result.output).toBe(0);
    expect(w.value("APP_KEY")).toBe(Buffer.alloc(32, 7).toString("base64"));
    expect(w.value("POSTGRES_PASSWORD")).toBe("abc123");
    expect(w.value("APP_DB_PASSWORD")).toMatch(/^[0-9a-f]{48}$/);
    expect(w.value("REDIS_PASSWORD")).toMatch(/^[0-9a-f]{48}$/);
    expect(w.value("INSTALL_CODE")).toMatch(/^[0-9a-f]{48}$/);
    expect(w.value("APP_URL")).toBe("https://magazin.exemplu.ro");
  });
});
