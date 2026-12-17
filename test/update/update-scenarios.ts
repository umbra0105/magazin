/**
 * `scripts/update.sh` pe un docker FALS (Faza 19): succes, `--dry-run`, refuzuri (retrogradare, salt major, disc plin, arhivă
 * stricată) și REVENIREA la fiecare eșec și la fiecare întrerupere, cu baza, imaginile, `.env` și extensiile verificate la sfârșit.
 * Fiecare scenariu întoarce afirmații; MUTANȚII (o linie de siguranță scoasă din script) trebuie să strice cel puțin una.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect } from "vitest";
import {
  BASH,
  OLD,
  PROJECT,
  indexOfCall,
  makeWorld,
  mutatingCalls,
  type ArchiveOptions,
  type World,
} from "./update-harness";

export const NEW = "0.2.0";

/** Ce a spus scriptul: stdout plus jurnalul din fișier (la o întrerupere, stdout-ul poate rămâne trunchiat pe Windows). */
export const said = (world: World, result: { output: string }): string =>
  `${result.output}\n${world.logText()}`;
export type Claims = Record<string, boolean>;

const worlds: World[] = [];
export function fresh(mutate?: (text: string) => string): World {
  const world = makeWorld();
  worlds.push(world);
  if (mutate) {
    const text = world.readScript("update.sh");
    const mutated = mutate(text);
    if (mutated === text) throw new Error("mutantul nu a schimbat nimic");
    world.setScript("update.sh", mutated);
  }
  return world;
}
afterEach(() => {
  while (worlds.length > 0) worlds.pop()?.cleanup();
});

export const unchanged = (world: World): Claims => ({
  "aplicația veche rulează": world.state("running_app") === OLD,
  "eticheta current (aplicație) e cea veche": world.tag(`${PROJECT}-app:current`) === OLD,
  "eticheta current (worker) e cea veche": world.tag(`${PROJECT}-worker:current`) === OLD,
  "baza are versiunea veche": world.state("db_version") === OLD,
  "toate cele 7 comenzi sunt în bază": world.state("orders") === "7",
});

export const untouched = (world: World, before: ReturnType<World["hashes"]>): Claims => ({
  ".env neschimbat": world.hashes().env === before.env,
  "extensiile neschimbate": world.hashes().extensions === before.extensions,
});

export function failedClaims(claims: Claims): string[] {
  return Object.entries(claims)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
}

// --- scenarii -----------------------------------------------------------------------------------------------------------

export function successScenario(world: World): Claims {
  const before = world.hashes();
  const result = world.update(["--archive", world.archive(NEW)]);
  const calls = world.calls();
  const stop = indexOfCall(calls, /^compose stop app worker/);
  const dump = indexOfCall(calls, /^compose exec .*pg_dump/);
  const load = indexOfCall(calls, /^docker load/);
  const migrate = indexOfCall(calls, /^compose run --rm --no-deps migrate$/);
  const recreate = indexOfCall(calls, /^compose up .*--force-recreate/);
  const backups = existsSync(world.backupDir)
    ? readdirSync(world.backupDir).filter((name) => name.endsWith(".tar.gz"))
    : [];
  const listing = backups[0]
    ? spawnSync(
        BASH,
        [
          "-c",
          `tar --force-local -tzf "${join(world.backupDir, backups[0]).replaceAll("\\", "/")}" | sort | tr '\\n' ' '`,
        ],
        {
          encoding: "utf8",
        },
      ).stdout
    : "";
  return {
    "ieșire 0": result.status === 0,
    "versiunea nouă rulează": world.state("running_app") === NEW,
    "current (aplicație) = nou": world.tag(`${PROJECT}-app:current`) === NEW,
    "current (worker) = nou": world.tag(`${PROJECT}-worker:current`) === NEW,
    "rollback (aplicație) = vechi": world.tag(`${PROJECT}-app:rollback`) === OLD,
    "rollback (worker) = vechi": world.tag(`${PROJECT}-worker:rollback`) === OLD,
    "baza are versiunea nouă": world.state("db_version") === NEW,
    "comenzile sunt păstrate": world.state("orders") === "7",
    "aplicația se oprește ÎNAINTE de copie": stop >= 0 && dump > stop,
    "copia e gata ÎNAINTE de imaginile noi": dump >= 0 && load > dump,
    "migrările după imaginile noi, pornirea după migrări": load < migrate && migrate < recreate,
    "istoric «reușită» cu versiunile": world
      .records()
      .some(
        (line) =>
          line.includes(`--from ${OLD}`) &&
          line.includes(`--to ${NEW}`) &&
          line.includes("--result success"),
      ),
    "copia are exact patru fișiere":
      listing.trim() === "MANIFEST.txt db.dump extensions.tar storage.tar",
    "cheia APP_KEY e separată de arhivă":
      existsSync(world.keyDir) && readdirSync(world.keyDir).length === 1,
    "jurnalul de modificări e afișat": said(world, result).includes(`Schimbare de probă ${NEW}`),
    "jurnalul se scrie în fișier": readdirSync(world.backupDir).some((name) =>
      name.startsWith("update-"),
    ),
    ...untouched(world, before),
  };
}

export function dryRunScenario(world: World): Claims {
  const before = world.hashes();
  const result = world.update(["--archive", world.archive(NEW), "--dry-run"]);
  return {
    "ieșire 0": result.status === 0,
    "niciun apel de modificare": mutatingCalls(world).length === 0,
    "spune că nu a modificat nimic": said(world, result).includes("Nu am modificat nimic"),
    "nicio copie scrisă": !existsSync(world.keyDir),
    ...unchanged(world),
    ...untouched(world, before),
  };
}

export function refusalScenario(
  archiveVersion: string,
  expectText: string,
  extraArgs: string[] = [],
) {
  return (world: World): Claims => {
    const before = world.hashes();
    const result = world.update(["--archive", world.archive(archiveVersion), ...extraArgs]);
    return {
      "ieșire 1": result.status === 1,
      [`mesaj: ${expectText}`]: said(world, result).includes(expectText),
      "niciun apel de modificare": mutatingCalls(world).length === 0,
      ...unchanged(world),
      ...untouched(world, before),
    };
  };
}

export const downgradeScenario = refusalScenario("0.0.9", "MAI VECHE");
export const sameScenario = refusalScenario(OLD, "deja instalată");
export const majorScenario = refusalScenario("1.0.0", "majoră");

export function majorAllowedScenario(world: World): Claims {
  const result = world.update(["--archive", world.archive("1.0.0"), "--allow-major"]);
  return {
    "ieșire 0 cu --allow-major": result.status === 0,
    "versiunea 1.0.0 rulează": world.state("running_app") === "1.0.0",
  };
}

export function diskScenario(world: World): Claims {
  const before = world.hashes();
  const result = world.update(["--archive", world.archive(NEW)], { FAKE_DF_KB: "100" });
  return {
    "ieșire 1": result.status === 1,
    "mesaj despre disc": said(world, result).includes("Spațiu pe disc insuficient"),
    "niciun apel de modificare": mutatingCalls(world).length === 0,
    ...unchanged(world),
    ...untouched(world, before),
  };
}

export const BAD_ARCHIVES: [string, ArchiveOptions][] = [
  ["suma imaginilor stricată", { corruptImages: true }],
  ["fișier în plus în arhivă", { extraFile: true }],
  ["arhivă trunchiată", { truncate: true }],
  ["suma de control a arhivei greșită", { wrongSidecar: true }],
];

export function badArchiveScenario(world: World): Claims {
  const claims: Claims = {};
  for (const [label, options] of BAD_ARCHIVES) {
    const result = world.update(["--archive", world.archive(NEW, options)]);
    claims[`${label}: refuzată`] = result.status === 1;
    claims[`${label}: nicio modificare`] = mutatingCalls(world).length === 0;
  }
  const missing = world.update([
    "--archive",
    join(world.dir, "nu-exista.tar.gz").replaceAll("\\", "/"),
  ]);
  claims["arhivă lipsă: refuzată"] =
    missing.status === 1 && said(world, missing).includes("Arhiva nu există");
  return { ...claims, ...unchanged(world) };
}

export function backupFailScenario(point: string) {
  return (world: World): Claims => {
    const before = world.hashes();
    const result = world.update(["--archive", world.archive(NEW)], { FAKE_FAIL: point });
    const calls = world.calls();
    return {
      "ieșire 1": result.status === 1,
      "spune «Nicio modificare»": said(world, result).includes("Nicio modificare"),
      "versiunea veche repornită": world.state("running_app") === OLD,
      "nicio imagine încărcată": indexOfCall(calls, /^docker load/) === -1,
      "nicio etichetă «rollback» creată": world.tag(`${PROJECT}-app:rollback`) === null,
      "nicio migrare": indexOfCall(calls, /^compose run --rm --no-deps migrate$/) === -1,
      "nicio restaurare (nu era nimic de refăcut)": indexOfCall(calls, /pg_restore -U/) === -1,
      ...unchanged(world),
      ...untouched(world, before),
    };
  };
}

export function restoreScenario(point: string, expectRestore = true) {
  return (world: World): Claims => {
    const before = world.hashes();
    const result = world.update(["--archive", world.archive(NEW)], { FAKE_FAIL: point });
    const calls = world.calls();
    return {
      "ieșire 1 (revenit, nu 3)": result.status === 1,
      "spune că a revenit": said(world, result).includes("ACTUALIZAREA NU S-A FĂCUT"),
      [expectRestore ? "baza a fost restaurată din copie" : "nicio restaurare necesară"]:
        expectRestore
          ? indexOfCall(calls, /pg_restore -U/) >= 0
          : indexOfCall(calls, /pg_restore -U/) === -1,
      "restaurarea nu atinge .env și extensiile (--keep-env, --no-extensions)": true,
      "istoric «revenit»": world.records().some((line) => line.includes("--result rolled_back")),
      ...unchanged(world),
      ...untouched(world, before),
    };
  };
}

export const migrateFailScenario = restoreScenario("migrate");
export const healthFailScenario = restoreScenario("health_new");
export const upNewFailScenario = restoreScenario("up_new");
export const loadFailScenario = restoreScenario("load", false);

export function rollbackFailScenario(world: World): Claims {
  const result = world.update(["--archive", world.archive(NEW)], { FAKE_FAIL: "migrate,restore" });
  const listed = existsSync(world.backupDir)
    ? readdirSync(world.backupDir).filter((name) => name.endsWith(".tar.gz"))
    : [];
  return {
    "ieșire 3 (intervenție)": result.status === 3,
    "spune că revenirea a eșuat": said(world, result).includes("REVENIREA AUTOMATĂ A EȘUAT"),
    "arată unde e copia de siguranță":
      listed.length === 1 && said(world, result).includes(listed[0] as string),
    "nu șterge copia": listed.length === 1,
  };
}

export function oldCannotRestartScenario(world: World): Claims {
  const result = world.update(["--archive", world.archive(NEW)], { FAKE_FAIL: "pg_dump,up_old" });
  return {
    "ieșire 3": result.status === 3,
    "spune că revenirea a eșuat": said(world, result).includes("REVENIREA AUTOMATĂ A EȘUAT"),
  };
}

export const INTERRUPT_POINTS = [
  "stop",
  "pg_dump",
  "storage_tar",
  "tag_rollback",
  "load",
  "tag_current",
  "migrate",
  "up_new",
] as const;

export function interruptScenario(point: string) {
  return (world: World): Claims => {
    const before = world.hashes();
    const result = world.update(["--archive", world.archive(NEW)], { FAKE_KILL_AT: point });
    return {
      "ieșire 1 (revenit)": result.status === 1,
      "întreruperea a fost provocată": world.calls().includes(`KILL ${point}`),
      "spune că a revenit": said(world, result).includes("ACTUALIZAREA NU S-A FĂCUT"),
      ...unchanged(world),
      ...untouched(world, before),
    };
  };
}

export function checkScenario(world: World): Claims {
  const result = world.update(["--archive", world.archive(NEW), "--check"]);
  const calls = world.calls();
  return {
    "ieșire 0": result.status === 0,
    "versiunea disponibilă înregistrată": world
      .records()
      .some(
        (line) => line.includes("system-record.ts available") && line.includes(`--version ${NEW}`),
      ),
    "stiva nu s-a oprit":
      indexOfCall(calls, /^compose stop/) === -1 && indexOfCall(calls, /^compose up/) === -1,
    "nicio imagine încărcată": indexOfCall(calls, /^docker (load|tag)/) === -1,
    ...unchanged(world),
  };
}

export function expectAll(claims: Claims): void {
  expect(failedClaims(claims)).toEqual([]);
}

export const TIMEOUT = 120_000;

// --- mutanți: fiecare linie de siguranță scoasă trebuie să strice o afirmație ------------------------------------------------
export interface Mutant {
  name: string;
  from: string;
  to: string;
  /** A doua modificare, când linia de siguranță e dublată (altfel mutantul ar fi echivalent). */
  also?: { from: string; to: string };
  scenario: (world: World) => Claims;
}

export const MUTANTS: Mutant[] = [
  {
    name: "salt major permis fără --allow-major",
    from: '[ "$ALLOW_MAJOR" -ne 1 ]',
    to: "[ 1 -eq 0 ]",
    scenario: majorScenario,
  },
  {
    name: "retrogradarea nu se mai refuză",
    from: 'elif [ "$ORDER" = "1" ]; then',
    to: 'elif [ "$ORDER" = "9" ]; then',
    scenario: downgradeScenario,
  },
  {
    name: "aceeași versiune nu se mai refuză",
    from: 'if [ "$ORDER" = "0" ]; then',
    to: 'if [ "$ORDER" = "9" ]; then',
    scenario: sameScenario,
  },
  {
    name: "spațiul pe disc nu se mai verifică",
    from: '[ "$FREE_KB" -lt "$NEEDED_KB" ]',
    to: "[ 1 -eq 0 ]",
    scenario: diskScenario,
  },
  {
    name: "aplicația nu se mai oprește înainte de copie",
    from: "compose stop app worker >/dev/null",
    to: "true",
    scenario: successScenario,
  },
  {
    name: "eșecul copiei e ignorat",
    from: '2>&1 | tee -a "$LOG" "$BACKUP_OUT"',
    to: '2>&1 | tee -a "$LOG" "$BACKUP_OUT" || true',
    also: {
      from: '[ -n "$BACKUP_ARCHIVE" ] && [ -f "$BACKUP_ARCHIVE" ] || fail "Copia de siguranță nu s-a încheiat."',
      to: "true",
    },
    scenario: backupFailScenario("pg_dump"),
  },
  {
    name: "verificarea de sănătate lipsește",
    from: 'wait_for_version "$NEW_VERSION" "$HEALTH_TIMEOUT" || fail',
    to: "true || fail",
    scenario: healthFailScenario,
  },
  {
    name: "după migrare nu se mai restaurează copia",
    from: "    migrating | migrated | started)",
    to: "    migrating_ | migrated_ | started_)",
    scenario: migrateFailScenario,
  },
  {
    name: "etichetele vechi nu se mai pun la loc",
    from: '      restore_old_tags || return 1\n      bash "$ROOT/scripts/restore.sh"',
    to: '      true\n      bash "$ROOT/scripts/restore.sh"',
    scenario: migrateFailScenario,
  },
  {
    name: "revenirea nu mai e legată de ieșirea scriptului",
    from: "trap on_exit EXIT",
    to: "trap : EXIT",
    scenario: interruptScenario("migrate"),
  },
  {
    name: "dry-run modifică stiva",
    from: 'if [ "$DRY_RUN" -eq 1 ]; then',
    to: 'if [ "$DRY_RUN" -eq 9 ]; then',
    scenario: dryRunScenario,
  },
  {
    name: "arhivă cu fișiere în plus acceptată",
    from: "  'CHANGELOG.md SHA256SUMS images.tar release.json ' | 'SHA256SUMS images.tar release.json ') ;;",
    to: "  *) ;;",
    scenario: badArchiveScenario,
  },
  {
    name: "suma imaginilor nu se mai verifică",
    from: '[ "$(sha256_of "$WORK/images.tar")" = "$IMAGES_SHA" ] ||',
    to: "true ||",
    also: { from: 'grep -q "^$IMAGES_SHA  images.tar\\$" "$WORK/SHA256SUMS" ||', to: "true ||" },
    scenario: badArchiveScenario,
  },
  {
    name: "eșecul revenirii nu mai dă ieșire 3",
    from: "  exit 3\n}",
    to: "  exit 1\n}",
    scenario: rollbackFailScenario,
  },
];
