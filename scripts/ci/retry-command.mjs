#!/usr/bin/env node
/**
 * Reîncearcă o COMANDĂ care a picat (mini-faza `ci-instalare-browser`). În CI se folosește DOAR pentru pasul
 * «Instalează browserul Playwright»: descărcarea pachetelor de sistem (fonturi) de la serverul Ubuntu expiră uneori, iar rularea
 * se pierdea fără ca vreun test să fi pornit. NU se folosește pentru teste: reîncercarea testelor ar ascunde teste intermitente
 * (garda din test/architecture/ci-workflow.architecture.test.ts o interzice).
 *
 * Folosire:
 *   node scripts/ci/retry-command.mjs --attempts 2 --delay-seconds 30 -- <comandă și argumente>
 *
 *   --attempts       număr întreg 1–5 (implicit 3)
 *   --delay-seconds  pauza de bază, întreg 1–600 (implicit 15); după încercarea n se așteaptă `delay × n` secunde
 *   --               tot ce urmează e comanda, trecută NESCHIMBATĂ (fără shell intermediar, fără `eval`)
 *
 * NU există timp limită pe încercare și scriptul NU oprește niciodată procesul comenzii: o încercare nouă începe abia după ce
 * cea veche s-a încheiat SINGURĂ. Motivul (dovedit la primul CI real): `playwright install --with-deps` pornește `apt-get` ca
 * root, prin sudo; un semnal trimis de utilizatorul `runner` nu-l atinge, iar un `apt-get` rămas în urmă ține lockul `dpkg`,
 * deci încercările următoare picau pe lock în câteva secunde.
 *
 * Ieșire: 0 la succes; după ultima încercare, codul ultimei comenzi; 2 la argumente invalide; 127 dacă comanda nu poate porni
 * (nu se reîncearcă). Fără dependențe: doar module Node. Pe Windows nu pornește fișiere `.cmd` (fără shell); comanda se dă ca
 * executabil.
 */
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { setTimeout } from "node:timers";
import { fileURLToPath } from "node:url";

export const EXIT_INVALID_ARGUMENTS = 2;
const EXIT_NOT_STARTED = 127;

export const DEFAULTS = Object.freeze({ attempts: 3, delaySeconds: 15 });

const LIMITS = {
  attempts: { min: 1, max: 5, label: "--attempts" },
  delaySeconds: { min: 1, max: 600, label: "--delay-seconds" },
};
const OPTION_KEYS = {
  "--attempts": "attempts",
  "--delay-seconds": "delaySeconds",
};

export const USAGE =
  "Folosire: node scripts/ci/retry-command.mjs [--attempts 1-5] [--delay-seconds 1-600] -- <comandă și argumente>";

/** Pauza de după încercarea `attemptNumber` (numărată de la 1): crește cu numărul încercării. */
export function delayBeforeNextAttempt(attemptNumber, delaySeconds) {
  return delaySeconds * attemptNumber;
}

/**
 * Validează argumentele (fără rotunjiri: doar întregi, în limite).
 * @param {readonly string[]} argv argumentele de după numele scriptului
 * @returns {{ ok: true, options: { attempts: number, delaySeconds: number, command: string[] } } | { ok: false, error: string }}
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
    options: { attempts: values.attempts, delaySeconds: values.delaySeconds, command },
  };
}

/**
 * Rulează comanda cu reîncercări. Procesul și somnul sunt injectate, ca decizia să se poată testa fără să aștepte nimic.
 * @param {{ attempts: number, delaySeconds: number, command: readonly string[] }} options
 * @param {{
 *   run: (command: readonly string[]) => Promise<{ code: number | null, spawnError?: string }>,
 *   sleep: (seconds: number) => Promise<void>,
 *   log: (line: string) => void,
 *   warn: (message: string) => void,
 * }} deps
 * @returns {Promise<number>} codul de ieșire al procesului
 */
export async function retryCommand(options, deps) {
  const { attempts, delaySeconds, command } = options;
  const shown = command
    .map((part) => (/^[\w@%+=:,./-]+$/.test(part) ? part : JSON.stringify(part)))
    .join(" ");

  let lastExit = 1;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    deps.log(`[retry] Încercarea ${attempt} din ${attempts}: ${shown}`);
    // `run` se întoarce abia când procesul s-a încheiat: nicio încercare nu începe cât cea veche mai rulează
    const result = await deps.run(command);

    if (result.spawnError) {
      deps.log(`[retry] Comanda nu a putut porni (${result.spawnError}); nu o reîncerc.`);
      return result.code ?? EXIT_NOT_STARTED;
    }
    if (result.code === 0) {
      deps.log(
        attempt === 1
          ? `[retry] Reușit la încercarea ${attempt} din ${attempts}.`
          : `[retry] Reușit la încercarea ${attempt} din ${attempts}, după ${attempt - 1} ${attempt - 1 === 1 ? "eșec" : "eșecuri"}.`,
      );
      return 0;
    }

    lastExit = result.code === null || result.code === undefined ? 1 : result.code;
    const reason = `a ieșit cu codul ${result.code ?? "necunoscut"}`;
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

const SIGNAL_NUMBERS = { SIGINT: 2, SIGTERM: 15 };

/**
 * Pornește comanda fără shell, cu ieșirea afișată în direct, și așteaptă să se încheie singură. Nu o oprește niciodată.
 * @param {readonly string[]} command
 * @returns {Promise<{ code: number | null, spawnError?: string }>}
 */
export function runCommand(command) {
  return new Promise((resolvePromise) => {
    const [file, ...args] = command;
    let child;
    try {
      child = spawn(file ?? "", args, { stdio: "inherit", shell: false, windowsHide: true });
    } catch (error) {
      resolvePromise({ code: EXIT_NOT_STARTED, spawnError: String(error?.message ?? error) });
      return;
    }
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolvePromise(result);
    };
    child.on("error", (error) => {
      finish({ code: EXIT_NOT_STARTED, spawnError: String(error?.message ?? error) });
    });
    child.on("close", (code, signal) => {
      finish({ code: code ?? (signal ? 128 + (SIGNAL_NUMBERS[signal] ?? 9) : null) });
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
