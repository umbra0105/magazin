/**
 * Înregistrări de sistem pentru `scripts/update.sh` (Faza 19), rulate în containerul `migrate` al versiunii curente:
 *   align                                              aliniază `system.appVersion` cu versiunea din cod
 *   update --from V --to V --result R [--note TEXT]    adaugă o intrare în istoricul actualizărilor
 *   available --version V [--notes TEXT]               înregistrează versiunea disponibilă (dintr-un manifest local)
 *   backup --event E [...]                             starea copiei zilnice programate (mini-faza alerta-copie):
 *          scheduled --time HH:MM | unscheduled | success | failed | after-update --started ISO
 *          restored --scheduled yes|no [--time HH:MM]
 * Fără apeluri către exterior; scrie doar în chei `system.*`, cu audit.
 */
import { parseArgs } from "node:util";
import { APP_VERSION } from "@ecom/config";
import { recordBackupEvent, type BackupEvent } from "../src/system/backup-status";
import { alignAppVersion } from "../src/system/version";
import {
  recordAvailableUpdate,
  recordUpdate,
  UPDATE_RESULTS,
  type UpdateResult,
} from "../src/system/updates";
import { getDb, loadRootEnv } from "./_runtime";

loadRootEnv();
const [command, ...rest] = process.argv.slice(2);
const { values } = parseArgs({
  args: rest,
  options: {
    from: { type: "string" },
    to: { type: "string" },
    result: { type: "string" },
    note: { type: "string" },
    version: { type: "string" },
    notes: { type: "string" },
    event: { type: "string" },
    time: { type: "string" },
    started: { type: "string" },
    scheduled: { type: "string" },
  },
});
const db = getDb();

/** `--time` doar în forma «HH:MM»; altfel comanda se refuză, nu se scrie o oră stricată. */
function clockTime(value: string | undefined): string {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error("--time cere ora în forma HH:MM");
  }
  return value;
}

function backupEvent(): BackupEvent {
  const { event, time, started, scheduled } = values;
  switch (event) {
    case "scheduled":
      return { type: "scheduled", time: clockTime(time) };
    case "unscheduled":
      return { type: "unscheduled" };
    case "success":
      return { type: "success" };
    case "failed":
      return { type: "failed" };
    case "after-update": {
      const startedAt = new Date(started ?? "");
      if (Number.isNaN(startedAt.getTime())) throw new Error("after-update cere --started (ISO)");
      return { type: "after_update", startedAt };
    }
    case "restored":
      if (scheduled !== "yes" && scheduled !== "no") {
        throw new Error("restored cere --scheduled yes|no");
      }
      return {
        type: "restored",
        scheduled: scheduled === "yes",
        ...(time ? { time: clockTime(time) } : {}),
      };
    default:
      throw new Error(
        "backup cere --event scheduled|unscheduled|success|failed|after-update|restored",
      );
  }
}

try {
  if (command === "align") {
    const result = await db.$transaction((tx) => alignAppVersion(tx, { codeVersion: APP_VERSION }));
    console.log(`versiune: cod ${result.code}, bază «${result.stored}» → ${result.status}`);
    if (result.status === "database_newer") {
      console.warn(
        "AVERTISMENT: baza are o versiune mai nouă decât codul; nu s-a modificat nimic.",
      );
    }
  } else if (command === "update") {
    const { from, to, result, note } = values;
    if (!from || !to || !result || !(UPDATE_RESULTS as readonly string[]).includes(result)) {
      throw new Error("update cere --from, --to și --result (success|rolled_back|failed|refused)");
    }
    await db.$transaction((tx) =>
      recordUpdate(tx, { from, to, result: result as UpdateResult, note: note ?? "" }),
    );
    console.log(`istoric: ${from} → ${to}: ${result}`);
  } else if (command === "available") {
    if (!values.version) throw new Error("available cere --version");
    const outcome = await db.$transaction((tx) =>
      recordAvailableUpdate(tx, { version: values.version as string, notes: values.notes ?? "" }),
    );
    console.log(
      outcome.recorded
        ? `disponibilă: ${values.version}`
        : "versiunea nu e mai nouă decât cea instalată",
    );
  } else if (command === "backup") {
    const event = backupEvent();
    await db.$transaction((tx) => recordBackupEvent(tx, event));
    console.log(`copie de siguranță: ${values.event}`);
  } else {
    throw new Error("comandă necunoscută; folosește: align | update | available | backup");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
