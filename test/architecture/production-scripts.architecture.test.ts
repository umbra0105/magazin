/**
 * Scripturile pachetului (Faza 18b): `install.sh`, `backup.sh`, `restore.sh`. Regulile generale (set -euo pipefail, fără
 * parole în argumente, fără secrete afișate) le aplică `production-package.architecture.test.ts`; aici stau regulile lor și
 * comportamentul care se poate proba fără Docker (validarea domeniului, scrierea `.env`). Cu Docker, scripturile se
 * probează pe o stivă de probă (vezi docs/PROGRESS.md).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { read, root } from "../support/repo-files";

/** Git Bash pe Windows (`bash` din PATH poate fi lansatorul WSL), `bash` pe Linux și macOS. */
const BASH =
  process.platform === "win32"
    ? ["C:/Program Files/Git/bin/bash.exe", "C:/Program Files (x86)/Git/bin/bash.exe"].find(
        existsSync,
      )
    : "bash";

const BASE_BASH = BASH as string;
const run = (script: string, args: string[]) =>
  spawnSync(BASH as string, [join(root, script), ...args], {
    encoding: "utf8",
    cwd: root,
    timeout: 60_000,
  });

const SCRIPTS = [
  "scripts/install.sh",
  "scripts/backup.sh",
  "scripts/restore.sh",
  "scripts/update.sh",
  "scripts/release-pack.sh",
  "scripts/backup-daily.sh",
  "scripts/schedule-backups.sh",
  "scripts/prepare-server.sh",
];

describe("scripturile pachetului există și au ajutor", () => {
  it.each(SCRIPTS)("%s", (script) => {
    expect(existsSync(join(root, script)), script).toBe(true);
    expect(BASH, "bash").toBeDefined();
    const help = run(script, ["--help"]);
    expect(help.status, help.stderr).toBe(0);
    expect(help.stdout).toContain("Folosire:");
    const unknown = run(script, ["--nimic"]);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain("Opțiune necunoscută");
  });

  it("nicio comandă distructivă: fără `down -v`, fără ștergerea volumelor, fără prune", () => {
    for (const script of SCRIPTS) {
      expect(read(script), script).not.toMatch(
        /down\s+(-[a-z]*v|--volumes)|volume\s+(rm|prune)|system\s+prune|image\s+prune|builder\s+prune|docker\s+rm\b/,
      );
    }
  });
});

describe("install.sh: domeniul și APP_URL", () => {
  const check = (domain: string) => run("scripts/install.sh", ["--check-only", "--domain", domain]);

  it.each([
    "magazin.exemplu.ro",
    "shop.exemplu.co.uk",
    "a-b.exemplu.ro",
    "magazin.localhost:8443",
    "exemplu.ro:8443",
  ])("acceptă %s și arată APP_URL cu https:// și fără slash final", (domain) => {
    const result = check(domain);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`APP_URL=https://${domain}`);
  });

  it.each(["https://magazin.exemplu.ro", "http://magazin.exemplu.ro", "magazin.exemplu.ro/cale"])(
    "pentru «%s» spune explicit să scrii fără https:// și fără /",
    (domain) => {
      const result = check(domain);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("fără https:// și fără /");
    },
  );

  it.each([
    "https://magazin.exemplu.ro",
    "http://magazin.exemplu.ro",
    "magazin.exemplu.ro/",
    "magazin.exemplu.ro/cale",
    "Magazin.Exemplu.ro",
    "magazin",
    "127.0.0.1",
    "magazin exemplu.ro",
    "magazin.exemplu.ro:99999",
    "magazin.exemplu.ro:",
    "-magazin.exemplu.ro",
    "magazin..ro",
    "",
  ])("refuză «%s» cu un mesaj care spune ce să scrii", (domain) => {
    const result = check(domain);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/domeniu/i);
  });
});

describe("install.sh: secretele și fișierul .env", () => {
  const temp = mkdtempSync(join(tmpdir(), "ecom-env-"));
  const envFile = join(temp, "probe.env");
  const generate = (extra: string[] = []) =>
    run("scripts/install.sh", [
      "--write-env-only",
      "--domain",
      "magazin.exemplu.ro",
      "--email",
      "admin@exemplu.ro",
      "--env-file",
      envFile,
      ...extra,
    ]);

  it("scrie secretele generate local, cu permisiuni restrânse, fără să le afișeze", () => {
    rmSync(envFile, { force: true });
    const result = generate();
    expect(result.status, result.stderr).toBe(0);
    const env = Object.fromEntries(
      readFileSync(envFile, "utf8")
        .split("\n")
        .filter((line) => /^[A-Z_]+=/.test(line))
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
    );
    expect(env["APP_URL"]).toBe("https://magazin.exemplu.ro");
    expect(Buffer.from(env["APP_KEY"] ?? "", "base64")).toHaveLength(32);
    expect(env["POSTGRES_PASSWORD"]).toMatch(/^[0-9a-f]{48}$/);
    expect(env["REDIS_PASSWORD"]).toMatch(/^[0-9a-f]{48}$/);
    expect(env["POSTGRES_PASSWORD"]).not.toBe(env["REDIS_PASSWORD"]);
    expect(env["COMPOSE_PROFILES"]).toBe("caddy");
    expect(env["SITE_ADDRESS"]).toBe("magazin.exemplu.ro");
    expect(env["CADDY_GLOBAL_OPTIONS"]).toBe("email admin@exemplu.ro");
    const output = result.stdout + result.stderr;
    for (const secret of [env["APP_KEY"], env["POSTGRES_PASSWORD"], env["REDIS_PASSWORD"]]) {
      expect(output).not.toContain(secret);
    }
    if (process.platform !== "win32") expect(statSync(envFile).mode & 0o077).toBe(0);
  });

  it("generează codul de instalare (Faza 18c): în .env și afișat o singură dată", () => {
    const file = join(temp, "cod.env");
    const result = run("scripts/install.sh", [
      "--write-env-only",
      "--domain",
      "magazin.exemplu.ro",
      "--env-file",
      file,
    ]);
    expect(result.status, result.stderr).toBe(0);
    const code = /^INSTALL_CODE=(.*)$/m.exec(readFileSync(file, "utf8"))?.[1] ?? "";
    expect(code).toMatch(/^[0-9a-f]{48}$/);
    const output = result.stdout + result.stderr;
    expect(output.split(code)).toHaveLength(2);
    expect(output).toContain("pasul 1 al asistentului");
    expect(output).toContain("poți șterge linia");
    if (process.platform !== "win32") expect(statSync(file).mode & 0o077).toBe(0);
  });

  it("la instalarea completă codul apare după «Gata», nu la scrierea fișierului", () => {
    const source = read("scripts/install.sh");
    const done = source.indexOf('info "Gata.');
    expect(done).toBeGreaterThan(0);
    expect(source.lastIndexOf("show_install_code")).toBeGreaterThan(done);
    // doar cele două apeluri (scriere simplă și final) și definiția
    expect(source.match(/show_install_code/g)).toHaveLength(3);
    // codul nu se pune în argumente de comandă și nu se scrie în altă parte decât în .env
    expect(source).not.toMatch(/(compose|docker)[^\n]*INSTALL_CODE/);
  });

  it("nu suprascrie niciodată un .env existent (APP_KEY pierdută = credențiale ilizibile)", () => {
    const before = readFileSync(envFile, "utf8");
    const again = generate();
    expect(again.status).toBe(1);
    expect(again.stderr).toContain("există deja");
    expect(readFileSync(envFile, "utf8")).toBe(before);
  });

  it("fără Caddy (panou): profil gol, fără domeniu Caddy, secretele rămân generate", () => {
    const panel = join(temp, "panel.env");
    const result = run("scripts/install.sh", [
      "--write-env-only",
      "--no-caddy",
      "--domain",
      "magazin.exemplu.ro",
      "--env-file",
      panel,
    ]);
    expect(result.status, result.stderr).toBe(0);
    const text = readFileSync(panel, "utf8");
    expect(text).toMatch(/^COMPOSE_PROFILES=$/m);
    expect(text).toMatch(/^APP_KEY=\S{40,}$/m);
    rmSync(temp, { recursive: true, force: true });
  });

  it("--skip-build: folosește imaginile deja construite sau încărcate (pentru servere cu puțină memorie)", () => {
    const source = read("scripts/install.sh");
    expect(source).toMatch(/--skip-build\s+nu construiește/);
    expect(source).toMatch(
      /if \[ "\$SKIP_BUILD" -eq 0 \]; then\s+info "Construiesc imaginile[\s\S]*?compose build app\s+compose build worker\s+fi/,
    );
    // fără --skip-build, construirea rămâne una câte una (memorie)
    expect(source).toMatch(/SKIP_BUILD=0/);
  });

  it("instalarea setează auth.trustedProxyHops = 1; contul Owner se cere doar la --with-owner (altfel îl creează asistentul)", () => {
    const source = read("scripts/install.sh");
    expect(source).toMatch(/values \('auth\.trustedProxyHops', 'auth', '1'::jsonb/);
    expect(source).toMatch(/node \/app\/dist\/cli\/admin-create\.mjs/);
    expect(source).toMatch(/WITH_OWNER=0/);
    expect(source).toMatch(/--with-owner\) WITH_OWNER=1/);
    expect(source).toMatch(/if \[ "\$WITH_OWNER" -eq 1 \]; then\s+if \[ -t 0 \]/);
    expect(source).toContain("$APP_URL/install");
    expect(source).toMatch(/\[ -t 0 \]/);
    expect(source).toMatch(/openssl rand/);
    expect(source).toMatch(/umask 077/);
  });
});

describe("backup.sh și restore.sh", () => {
  it("suma de control se calculează cu sha256sum (sau shasum -a 256 pe macOS)", () => {
    expect(read("scripts/lib/package-common.sh")).toMatch(/sha256sum[\s\S]*shasum -a 256/);
  });

  it("backup.sh: baza și volumul de fișiere, arhiva verificată, APP_KEY păstrat SEPARAT de arhivă, cu avertisment", () => {
    const source = read("scripts/backup.sh");
    expect(source).toMatch(/pg_dump/);
    expect(source).toMatch(/pg_restore --list <"\$WORK\/db\.dump"/);
    expect(source).toMatch(/\/app\/storage/);
    expect(source).toMatch(/sha256_of/);
    expect(source).toMatch(/tar -tzf/);
    expect(source).toMatch(/app-key-/);
    expect(source).toMatch(/fără (el|această cheie|APP_KEY)/i);
    // cheia nu intră în arhivă: nu apare între fișierele puse în `tar`
    expect(source).not.toMatch(/tar [^\n]*APP_KEY/);
  });

  it("restore.sh: cere confirmare explicită, verifică arhiva, restaurează baza și fișierele, cu APP_KEY-ul salvat", () => {
    const source = read("scripts/restore.sh");
    expect(source).toMatch(/--yes/);
    expect(source).toMatch(/--archive/);
    expect(source).toMatch(/--app-key-file/);
    expect(source).toMatch(/sha256_of/);
    expect(source).toMatch(/pg_restore/);
    expect(source).toMatch(/dropdb|DROP DATABASE|createdb/);
    expect(source).toMatch(/tar -C \/app\/storage -xf/);
    // nu atinge triggerele sau constrângerile bazei: restaurarea creează baza din dump
    expect(source).not.toMatch(/disable trigger|session_replication_role|--disable-triggers/i);
  });

  /** O arhivă validă de probă și un docker FALS în PATH: orice apel către Docker ar fi vizibil și s-ar opri cu 99. */
  function restoreFixture() {
    const dir = mkdtempSync(join(tmpdir(), "ecom-restore-"));
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "docker"), "#!/usr/bin/env bash\necho DOCKER-APELAT >&2\nexit 99\n");
    chmodSync(join(bin, "docker"), 0o755);
    const parts = join(dir, "parts");
    mkdirSync(parts);
    writeFileSync(join(parts, "db.dump"), "x");
    writeFileSync(join(parts, "storage.tar"), "y");
    const sum = (file: string) =>
      createHash("sha256")
        .update(readFileSync(join(parts, file)))
        .digest("hex");
    writeFileSync(
      join(parts, "MANIFEST.txt"),
      "copie=ecom\ndb.dump.sha256=" +
        sum("db.dump") +
        "\nstorage.tar.sha256=" +
        sum("storage.tar") +
        "\n",
    );
    const archive = join(dir, "ecom-backup-test.tar.gz");
    const posix = (value: string): string => value.replaceAll("\\", "/");
    const packed = spawnSync(
      BASE_BASH,
      [
        "-c",
        'tar --force-local -C "$1" -czf "$2" db.dump storage.tar MANIFEST.txt',
        "_",
        posix(parts),
        posix(archive),
      ],
      { encoding: "utf8" },
    );
    expect(packed.status, packed.stderr).toBe(0);
    const keyFile = join(dir, "key.txt");
    writeFileSync(keyFile, Buffer.alloc(32, 7).toString("base64") + "\n");
    const envFile = join(dir, "probe.env");
    writeFileSync(envFile, "APP_KEY=veche\n");
    const restore = (args: string[]) =>
      spawnSync(
        BASE_BASH,
        [
          join(root, "scripts/restore.sh"),
          "--env-file",
          envFile,
          "--project",
          "ecom-test-fara-docker",
          ...args,
        ],
        {
          encoding: "utf8",
          cwd: root,
          env: {
            ...process.env,
            PATH: bin + (process.platform === "win32" ? ";" : ":") + (process.env["PATH"] ?? ""),
          },
          input: "",
        },
      );
    const untouched = () => expect(readFileSync(envFile, "utf8")).toBe("APP_KEY=veche\n");
    return { dir, archive, keyFile, restore, untouched };
  }

  it("fără --yes și fără terminal, restore.sh refuză înainte să atingă Docker", () => {
    const f = restoreFixture();
    const result = f.restore(["--archive", f.archive, "--app-key-file", f.keyFile]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--yes");
    expect(result.stderr).not.toContain("DOCKER-APELAT");
    f.untouched();
    rmSync(f.dir, { recursive: true, force: true });
  });

  it("o arhivă alterată (suma de control nu se potrivește) e refuzată înainte de orice modificare", () => {
    const f = restoreFixture();
    writeFileSync(f.archive + ".sha256", "0".repeat(64) + "  ecom-backup-test.tar.gz\n");
    const result = f.restore(["--archive", f.archive, "--app-key-file", f.keyFile, "--yes"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Suma de control");
    expect(result.stderr).not.toContain("DOCKER-APELAT");
    f.untouched();
    rmSync(f.dir, { recursive: true, force: true });
  });

  it("fără cheia APP_KEY (sau cu o cheie nevalidă), restaurarea nu pornește", () => {
    const f = restoreFixture();
    const missing = f.restore(["--archive", f.archive, "--yes"]);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("--app-key-file");
    writeFileSync(f.keyFile, "nu-e-o-cheie\n");
    const invalid = f.restore(["--archive", f.archive, "--app-key-file", f.keyFile, "--yes"]);
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).toContain("cheie APP_KEY validă");
    expect(invalid.stderr).not.toContain("DOCKER-APELAT");
    f.untouched();
    rmSync(f.dir, { recursive: true, force: true });
  });

  it("fără arhivă sau fără cheie, restore.sh refuză înainte de orice modificare", () => {
    const none = run("scripts/restore.sh", []);
    expect(none.status).toBe(1);
    expect(none.stderr).toMatch(/--archive/);
    const missing = run("scripts/restore.sh", [
      "--archive",
      "/nu/exista.tar.gz",
      "--app-key-file",
      "/nu/exista.txt",
      "--yes",
    ]);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(/nu există|nu am găsit/i);
  });
});

describe("ghidul de verificare numește comenzi care există în imagini", () => {
  it("în imagine stau comenzile compilate (`/app/dist/cli/*.mjs`), nu sursele din `packages/core/scripts`", () => {
    expect(read("docs/VERIFICARI.md")).not.toContain("/app/packages/core/scripts/");
  });
});

describe("proba de actualizare (dev-update-probe.sh) se poate urma cum scrie ghidul", () => {
  const probe = () => read("scripts/dev-update-probe.sh");

  it("numără comenzile din tabelul care există în bază", () => {
    expect(read("packages/db/prisma/schema.prisma")).toContain('@@map("customer_order")');
    expect(probe()).toContain("from customer_order");
    expect(probe()).not.toContain('\\"order\\"');
  });

  it("după `install`, adresa rămâne cea din ghid (http, portul 8080), nu https fără Caddy", () => {
    const install = /\n {2}install\)\n([\s\S]*?)\n {4};;/.exec(probe())?.[1] ?? "";
    const afterInstaller = install.slice(install.indexOf("scripts/install.sh"));
    expect(afterInstaller).toContain("APP_URL=http://magazin.localhost:8080");
    expect(afterInstaller).toContain("compose up -d");
  });

  it("migrarea de probă pică doar pe o bază cu date: build-ul imaginii aplică migrările pe o bază goală", () => {
    const sql = /printf -- '([^']*)' >"\$MIGRATION"/.exec(probe())?.[1] ?? "";
    expect(sql).toContain('IF EXISTS (SELECT 1 FROM "user")');
    expect(sql).toContain("RAISE EXCEPTION");
    expect(sql).not.toContain("SELECT 1/0");
  });
});
