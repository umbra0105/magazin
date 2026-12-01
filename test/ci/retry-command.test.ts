import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  EXIT_INVALID_ARGUMENTS,
  delayBeforeNextAttempt,
  parseArguments,
  retryCommand,
  runCommand,
} from "../../scripts/ci/retry-command.mjs";

/**
 * `scripts/ci/retry-command.mjs` (mini-faza `ci-instalare-browser`): reîncearcă O COMANDĂ (în CI, DOAR instalarea browserului
 * Playwright). Logica stă în funcții exportate, cu «pornirea unui proces» și «somnul» injectate: testele de decizie nu așteaptă
 * nimic și nu pornesc niciun proces. Câteva teste pornesc procese `node` reale (cod de ieșire, argumente, linia de comandă).
 *
 * NU există timp limită pe încercare și scriptul nu oprește niciodată procesul comenzii: la primul CI real, un proces oprit de
 * script a lăsat în urmă `apt-get` (pornit ca root, prin sudo, deci neatins de un semnal trimis de utilizatorul `runner`),
 * care ținea lockul `dpkg`, iar încercările 2 și 3 au picat pe lock în câteva secunde. O încercare nouă începe deci DOAR după ce
 * cea veche s-a încheiat singură (testul «încercările nu se suprapun»).
 */

type RunResult = { code: number | null; spawnError?: string };

const COMMAND = ["pnpm", "exec", "playwright", "install", "--with-deps", "chromium"];

/** Un «proces» fals: întoarce pe rând rezultatele date și își notează apelurile și ordinea evenimentelor. */
function harness(results: RunResult[]) {
  const runs: Array<{ command: readonly string[] }> = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  const warnings: string[] = [];
  const events: string[] = [];
  let next = 0;
  return {
    runs,
    sleeps,
    logs,
    warnings,
    events,
    deps: {
      run: async (command: readonly string[]): Promise<RunResult> => {
        runs.push({ command });
        events.push(`start ${runs.length}`);
        const result = results[next++];
        if (!result) throw new Error("mai multe încercări decât rezultatele pregătite");
        // procesul «durează»: cedează de câteva ori ciclul de evenimente înainte să se încheie
        for (let i = 0; i < 5; i++) await Promise.resolve();
        events.push(`end ${runs.length}`);
        return result;
      },
      sleep: async (seconds: number) => {
        sleeps.push(seconds);
        events.push(`sleep ${seconds}`);
      },
      log: (line: string) => {
        logs.push(line);
      },
      warn: (message: string) => {
        warnings.push(message);
      },
    },
  };
}

const options = (overrides: Record<string, unknown> = {}) => ({
  attempts: 2,
  delaySeconds: 30,
  command: COMMAND,
  ...overrides,
});

describe("retryCommand: decizia de reîncercare (fără procese reale, fără așteptare)", () => {
  it("succes din prima încercare: o singură rulare, fără pauză, cod 0", async () => {
    const h = harness([{ code: 0 }]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(0);
    expect(h.runs).toHaveLength(1);
    expect(h.runs[0]?.command).toEqual(COMMAND);
    expect(h.sleeps).toEqual([]);
    expect(h.warnings).toEqual([]);
    expect(h.logs.join("\n")).toContain("Încercarea 1 din 2");
    expect(h.logs.join("\n")).toContain("Reușit la încercarea 1 din 2");
  });

  it("eșec apoi succes: două rulări, o pauză (delay × 1), cod 0, un avertisment cu motivul", async () => {
    const h = harness([{ code: 100 }, { code: 0 }]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(0);
    expect(h.runs).toHaveLength(2);
    expect(h.sleeps).toEqual([30]);
    expect(h.warnings).toHaveLength(1);
    expect(h.warnings[0]).toContain("Încercarea 1 din 2");
    expect(h.warnings[0]).toContain("100");
    const logs = h.logs.join("\n");
    expect(logs).toContain("Încercarea 2 din 2");
    expect(logs).toContain("Reușit la încercarea 2 din 2, după 1 eșec");
  });

  it("eșec la toate încercările: ultimul cod, pauze crescătoare exact cele calculate, fără pauză după ultima", async () => {
    const h = harness([{ code: 100 }, { code: 101 }, { code: 102 }]);
    const exit = await retryCommand(options({ attempts: 3, delaySeconds: 10 }), h.deps);
    expect(exit).toBe(102);
    expect(h.runs).toHaveLength(3);
    expect(h.sleeps).toEqual([10, 20]);
    expect(h.warnings).toHaveLength(3);
    expect(h.logs.join("\n")).toContain("Toate cele 3 încercări au eșuat");
  });

  it("numărul de încercări e respectat (nici una în plus, nici una în minus)", async () => {
    for (const attempts of [1, 2, 3, 4, 5]) {
      const failures: RunResult[] = Array.from({ length: attempts }, () => ({ code: 7 }));
      const h = harness(failures);
      const exit = await retryCommand(options({ attempts }), h.deps);
      expect(exit, `attempts=${attempts}`).toBe(7);
      expect(h.runs, `attempts=${attempts}`).toHaveLength(attempts);
      expect(h.sleeps, `attempts=${attempts}`).toHaveLength(attempts - 1);
    }
  });

  it("o singură încercare: fără reîncercare și fără pauză", async () => {
    const h = harness([{ code: 3 }]);
    const exit = await retryCommand(options({ attempts: 1 }), h.deps);
    expect(exit).toBe(3);
    expect(h.runs).toHaveLength(1);
    expect(h.sleeps).toEqual([]);
  });

  it("încercările nu se suprapun: o încercare nouă începe abia după ce cea veche s-a încheiat și după pauză", async () => {
    const h = harness([{ code: 100 }, { code: 0 }]);
    await retryCommand(options(), h.deps);
    expect(h.events).toEqual(["start 1", "end 1", "sleep 30", "start 2", "end 2"]);
  });

  it("un cod de ieșire lipsă (proces încheiat de un semnal) e eșec, nu succes", async () => {
    const h = harness([{ code: null }, { code: 0 }]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(0);
    expect(h.runs).toHaveLength(2);
    expect(h.warnings[0]).toMatch(/Încercarea 1 din 2/);
    const failing = harness([{ code: null }, { code: null }]);
    expect(await retryCommand(options(), failing.deps)).toBe(1);
  });

  it("comanda care nu poate porni (ex. fișier inexistent) nu se reîncearcă: cod 127 din prima", async () => {
    const h = harness([{ code: 127, spawnError: "spawn nope ENOENT" }]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(127);
    expect(h.runs).toHaveLength(1);
    expect(h.sleeps).toEqual([]);
    expect(h.logs.join("\n")).toContain("ENOENT");
  });

  it("comanda se trece NESCHIMBATĂ, cu argumentele cu spații intacte", async () => {
    const command = ["node", "-e", "console.log('a  b')", "două cuvinte", "--attempts", "9"];
    const h = harness([{ code: 0 }]);
    await retryCommand(options({ command }), h.deps);
    expect(h.runs[0]?.command).toEqual(command);
  });

  it("pauza crește cu numărul încercării: delay × n", () => {
    expect(delayBeforeNextAttempt(1, 15)).toBe(15);
    expect(delayBeforeNextAttempt(2, 15)).toBe(30);
    expect(delayBeforeNextAttempt(3, 15)).toBe(45);
    expect(delayBeforeNextAttempt(2, 7)).toBe(14);
  });
});

describe("parseArguments: validare strictă", () => {
  const ok = (argv: string[]) => {
    const parsed = parseArguments(argv);
    if (!parsed.ok) throw new Error(`neașteptat: ${parsed.error}`);
    return parsed.options;
  };
  const bad = (argv: string[]) => {
    const parsed = parseArguments(argv);
    expect(parsed.ok, argv.join(" ")).toBe(false);
    return parsed.ok ? "" : parsed.error;
  };

  it("forma folosită în CI", () => {
    expect(ok(["--attempts", "2", "--delay-seconds", "30", "--", ...COMMAND])).toEqual({
      attempts: 2,
      delaySeconds: 30,
      command: COMMAND,
    });
  });

  it("valori implicite: 3 încercări, 15 s", () => {
    expect(DEFAULTS).toEqual({ attempts: 3, delaySeconds: 15 });
    expect(ok(["--", "node", "-v"])).toEqual({ ...DEFAULTS, command: ["node", "-v"] });
  });

  it("forma `--opțiune=valoare`", () => {
    expect(ok(["--attempts=2", "--delay-seconds=1", "--", "node"])).toMatchObject({
      attempts: 2,
      delaySeconds: 1,
    });
  });

  it("NU există timp limită pe încercare: opțiunea veche e respinsă, în ambele forme", () => {
    expect(bad(["--attempt-timeout-seconds", "150", "--", "node"])).toMatch(/necunoscut/i);
    expect(bad(["--attempt-timeout-seconds=150", "--", "node"])).toMatch(/necunoscut/i);
    expect(bad(["--timeout", "150", "--", "node"])).toMatch(/necunoscut/i);
  });

  it("argumentele comenzii se păstrează întocmai, inclusiv cele care arată a opțiuni sau au spații", () => {
    const command = ["node", "-e", "process.exit(0) // a b", "--attempts", "99", "--", "x y"];
    expect(ok(["--attempts", "2", "--", ...command]).command).toEqual(command);
  });

  it("fără `--` sau fără comandă: eroare", () => {
    expect(bad(["--attempts", "2"])).toMatch(/--/);
    expect(bad(["--attempts", "2", "node"])).toMatch(/--/);
    expect(bad(["--"])).toMatch(/comand/i);
    expect(bad([])).toMatch(/--/);
    expect(bad(["--", ""])).toMatch(/comand/i);
  });

  it("numărul de încercări: doar întreg între 1 și 5", () => {
    for (const value of ["0", "6", "-1", "2.5", "abc", "", "1e1", " 3", "03x"]) {
      bad(["--attempts", value, "--", "node"]);
    }
    for (const value of ["1", "2", "3", "4", "5"]) {
      expect(ok(["--attempts", value, "--", "node"]).attempts).toBe(Number(value));
    }
  });

  it("pauza: întreg pozitiv, cu plafon de 600 s", () => {
    for (const value of ["0", "-5", "1.5", "x", "", "601"]) {
      bad(["--delay-seconds", value, "--", "node"]);
    }
    expect(ok(["--delay-seconds", "600", "--", "node"]).delaySeconds).toBe(600);
  });

  it("opțiune necunoscută, fără valoare sau dublată: eroare", () => {
    bad(["--retries", "3", "--", "node"]);
    bad(["--attempts", "--", "node"]);
    bad(["--attempts"]);
    bad(["--attempts", "2", "--attempts", "3", "--", "node"]);
    bad(["node", "--", "node"]);
  });

  it("codul de ieșire pentru argumente invalide e 2", () => {
    expect(EXIT_INVALID_ARGUMENTS).toBe(2);
  });
});

describe("runCommand: procese reale", () => {
  const node = process.execPath;

  it("întoarce codul de ieșire al procesului", async () => {
    expect(await runCommand([node, "-e", "process.exit(3)"])).toMatchObject({ code: 3 });
    expect(await runCommand([node, "-e", "process.exit(0)"])).toMatchObject({ code: 0 });
  });

  it("așteaptă ca procesul să se încheie SINGUR, oricât ar dura (nu îl oprește)", async () => {
    const started = Date.now();
    const result = await runCommand([node, "-e", "setTimeout(() => process.exit(5), 1500)"]);
    expect(result.code).toBe(5);
    expect(Date.now() - started).toBeGreaterThanOrEqual(1400);
  });

  it("argumentele ajung neschimbate, fără shell: un argument cu spații și caractere de shell rămâne unul singur", async () => {
    const script = "process.exit(process.argv[1] === 'a b; echo $HOME `x` \"q\"' ? 0 : 9)";
    const result = await runCommand([node, "-e", script, 'a b; echo $HOME `x` "q"']);
    expect(result.code).toBe(0);
  });

  it("comanda inexistentă: cod 127 și motivul, fără excepție", async () => {
    const result = await runCommand(["comanda-care-nu-exista-xyz-123"]);
    expect(result.code).toBe(127);
    expect(result.spawnError).toBeTruthy();
  });
});

describe("linia de comandă (proces real, pauze de o secundă)", () => {
  const script = fileURLToPath(new URL("../../scripts/ci/retry-command.mjs", import.meta.url));
  const run = promisify(execFile);

  async function cli(args: string[], env: Record<string, string> = {}) {
    try {
      const { stdout } = await run(process.execPath, [script, ...args], {
        encoding: "utf8",
        windowsHide: true,
        env: { ...process.env, GITHUB_ACTIONS: "", ...env },
      });
      return { code: 0, stdout, stderr: "" };
    } catch (error) {
      const failure = error as { code: number; stdout: string; stderr: string };
      return { code: failure.code, stdout: failure.stdout, stderr: failure.stderr };
    }
  }

  it(
    "demonstrația din PROGRESS: două încercări, ieșire cu codul 3",
    { timeout: 30_000 },
    async () => {
      const result = await cli([
        "--attempts",
        "2",
        "--delay-seconds",
        "1",
        "--",
        process.execPath,
        "-e",
        "process.exit(3)",
      ]);
      expect(result.code).toBe(3);
      expect(result.stdout).toContain("Încercarea 1 din 2");
      expect(result.stdout).toContain("Încercarea 2 din 2");
      expect(result.stdout).toContain("Toate cele 2 încercări au eșuat");
      expect(result.stdout).not.toContain("::warning::");
    },
  );

  it("succes: o singură încercare, cod 0", { timeout: 30_000 }, async () => {
    const result = await cli([
      "--attempts",
      "2",
      "--delay-seconds",
      "1",
      "--",
      process.execPath,
      "-e",
      "process.exit(0)",
    ]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Încercarea 1 din 2");
    expect(result.stdout).not.toContain("Încercarea 2 din 2");
  });

  it(
    "în GitHub Actions, încercările eșuate devin adnotări ::warning::",
    { timeout: 30_000 },
    async () => {
      const result = await cli(
        [
          "--attempts",
          "2",
          "--delay-seconds",
          "1",
          "--",
          process.execPath,
          "-e",
          "process.exit(4)",
        ],
        { GITHUB_ACTIONS: "true" },
      );
      expect(result.code).toBe(4);
      expect(result.stdout).toMatch(/^::warning::.*Încercarea 1 din 2/m);
    },
  );

  it("argumente invalide: cod 2, mesaj pe stderr, nimic rulat", { timeout: 30_000 }, async () => {
    const noCommand = await cli(["--attempts", "2"]);
    expect(noCommand.code).toBe(2);
    expect(noCommand.stderr).toContain("--");
    expect(noCommand.stdout).not.toContain("Încercarea");
    const tooMany = await cli(["--attempts", "9", "--", process.execPath, "-v"]);
    expect(tooMany.code).toBe(2);
    expect(tooMany.stdout).not.toContain("Încercarea");
    const oldOption = await cli(["--attempt-timeout-seconds", "150", "--", process.execPath, "-v"]);
    expect(oldOption.code).toBe(2);
    expect(oldOption.stdout).not.toContain("Încercarea");
  });

  it(
    "o comandă care ține o resursă (lock) și pică singură: încercarea 2 începe după eliberare și reușește",
    { timeout: 30_000 },
    async () => {
      // simulează lockul dpkg: prima încercare ia lockul, durează, pică singură și îl eliberează; a doua îl găsește liber
      const probe = [
        "const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');",
        "const lock = path.join(os.tmpdir(), 'retry-lock-' + process.argv[1]);",
        "const state = lock + '.state';",
        "if (fs.existsSync(lock)) { console.error('lock ocupat'); process.exit(1); }",
        "fs.mkdirSync(lock);",
        "const first = !fs.existsSync(state); fs.writeFileSync(state, '1');",
        "setTimeout(() => { fs.rmdirSync(lock); if (first) process.exit(100); fs.rmSync(state); process.exit(0); }, first ? 1500 : 10);",
      ].join("\n");
      const token = `${process.pid}-${Date.now()}`;
      const result = await cli([
        "--attempts",
        "2",
        "--delay-seconds",
        "1",
        "--",
        process.execPath,
        "-e",
        probe,
        token,
      ]);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("Reușit la încercarea 2 din 2");
    },
  );
});
