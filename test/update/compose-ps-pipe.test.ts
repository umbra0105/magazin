/**
 * Scripturile nu depind de ritmul în care «docker compose ps» scrie liniile (Faza 19, corecție după un eșec din CI).
 *
 * `docker compose ps … | grep -qx LINIE` sub `set -o pipefail` e o cursă: `grep -q` iese la prima potrivire, iar `compose ps`
 * (program Go, o scriere pe linie) primește SIGPIPE la următoarea linie; conducta are atunci starea 141 și `|| fail` se
 * declanșează deși linia căutată exista. Aici fake-ul scrie liniile separat, cu pauză între ele (FAKE_PS_SPLIT=1), deci cursa
 * se întâmplă de fiecare dată, nu o dată la câteva sute de rulări.
 */
import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fresh, NEW, PROJECT, TIMEOUT } from "./update-scenarios";
import { OLD, type World } from "./update-harness";

const SPLIT = { FAKE_PS_SPLIT: "1" };

function backupArgs(world: World): string[] {
  return [
    "--out",
    world.backupDir.replaceAll("\\", "/"),
    "--key-out",
    world.keyDir.replaceAll("\\", "/"),
    "--project",
    PROJECT,
    "--env-file",
    world.envFile.replaceAll("\\", "/"),
  ];
}

const archives = (world: World): string[] =>
  existsSync(world.backupDir)
    ? readdirSync(world.backupDir).filter((name) => name.endsWith(".tar.gz"))
    : [];

describe("compose ps scris linie cu linie", () => {
  it(
    "backup.sh: copia reușește cu aplicația oprită (ca în actualizare)",
    { timeout: TIMEOUT },
    () => {
      const world = fresh();
      world.setState("running_app", "");
      const result = world.run("backup.sh", backupArgs(world), SPLIT);
      expect({ status: result.status, archives: archives(world).length }).toEqual({
        status: 0,
        archives: 1,
      });
      expect(result.output).not.toContain("Baza de date nu rulează");
    },
  );

  it("backup.sh: cu aplicația pornită, fișierele se citesc prin ea", { timeout: TIMEOUT }, () => {
    const world = fresh();
    const result = world.run("backup.sh", backupArgs(world), SPLIT);
    expect(result.status).toBe(0);
    expect(
      world.calls().some((call) => call.startsWith("compose exec -T app tar -C /app/storage")),
    ).toBe(true);
  });

  it("update.sh: actualizarea reușește cap-coadă", { timeout: TIMEOUT }, () => {
    const world = fresh();
    const result = world.update(["--archive", world.archive(NEW)], SPLIT);
    expect({ status: result.status, running: world.state("running_app") }).toEqual({
      status: 0,
      running: NEW,
    });
  });

  it(
    "revenirea cu restaurarea (restore.sh și așteptarea «healthy») reușește",
    { timeout: TIMEOUT },
    () => {
      const world = fresh();
      const result = world.update(["--archive", world.archive(NEW)], {
        FAKE_FAIL: "migrate",
        ...SPLIT,
      });
      expect({
        status: result.status,
        restored: world.calls().some((call) => /pg_restore -U/.test(call)),
        running: world.state("running_app"),
        db: world.state("db_version"),
      }).toEqual({ status: 1, restored: true, running: OLD, db: OLD });
    },
  );
});
