/**
 * Ce anunță scripturile de pe server aplicației despre copia programată (mini-faza `alerta-copie`), prin comanda internă
 * `system-record.mjs backup` (fără nicio cale deschisă din internet). Contează doar copia programată: nu cea de pe PC, nu cele
 * făcute înainte de actualizare sau restaurare. Docker și `crontab` sunt false.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PROJECT, makeWorld, type World } from "./update-harness";
import { NEW, TIMEOUT } from "./update-scenarios";

const posix = (value: string): string => value.replaceAll("\\", "/");

const worlds: World[] = [];
afterEach(() => {
  while (worlds.length > 0) worlds.pop()?.cleanup();
});

const CRONTAB = `#!/usr/bin/env bash
file="$FAKE_DIR/crontab"
case "\${1:-}" in
  -l) [ -f "$file" ] && cat "$file" || exit 1 ;;
  -) cat >"$file" ;;
esac
`;

function setup() {
  const world = makeWorld();
  worlds.push(world);
  const path = join(world.dir, "bin", "crontab");
  writeFileSync(path, CRONTAB);
  chmodSync(path, 0o755);
  const common = ["--project", PROJECT, "--env-file", posix(world.envFile)];
  const out = posix(join(world.dir, "copii"));
  const run = (script: string, args: string[], env: Record<string, string> = {}) =>
    world.run(script, [...common, ...args], env);
  /** Argumentele fiecărui anunț despre copie, fără calea comenzii. */
  const announced = () =>
    world
      .records()
      .filter((line) => line.includes("system-record.mjs backup "))
      .map((line) => line.replace(/^.*system-record\.mjs backup /, ""));
  const crontab = () => {
    const file = join(world.fakeDir, "crontab");
    return existsSync(file) ? readFileSync(file, "utf8") : "";
  };
  return { world, out, run, announced, crontab };
}

describe("backup-daily.sh", { timeout: TIMEOUT }, () => {
  it("copia programată reușită e anunțată", () => {
    const f = setup();
    const result = f.run("backup-daily.sh", ["--out", f.out, "--scheduled"]);
    expect(result.status, result.output).toBe(0);
    expect(f.announced()).toEqual(["--event success"]);
  });

  it("copia programată eșuată e anunțată, iar scriptul iese cu eroare", () => {
    const f = setup();
    const result = f.run("backup-daily.sh", ["--out", f.out, "--scheduled"], {
      FAKE_FAIL: "pg_dump",
    });
    expect(result.status, result.output).not.toBe(0);
    expect(f.announced()).toEqual(["--event failed"]);
  });

  it("copia cerută de pe PC sau de mână (fără --scheduled) nu e anunțată, nici reușită, nici eșuată", () => {
    const f = setup();
    expect(f.run("backup-daily.sh", ["--out", f.out]).status).toBe(0);
    expect(f.run("backup-daily.sh", ["--out", f.out], { FAKE_FAIL: "pg_dump" }).status).not.toBe(0);
    expect(f.announced()).toEqual([]);
  });

  it("anunțul nereușit nu strică o copie bună", () => {
    const f = setup();
    const result = f.run("backup-daily.sh", ["--out", f.out, "--scheduled"], {
      FAKE_FAIL: "record",
    });
    expect(result.status, result.output).toBe(0);
    expect(result.stdout).toContain("ARHIVA=");
    expect(result.output).toContain("nu am putut anunța magazinul");
  });

  it("backup.sh singur (înainte de actualizare sau restaurare) nu anunță nimic", () => {
    const f = setup();
    expect(f.run("backup.sh", ["--out", f.out]).status).toBe(0);
    expect(f.announced()).toEqual([]);
  });
});

describe("schedule-backups.sh", { timeout: TIMEOUT }, () => {
  it("programarea pune --scheduled în crontab și e anunțată cu ora ei", () => {
    const f = setup();
    const result = f.run("schedule-backups.sh", ["--time", "02:40"]);
    expect(result.status, result.output).toBe(0);
    expect(f.crontab()).toMatch(/^40 02 \* \* \* bash '.*backup-daily\.sh' --scheduled /m);
    expect(f.announced()).toEqual(["--event scheduled --time 02:40"]);
  });

  it("--remove scoate linia și anunță oprirea", () => {
    const f = setup();
    f.run("schedule-backups.sh", []);
    const result = f.run("schedule-backups.sh", ["--remove"]);
    expect(result.status, result.output).toBe(0);
    expect(f.crontab()).not.toContain("ecom-backup-zilnic");
    expect(f.announced()).toEqual(["--event scheduled --time 03:17", "--event unscheduled"]);
  });

  it("cu magazinul oprit, programarea se pune oricum și spune ce rămâne de făcut", () => {
    const f = setup();
    const result = f.run("schedule-backups.sh", [], { FAKE_FAIL: "record" });
    expect(result.status, result.output).toBe(0);
    expect(f.crontab()).toContain("ecom-backup-zilnic");
    expect(result.output).toContain("rulează din nou comanda");
  });

  it("copia pornită de linia din crontab anunță rezultatul", () => {
    const f = setup();
    f.run("schedule-backups.sh", []);
    const line = f
      .crontab()
      .split("\n")
      .find((l) => l.includes("backup-daily.sh"))!;
    expect(line).toContain(`--project '${PROJECT}'`);
    expect(line).toContain("--scheduled");
  });
});

describe("restaurare și actualizare", { timeout: TIMEOUT }, () => {
  function restore(f: ReturnType<typeof setup>) {
    const made = f.run("backup.sh", ["--out", f.out]);
    const archive = /^ARHIVA=(.*)$/m.exec(made.stdout)?.[1] ?? "";
    const stamp = /ecom-backup-(.*)\.tar\.gz/.exec(archive)?.[1] ?? "";
    return f.run("restore.sh", [
      "--archive",
      archive,
      "--app-key-file",
      `${f.out}/chei/app-key-${stamp}.txt`,
      "--yes",
    ]);
  }

  it("după restaurare, programarea anunțată e cea din crontab-ul acestui server", () => {
    const f = setup();
    f.run("schedule-backups.sh", ["--time", "04:05"]);
    const result = restore(f);
    expect(result.status, result.output).toBe(0);
    expect(f.announced().at(-1)).toBe("--event restored --scheduled yes --time 04:05");
  });

  it("după restaurare pe un server fără programare: anunță că nu e programată", () => {
    const f = setup();
    const result = restore(f);
    expect(result.status, result.output).toBe(0);
    expect(f.announced()).toEqual(["--event restored --scheduled no"]);
  });

  it("după o actualizare reușită: anunță sfârșitul ei, cu momentul de început", () => {
    const f = setup();
    const result = f.world.update(["--archive", f.world.archive(NEW)]);
    expect(result.status, result.output).toBe(0);
    expect(f.announced()).toEqual([
      expect.stringMatching(/^--event after-update --started \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/),
    ]);
  });

  it("după o actualizare cu revenire: tot sfârșitul actualizării, nu o restaurare", () => {
    const f = setup();
    const result = f.world.update(["--archive", f.world.archive(NEW)], { FAKE_FAIL: "migrate" });
    expect(result.status, result.output).toBe(1);
    expect(f.announced()).toEqual([expect.stringMatching(/^--event after-update --started /)]);
  });
});
