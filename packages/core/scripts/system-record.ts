/**
 * Înregistrări de sistem pentru `scripts/update.sh` (Faza 19), rulate în containerul `migrate` al versiunii curente:
 *   align                                              aliniază `system.appVersion` cu versiunea din cod
 *   update --from V --to V --result R [--note TEXT]    adaugă o intrare în istoricul actualizărilor
 *   available --version V [--notes TEXT]               înregistrează versiunea disponibilă (dintr-un manifest local)
 * Fără apeluri către exterior; scrie doar în chei `system.*`, cu audit.
 */
import { parseArgs } from "node:util";
import { APP_VERSION } from "@ecom/config";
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
  },
});
const db = getDb();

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
  } else {
    throw new Error("comandă necunoscută; folosește: align | update | available");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
