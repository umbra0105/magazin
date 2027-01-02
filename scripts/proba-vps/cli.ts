/**
 * Proba automată pe un magazin instalat:
 *   npm.cmd run proba:vps -- --init
 *   npm.cmd run proba:vps -- --server https://domeniul-tău --instalare-de-proba
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { chromium } from "@playwright/test";

import { BrowserHost, type RunData } from "./browser";
import { classify, parseClassification } from "./classification";
import { safetyGate } from "./gate";
import { parseDocsList, parseLocalList } from "./lists";
import {
  CONFIG_PATH,
  CONFIG_TEMPLATE,
  parseArgs,
  parseConfig,
  REPORT_DIR,
  redactor,
} from "./options";
import { probes } from "./probes/index";
import { buildReport, countSteps } from "./report";
import { describeError, runProbes } from "./runner";

const LOCAL_LIST = "local-data/verificari-toate-fazele.txt";

const say = (line: string) => process.stdout.write(`${line}\n`);

function loadSteps(notes: string[]) {
  const list = parseClassification(readFileSync("scripts/proba-vps/lista-pasi.txt", "utf8"));
  const steps = parseDocsList(readFileSync("docs/VERIFICARI.md", "utf8"));
  if (existsSync(LOCAL_LIST)) steps.unshift(...parseLocalList(readFileSync(LOCAL_LIST, "utf8")));
  else
    notes.push(`Lista ${LOCAL_LIST} lipsește de pe acest calculator: pașii ei nu apar în raport.`);
  return classify(steps, list);
}

function init(): number {
  if (existsSync(CONFIG_PATH)) {
    say(`Există deja ${CONFIG_PATH}; nu îl suprascriu.`);
    return 0;
  }
  mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  writeFileSync(CONFIG_PATH, CONFIG_TEMPLATE, "utf8");
  say(`Am creat ${CONFIG_PATH}. Completează-l (este ignorat de git), apoi pornește proba.`);
  return 0;
}

const stamp = (date: Date) => {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
};

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args.kind === "error") {
    say(args.message);
    return 2;
  }
  if (args.kind === "init") return init();
  if (!existsSync(CONFIG_PATH)) {
    say(`Lipsește ${CONFIG_PATH}. Rulează întâi cu --init și completează-l.`);
    return 2;
  }
  const parsed = parseConfig(readFileSync(CONFIG_PATH, "utf8"));
  if (!parsed.ok) {
    say(`${CONFIG_PATH} nu e complet:\n- ${parsed.problems.join("\n- ")}`);
    return 2;
  }
  const { config } = parsed;
  const startedAt = new Date();
  const tag = `PROBA-${stamp(startedAt)}`;
  const redact = redactor([config.password, config.accountEmail, config.probeEmail]);
  const notes: string[] = [];
  const steps = loadSteps(notes);
  const data: RunData = {
    tag,
    category: null,
    product: null,
    orders: {},
    coupon: null,
    page: null,
  };
  const browser = await chromium.launch({ headless: !args.headed });
  try {
    const host = new BrowserHost({
      browser,
      base: new URL(args.server),
      config,
      data,
      downloadDir: path.join(REPORT_DIR, `descarcari-${tag}`),
    });
    say(`Proba ${tag} pe ${args.server}. Verific întâi siguranțele.`);
    const result = await runProbes({
      probes,
      gate: () => safetyGate(host),
      host,
      redact,
      say,
    });
    mkdirSync(REPORT_DIR, { recursive: true });
    const file = path.join(REPORT_DIR, `raport-${tag}.html`);
    writeFileSync(
      file,
      redact(
        buildReport({
          server: args.server,
          tag,
          startedAt,
          result,
          steps,
          notes,
          orders: Object.values(data.orders).filter(Boolean),
        }),
      ),
      "utf8",
    );
    const number = (status: string) =>
      result.outcomes.filter((outcome) => outcome.status === status).length;
    const counts = countSteps(steps);
    say("");
    if (result.stopped.length > 0) say(`OPRIT:\n- ${result.stopped.join("\n- ")}`);
    say(
      `Probe: ${number("trecut")} trecute, ${number("picat")} picate, ${number("sarit")} sărite.`,
    );
    say(
      `Pași din liste: ${counts.automat} automați, ${counts.manual} manuali, ${counts.neaplicabil} care nu se aplică pe server.`,
    );
    say(`Raportul: ${path.resolve(file)}`);
    return result.stopped.length > 0 || number("picat") > 0 ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    say(`Proba nu a putut rula: ${describeError(error)}`);
    process.exitCode = 2;
  },
);
