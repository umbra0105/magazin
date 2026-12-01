#!/usr/bin/env node
/**
 * Reîncearcă o COMANDĂ care a picat (mini-faza `ci-instalare-browser`). În CI se folosește DOAR pentru pasul
 * «Instalează browserul Playwright»: descărcarea pachetelor de sistem (fonturi) de la serverul Ubuntu expiră uneori, iar rularea
 * se pierdea fără ca vreun test să fi pornit. NU se folosește pentru teste: reîncercarea testelor ar ascunde teste intermitente
 * (garda din test/architecture/ci-workflow.architecture.test.ts o interzice).
 *
 * Folosire:
 *   node scripts/ci/retry-command.mjs --attempts 3 --delay-seconds 15 --attempt-timeout-seconds 150 -- <comandă și argumente>
 *
 *   --attempts                 număr întreg 1–5 (implicit 3)
 *   --delay-seconds            pauza de bază, întreg 1–600 (implicit 15); după încercarea n se așteaptă `delay × n` secunde
 *   --attempt-timeout-seconds  timpul limită al unei încercări, întreg 1–3600 (implicit: fără limită); la depășire, procesul și
 *                              copiii lui se opresc, iar încercarea se socotește eșuată
 *   --                         tot ce urmează e comanda, trecută NESCHIMBATĂ (fără shell intermediar, fără `eval`)
 *
 * Ieșire: 0 la succes; după ultima încercare, codul ultimei comenzi (124 dacă ultima s-a oprit din cauza timpului limită);
 * 2 la argumente invalide; 127 dacă comanda nu poate porni (nu se reîncearcă); 128 + semnalul dacă job-ul e oprit din afară.
 * Fără dependențe: doar module Node. Pe Windows nu pornește fișiere `.cmd` (fără shell); comanda se dă ca executabil.
 */
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { clearTimeout, setTimeout } from "node:timers";
import { fileURLToPath } from "node:url";

export const EXIT_INVALID_ARGUMENTS = 2;
/** Același cod ca `timeout` din GNU coreutils. */
export const EXIT_TIMEOUT = 124;
const EXIT_NOT_STARTED = 127;

export const DEFAULTS = Object.freeze({
  attempts: 3,
  delaySeconds: 15,
  attemptTimeoutSeconds: null,
});

const LIMITS = {
  attempts: { min: 1, max: 5, label: "--attempts" },
  delaySeconds: { min: 1, max: 600, label: "--delay-seconds" },
  attemptTimeoutSeconds: { min: 1, max: 3600, label: "--attempt-timeout-seconds" },
};
const OPTION_KEYS = {
  "--attempts": "attempts",
  "--delay-seconds": "delaySeconds",
  "--attempt-timeout-seconds": "attemptTimeoutSeconds",
};

export const USAGE =
  "Folosire: node scripts/ci/retry-command.mjs [--attempts 1-5] [--delay-seconds 1-600] " +
  "[--attempt-timeout-seconds 1-3600] -- <comandă și argumente>";

/** Pauza de după încercarea `attemptNumber` (numărată de la 1): crește cu numărul încercării. */
export function delayBeforeNextAttempt(attemptNumber, delaySeconds) {
  return delaySeconds * attemptNumber;
}

/**
 * Validează argumentele (fără valori implicite ascunse și fără rotunjiri: doar întregi, în limite).
 * @param {readonly string[]} argv argumentele de după numele scriptului
 * @returns {{ ok: true, options: { attempts: number, delaySeconds: number, attemptTimeoutSeconds: number | null, command: string[] } } | { ok: false, error: string }}
 */
export function parseArguments(argv) {
  const separator = argv.indexOf("--");
  if (separator < 0) {
    return { ok: false, error: "lipsește `--` înaintea comenzii care se rulează." };
  }
  const command = argv.slice(separator + 1);
  if (command.length === 0 || command[0] === "") {
    return { ok: false, error: "lipsește comanda de după `--`." };
  }

  const values = { ...DEFAULTS };
  const seen = new Set();
  const head = argv.slice(0, separator);
  for (let index = 0; index < head.length; index += 1) {
    const token = head[index] ?? "";
    const equals = token.indexOf("=");
    const name = equals >= 0 ? token.slice(0, equals) : token;
    const key = Object.hasOwn(OPTION_KEYS, name) ? OPTION_KEYS[name] : null;
    if (key === null) return { ok: false, error: `opțiune necunoscută: «${token}».` };
    if (seen.has(key)) return { ok: false, error: `opțiunea ${name} apare de două ori.` };
    seen.add(key);

    let raw;
    if (equals >= 0) raw = token.slice(equals + 1);
    else {
      index += 1;
      raw = head[index];
      if (raw === undefined) return { ok: false, error: `opțiunea ${name} cere o valoare.` };
    }
    const { min, max, label } = LIMITS[key];
    if (!/^[0-9]+$/.test(raw) || Number(raw) < min || Number(raw) > max) {
      return {
        ok: false,
        error: `${label} trebuie să fie un număr întreg între ${min} și ${max} (primit: «${raw}»).`,
      };
    }
    values[key] = Number(raw);
  }

  return {
    ok: true,
    options: {
      attempts: values.attempts,
      delaySeconds: values.delaySeconds,
      attemptTimeoutSeconds: values.attemptTimeoutSeconds,
      command,
    },
  };
}

/** Motivul eșecului unei încercări, în cuvinte, pentru jurnal. */
function describeFailure(result, attemptTimeoutSeconds) {
  if (result.timedOut) {
    return `a depășit timpul limită de ${attemptTimeoutSeconds} s și a fost oprită`;
  }
  return `a ieșit cu codul ${result.code ?? "necunoscut"}`;
}

/** Codul de ieșire al unei încercări eșuate. */
function failureCode(result) {
  if (result.timedOut) return EXIT_TIMEOUT;
  return result.code === null || result.code === undefined || result.code === 0 ? 1 : result.code;
}

/**
 * Rulează comanda cu reîncercări. Procesul și somnul sunt injectate, ca decizia să se poată testa fără să aștepte nimic.
 * @param {{ attempts: number, delaySeconds: number, attemptTimeoutSeconds: number | null, command: readonly string[] }} options
 * @param {{
 *   run: (command: readonly string[], timeoutSeconds: number | null) => Promise<{ code: number | null, timedOut: boolean, spawnError?: string, interruptedBy?: string }>,
 *   sleep: (seconds: number) => Promise<void>,
 *   log: (line: string) => void,
 *   warn: (message: string) => void,
 * }} deps
 * @returns {Promise<number>} codul de ieșire al procesului
 */
export async function retryCommand(options, deps) {
  const { attempts, delaySeconds, attemptTimeoutSeconds, command } = options;
  const shown = command
    .map((part) => (/^[\w@%+=:,./-]+$/.test(part) ? part : JSON.stringify(part)))
    .join(" ");
  const limit =
    attemptTimeoutSeconds === null ? "fără timp limită" : `timp limită ${attemptTimeoutSeconds} s`;

  let lastExit = 1;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    deps.log(`[retry] Încercarea ${attempt} din ${attempts} (${limit}): ${shown}`);
    const result = await deps.run(command, attemptTimeoutSeconds);

    if (result.interruptedBy) {
      deps.log(`[retry] Oprit din afară (${result.interruptedBy}); nu mai reîncerc.`);
      return result.code ?? 1;
    }
    if (result.spawnError) {
      deps.log(`[retry] Comanda nu a putut porni (${result.spawnError}); nu o reîncerc.`);
      return result.code ?? EXIT_NOT_STARTED;
    }
    if (!result.timedOut && result.code === 0) {
      deps.log(
        attempt === 1
          ? `[retry] Reușit la încercarea ${attempt} din ${attempts}.`
          : `[retry] Reușit la încercarea ${attempt} din ${attempts}, după ${attempt - 1} ${attempt - 1 === 1 ? "eșec" : "eșecuri"}.`,
      );
      return 0;
    }

    lastExit = failureCode(result);
    const reason = describeFailure(result, attemptTimeoutSeconds);
    if (attempt < attempts) {
      const pause = delayBeforeNextAttempt(attempt, delaySeconds);
      deps.warn(`Încercarea ${attempt} din ${attempts} ${reason}. Reîncerc peste ${pause} s.`);
      deps.log(`[retry] Aștept ${pause} s înainte de încercarea ${attempt + 1} din ${attempts}.`);
      await deps.sleep(pause);
    } else {
      deps.warn(`Încercarea ${attempt} din ${attempts} ${reason}. Nu mai sunt încercări.`);
    }
  }
  deps.log(`[retry] Toate cele ${attempts} încercări au eșuat; ies cu codul ${lastExit}.`);
  return lastExit;
}

/** Oprește procesul și toți descendenții lui (grupul de procese pe POSIX, `taskkill /T` pe Windows). */
function killProcessTree(child, signal) {
  if (child.pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // procesul a ieșit între timp
    }
  }
}

const SIGNAL_NUMBERS = { SIGINT: 2, SIGTERM: 15 };

/**
 * Pornește comanda fără shell, cu ieșirea afișată în direct. La depășirea timpului oprește procesul și copiii lui.
 * @param {readonly string[]} command
 * @param {number | null} timeoutSeconds
 * @returns {Promise<{ code: number | null, timedOut: boolean, spawnError?: string, interruptedBy?: string }>}
 */
export function runCommand(command, timeoutSeconds) {
  return new Promise((resolvePromise) => {
    const [file, ...args] = command;
    let child;
    try {
      child = spawn(file ?? "", args, {
        stdio: "inherit",
        shell: false,
        windowsHide: true,
        // propriul grup de procese pe POSIX, ca la timp limită să putem opri și copiii (apt-get pornit de Playwright)
        detached: process.platform !== "win32",
      });
    } catch (error) {
      resolvePromise({
        code: EXIT_NOT_STARTED,
        timedOut: false,
        spawnError: String(error?.message ?? error),
      });
      return;
    }

    let timedOut = false;
    let interruptedBy;
    let settled = false;
    let timer = null;
    let killTimer = null;
    const forward = (signal) => () => {
      interruptedBy = signal;
      killProcessTree(child, "SIGTERM");
    };
    const onInt = forward("SIGINT");
    const onTerm = forward("SIGTERM");

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      process.off("SIGINT", onInt);
      process.off("SIGTERM", onTerm);
      resolvePromise(result);
    };

    process.on("SIGINT", onInt);
    process.on("SIGTERM", onTerm);

    if (timeoutSeconds !== null) {
      timer = setTimeout(() => {
        timedOut = true;
        killProcessTree(child, "SIGTERM");
        // dacă nu se oprește frumos în 5 secunde, se oprește cu forța
        killTimer = setTimeout(() => killProcessTree(child, "SIGKILL"), 5000);
      }, timeoutSeconds * 1000);
    }

    child.on("error", (error) => {
      finish({
        code: EXIT_NOT_STARTED,
        timedOut: false,
        spawnError: String(error?.message ?? error),
      });
    });
    child.on("close", (code, signal) => {
      const signalCode = signal ? 128 + (SIGNAL_NUMBERS[signal] ?? 9) : null;
      if (interruptedBy) {
        finish({
          code: signalCode ?? code ?? 128 + (SIGNAL_NUMBERS[interruptedBy] ?? 15),
          timedOut,
          interruptedBy,
        });
      } else {
        finish({ code: code ?? signalCode, timedOut });
      }
    });
  });
}

/** Adnotările `::warning::` apar în rezumatul rulării din GitHub; în rest, un rând obișnuit. */
function makeWarn(inGithubActions) {
  return (message) => {
    if (inGithubActions) {
      const escaped = message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
      console.log(`::warning::${escaped}`);
    } else {
      console.log(`[retry] AVERTISMENT: ${message}`);
    }
  };
}

async function main() {
  const parsed = parseArguments(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`Eroare: ${parsed.error}\n${USAGE}`);
    return EXIT_INVALID_ARGUMENTS;
  }
  return retryCommand(parsed.options, {
    run: runCommand,
    sleep: (seconds) => new Promise((resolvePromise) => setTimeout(resolvePromise, seconds * 1000)),
    log: (line) => console.log(line),
    warn: makeWarn(process.env.GITHUB_ACTIONS === "true"),
  });
}

// Se pornește doar când e rulat direct (nu la `import` din teste).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error);
      process.exitCode = 1;
    },
  );
}
