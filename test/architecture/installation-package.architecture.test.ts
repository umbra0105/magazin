/**
 * Pachetul de instalare (Faza 21): ce are voie să conțină folderul și imaginile, copia zilnică și programarea ei, pregătirea
 * serverului și ce face `install.sh` din pachet. Fără Docker și fără rețea: scripturile se rulează pe «lumi» de probă.
 */
import { spawnSync } from "node:child_process";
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
import { afterAll, describe, expect, it } from "vitest";
import {
  forbiddenInImage,
  forbiddenInPackage,
  workspaceSources,
} from "../../scripts/package/verify-contents.mjs";
import { suffixOf } from "../../scripts/package/build-package.mjs";
import { BASH } from "../update/update-harness";
import { read, root } from "../support/repo-files";

const worlds: string[] = [];
afterAll(() => {
  for (const dir of worlds) rmSync(dir, { recursive: true, force: true });
});

/** O copie a lui `scripts/` într-un folder temporar, cu programe false într-un `bin` pus primul în PATH. */
function world(fakes: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ecom-pachet-test-"));
  worlds.push(dir);
  cpSync(join(root, "scripts"), join(dir, "scripts"), { recursive: true });
  mkdirSync(join(dir, "bin"));
  for (const [name, body] of Object.entries(fakes)) {
    writeFileSync(join(dir, "bin", name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(dir, "bin", name), 0o755);
  }
  const run = (script: string, args: string[] = []) => {
    const posix = dir.replaceAll("\\", "/");
    // PATH se pune din interiorul bash: pe Windows variabila moștenită are altă formă
    const command = `PATH="$(cd '${posix}/bin' && pwd):$PATH" exec bash '${posix}/scripts/${script}' "$@"`;
    return spawnSync(BASH, ["-c", command, "bash", ...args], {
      encoding: "utf8",
      timeout: 60_000,
      env: { ...process.env, FAKE_DIR: posix },
    });
  };
  return { dir, run };
}

// scripturile pornesc multe procese; pe Windows (Git Bash) durează câteva secunde
describe("construirea imaginii cere cât mai puțină memorie", () => {
  it("fără cache de compilare, pe cel mult 2 nuclee, doar la construirea imaginii", () => {
    const dockerfile = read("Dockerfile");
    expect(dockerfile).toMatch(/NEXT_BUILD_LOW_MEMORY=1/);
    expect(dockerfile).toMatch(/^ARG NEXT_BUILD_CPUS=1$/m);
    expect(dockerfile).toMatch(/^ARG BUILD_HEAP_MB=2560$/m);
    expect(read("apps/web/next.config.ts")).toMatch(
      /NEXT_BUILD_LOW_MEMORY[\s\S]{0,200}config\.cache = false/,
    );
    expect(read("scripts/image-build.sh")).toMatch(/taskset -c 0,1/);
  });
});

describe("copia zilnică (backup-daily.sh)", { timeout: 60_000 }, () => {
  // un backup.sh fals: scrie o arhivă cu marca de timp din $STAMP, ca adevăratul (arhivă, sumă, cheie separată)
  const fakeBackup = `#!/usr/bin/env bash
set -euo pipefail
while [ $# -gt 0 ]; do
  case "$1" in
    --out) out="$2"; shift 2 ;;
    --key-out) keys="$2"; shift 2 ;;
    *) shift ;;
  esac
done
if [ -n "\${FAKE_BACKUP_FAILS:-}" ]; then echo "eșec simulat" >&2; exit 1; fi
mkdir -p "$out" "$keys"
: >"$out/ecom-backup-$STAMP.tar.gz"
: >"$out/ecom-backup-$STAMP.tar.gz.sha256"
: >"$keys/app-key-$STAMP.txt"
echo "ARHIVA=$out/ecom-backup-$STAMP.tar.gz"
`;

  function daily(existing: number, env: Record<string, string>, args: string[] = []) {
    const w = world();
    writeFileSync(join(w.dir, "scripts/backup.sh"), fakeBackup);
    const out = join(w.dir, "backups/zilnice");
    mkdirSync(join(out, "chei"), { recursive: true });
    for (let day = 1; day <= existing; day++) {
      const stamp = `2001010${day}-031700`;
      writeFileSync(join(out, `ecom-backup-${stamp}.tar.gz`), "");
      writeFileSync(join(out, `ecom-backup-${stamp}.tar.gz.sha256`), "");
      writeFileSync(join(out, "chei", `app-key-${stamp}.txt`), "");
    }
    writeFileSync(join(out, "altceva.txt"), "rămâne");
    const saved = { ...process.env };
    Object.assign(process.env, env);
    const result = w.run("backup-daily.sh", args);
    process.env = saved;
    const stamps = (folder: string, pattern: RegExp) =>
      readdirSync(folder)
        .map((name) => pattern.exec(name)?.[1])
        .filter((value): value is string => value !== undefined)
        .sort();
    return {
      result,
      out,
      archives: stamps(out, /^ecom-backup-(.+)\.tar\.gz$/),
      sums: stamps(out, /^ecom-backup-(.+)\.tar\.gz\.sha256$/),
      keys: stamps(join(out, "chei"), /^app-key-(.+)\.txt$/),
    };
  }

  it("păstrează ultimele 3, cu sumele și cheile lor, și nu atinge alte fișiere", () => {
    const { result, out, archives, sums, keys } = daily(8, { STAMP: "20010109-031700" });
    expect(result.status, result.stderr).toBe(0);
    const expected = [7, 8, 9].map((day) => `2001010${day}-031700`);
    expect(archives).toEqual(expected);
    expect(sums).toEqual(expected);
    expect(keys).toEqual(expected);
    expect(existsSync(join(out, "altceva.txt"))).toBe(true);
  });

  it("o instalare existentă (linia ei din crontab nu are --keep) trece singură la 3 după actualizare", () => {
    // 7 copii adunate de versiunea veche; linia veche din crontab pornește același script, doar cu aceste opțiuni
    const { result, archives, sums, keys } = daily(7, { STAMP: "20010108-031700" }, [
      "--scheduled",
      "--project",
      "ecom",
    ]);
    expect(result.status, result.stderr).toBe(0);
    const expected = [6, 7, 8].map((day) => `2001010${day}-031700`);
    expect(archives).toEqual(expected);
    expect(sums).toEqual(expected);
    expect(keys).toEqual(expected);
  });

  it("dacă copia nouă eșuează, nu șterge nimic", () => {
    const { result, archives } = daily(8, {
      STAMP: "20010109-031700",
      FAKE_BACKUP_FAILS: "1",
    });
    expect(result.status).not.toBe(0);
    expect(archives).toHaveLength(8);
  });

  it("--keep schimbă numărul; o valoare greșită e refuzată fără să șteargă", () => {
    expect(daily(3, { STAMP: "20010109-031700" }, ["--keep", "2"]).archives).toEqual([
      "20010103-031700",
      "20010109-031700",
    ]);
    const refused = daily(3, { STAMP: "20010109-031700" }, ["--keep", "0"]);
    expect(refused.result.status).toBe(1);
    expect(refused.archives).toHaveLength(3);
  });
});

describe("programarea copiei (schedule-backups.sh)", { timeout: 60_000 }, () => {
  // un crontab fals, păstrat într-un fișier
  const crontab = `file="$FAKE_DIR/crontab.txt"
if [ "$1" = "-l" ]; then [ -f "$file" ] || exit 1; cat "$file"; else cat >"$file"; fi`;

  it("se poate rula de mai multe ori: o singură linie pentru proiect, restul crontab-ului rămâne", () => {
    // «docker» fals: programarea nu are voie să atingă un Docker real
    const w = world({ crontab, docker: "exit 99" });
    const file = join(w.dir, "crontab.txt");
    writeFileSync(file, "0 1 * * * /usr/bin/altceva\n");
    for (const time of ["03:17", "04:30", "04:30"]) {
      const result = w.run("schedule-backups.sh", ["--time", time]);
      expect(result.status, result.stderr).toBe(0);
    }
    const lines = readFileSync(file, "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("0 1 * * * /usr/bin/altceva");
    expect(lines[1]).toMatch(
      /^30 04 \* \* \* bash '.*\/scripts\/backup-daily\.sh' --scheduled --project 'ecom' --env-file '.*' >>'.*jurnal\.log' 2>&1 # ecom-backup-zilnic ecom$/,
    );
    expect(w.run("schedule-backups.sh", ["--remove"]).status).toBe(0);
    expect(readFileSync(file, "utf8").trim()).toBe("0 1 * * * /usr/bin/altceva");
  });

  it("merge și când nu există încă un crontab; o oră greșită e refuzată", () => {
    const w = world({ crontab, docker: "exit 99" });
    expect(w.run("schedule-backups.sh", ["--time", "25:00"]).status).toBe(1);
    expect(existsSync(join(w.dir, "crontab.txt"))).toBe(false);
    expect(w.run("schedule-backups.sh").status).toBe(0);
    expect(readFileSync(join(w.dir, "crontab.txt"), "utf8")).toMatch(/^17 03 \* \* \* /);
  });
});

describe("install.sh din pachet", { timeout: 60_000 }, () => {
  it("creează folderul părinte al fișierului .env și generează parola utilizatorului aplicației", () => {
    const w = world();
    const env = join(w.dir, "nou/adanc/.env").replaceAll("\\", "/");
    const result = w.run("install.sh", [
      "--write-env-only",
      "--domain",
      "magazin.exemplu.ro",
      "--env-file",
      env,
    ]);
    expect(result.status, result.stderr).toBe(0);
    const text = readFileSync(env, "utf8");
    const value = (name: string) => new RegExp(`^${name}=(.*)$`, "m").exec(text)?.[1] ?? "";
    expect(value("APP_DB_PASSWORD")).toMatch(/^[0-9a-f]{48}$/);
    expect(value("APP_DB_PASSWORD")).not.toBe(value("POSTGRES_PASSWORD"));
    expect(result.stdout + result.stderr).not.toContain(value("APP_DB_PASSWORD"));
  });

  it("fără imagini și fără cod sursă se oprește ÎNAINTE să scrie .env", () => {
    const w = world();
    const env = join(w.dir, "docker/.env");
    const result = w.run("install.sh", ["--domain", "magazin.exemplu.ro"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Nu găsesc imaginile");
    expect(existsSync(env)).toBe(false);
  });

  it("încarcă imaginile din arhivă doar după ce suma de control se potrivește", () => {
    const common = read("scripts/lib/package-common.sh");
    const load = common.slice(common.indexOf("load_release() {"));
    expect(load.indexOf("sha256_of")).toBeLessThan(load.indexOf("docker load"));
    expect(load).toMatch(/imagesSha256/);
  });

  it("Git Bash pe Windows nu rescrie căile din container", () => {
    const common = read("scripts/lib/package-common.sh");
    expect(common).toMatch(/^export MSYS_NO_PATHCONV=1$/m);
    expect(common).toMatch(/cygpath -m/);
  });
});

describe("baza de date și portul ei", () => {
  const compose = read("docker/docker-compose.prod.yml");

  it("aplicația și worker-ul folosesc utilizatorul fără drepturi pe jurnalul de audit; migrările, proprietarul", () => {
    expect(compose.match(/postgresql:\/\/ecom_app:\$\{APP_DB_PASSWORD/g)).toHaveLength(2);
    expect(compose.match(/postgresql:\/\/ecom:\$\{POSTGRES_PASSWORD\}/g)).toHaveLength(1);
  });

  it("restaurarea nu aduce drepturile din copie: le pune din nou pasul de migrare", () => {
    expect(read("scripts/restore.sh")).toMatch(/pg_restore[^\n]*--no-privileges/);
    expect(read("scripts/package/bundle.mjs")).toMatch(/db-roles\.mjs/);
  });

  it("Postgres și Redis nu publică porturi și stau într-o rețea fără ieșire", () => {
    const service = (name: string) =>
      new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|\\nnetworks:)`).exec(
        compose,
      )?.[1] ?? "";
    for (const name of ["postgres", "redis"]) {
      expect(service(name), name).toContain("- backend");
      expect(service(name), name).not.toMatch(/\bports:|frontend/);
    }
    expect(compose).toMatch(/backend:\s*\n\s*internal: true/);
  });
});

describe("pregătirea serverului (prepare-server.sh)", () => {
  const script = read("scripts/prepare-server.sh");

  it("deschide SSH-ul ÎNAINTE să pornească firewall-ul și nu atinge configurația SSH", () => {
    expect(script.indexOf('ufw allow "$port/tcp"')).toBeGreaterThan(0);
    expect(script.indexOf('ufw allow "$port/tcp"')).toBeLessThan(
      script.indexOf("ufw --force enable"),
    );
    expect(script).toMatch(/PORTS="22"/);
    expect(script).toMatch(/sshd -T/);
    expect(script).toMatch(/SSH_CONNECTION/);
    expect(script).not.toMatch(/(>|sed -i|tee)[^\n]*sshd_config|ufw reset/);
  });

  it("nu scoate chei SSH: doar adaugă ce lipsește", () => {
    expect(script).toMatch(/grep -qxF -- "\$key" "\$AUTHORIZED" \|\|/);
    expect(script).not.toMatch(/[^>]>"\$AUTHORIZED"/);
  });

  it("se oprește fără root, înainte de orice modificare", () => {
    expect(script.indexOf('[ "$(id -u)" = "0" ]')).toBeGreaterThan(0);
    expect(script.indexOf('[ "$(id -u)" = "0" ]')).toBeLessThan(script.indexOf("apt-get update"));
  });
});

describe("ce are voie în folderul de instalare și în imagini", () => {
  it("folderul: doar fișierele pachetului", () => {
    const good = [
      "instructiuni-X-1.txt",
      "pc/comun.ps1",
      "pc/server.txt",
      "pc/descarca-copia.cmd",
      "pc/restaureaza-copia.ps1",
      "server/scripts/install.sh",
      "server/scripts/lib/semver.sh",
      "server/docker/Caddyfile",
      "server/docker/env.production.example",
      "server/images/ecom-release-0.1.0.tar.gz",
      "server/images/ecom-release-0.1.0.tar.gz.sha256",
      "server/SUME.sha256",
    ];
    expect(forbiddenInPackage(good)).toEqual([]);
    const bad = [
      "server/docker/.env",
      "server/packages/core/src/index.ts",
      "server/scripts/dev-seed.sh",
      "server/scripts/release-pack.sh",
      "server/backups/ecom-backup-1.tar.gz",
      "Dockerfile",
      "pc/cheie.pem",
    ];
    expect(forbiddenInPackage(bad)).toEqual(bad);
  });

  it("imaginile: fără surse, teste, .env, scripturi de dezvoltare, pagina de exemplu sau date de probă", () => {
    const bad = [
      "/app/packages/core/src/index.ts",
      "/app/apps/web/src/page.tsx",
      "/app/dist/x.test.js",
      "/app/e2e/a.js",
      "/app/.env",
      "/app/.env.local",
      "/app/node_modules/x/.env",
      "/app/local-data/a.json",
      "/app/apps/web/.next/server/app/galerie-componente/page.js",
      "/app/dist/cli/dev-flag.mjs",
      "/app/docs/06-todo-master.md",
      "/app/CLAUDE.md",
      "/app/dist/data/x.fixture.json",
      // o hartă de surse poartă sursele întregi
      "/app/apps/web/.next/server/app/page.js.map",
      "/app/dist/worker.mjs.map",
    ];
    expect(forbiddenInImage(bad).map((entry) => entry.path)).toEqual(bad);
    expect(
      forbiddenInImage([
        "/app/dist/worker.mjs",
        "/app/dist/cli/seed.mjs",
        "/app/dist/db/prisma/migrations/1/migration.sql",
        "/app/dist/data/siruta-s1-2026.json",
        "/app/dist/db/prisma/schema.prisma",
        "/app/apps/web/server.js",
        "/app/node_modules/zod/src/index.ts",
        "/app/node_modules/some/test/a.js",
        "/app/integrity.json",
        "/app/types/x.d.ts",
      ]),
    ).toEqual([]);
    expect(workspaceSources(["/app/node_modules/@ecom/core/package.json"])).toHaveLength(1);
    expect(workspaceSources(["/app/node_modules/zod/package.json"])).toEqual([]);
  });

  it("numele instrucțiunilor vine din numele folderului; niciun nume de magazin în unelte", () => {
    expect(suffixOf("website-ABC-2030")).toBe("ABC-2030");
    expect(suffixOf("pachet")).toBe("pachet");
  });
});

describe("scripturile de pe PC (dublu-clic)", () => {
  // Găsit la proba reală: Windows PowerShell 5.1 pornit dintr-un mediu cu module de PowerShell 7 nu are `Get-FileHash`,
  // iar copia descărcată rămânea neverificată, cu eroare. Suma de control se calculează direct cu .NET.
  it("nu depind de comenzi din module care pot lipsi", () => {
    for (const file of ["comun.ps1", "descarca-copia.ps1", "restaureaza-copia.ps1"]) {
      expect(read(`scripts/package/pc/${file}`), file).not.toMatch(/\bGet-FileHash\b/);
    }
    expect(read("scripts/package/pc/comun.ps1")).toContain("Security.Cryptography.SHA256");
  });
});
