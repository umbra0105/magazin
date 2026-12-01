import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  EXIT_INVALID_ARGUMENTS,
  EXIT_TIMEOUT,
  delayBeforeNextAttempt,
  parseArguments,
  retryCommand,
  runCommand,
} from "../../scripts/ci/retry-command.mjs";

/**
 * `scripts/ci/retry-command.mjs` (mini-faza `ci-instalare-browser`): reîncearcă O COMANDĂ (în CI, DOAR instalarea browserului
 * Playwright). Logica stă în funcții exportate, cu «pornirea unui proces» și «somnul» injectate: testele de decizie nu așteaptă
 * nimic și nu pornesc niciun proces. Câteva teste pornesc procese `node` reale (cod de ieșire, timp limită, procese-copil, linia
 * de comandă), fiecare de cel mult câteva secunde.
 */

type RunResult = {
  code: number | null;
  timedOut: boolean;
  spawnError?: string;
  interruptedBy?: string;
};

const COMMAND = ["pnpm", "exec", "playwright", "install", "--with-deps", "chromium"];

/** Un «proces» fals: întoarce pe rând rezultatele date și își notează apelurile. */
function harness(results: RunResult[]) {
  const runs: Array<{ command: readonly string[]; timeoutSeconds: number | null }> = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  const warnings: string[] = [];
  let next = 0;
  return {
    runs,
    sleeps,
    logs,
    warnings,
    deps: {
      run: async (
        command: readonly string[],
        timeoutSeconds: number | null,
      ): Promise<RunResult> => {
        runs.push({ command, timeoutSeconds });
        const result = results[next++];
        if (!result) throw new Error("mai multe încercări decât rezultatele pregătite");
        return result;
      },
      sleep: async (seconds: number) => {
        sleeps.push(seconds);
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
  attempts: 3,
  delaySeconds: 15,
  attemptTimeoutSeconds: 150,
  command: COMMAND,
  ...overrides,
});

describe("retryCommand: decizia de reîncercare (fără procese reale, fără așteptare)", () => {
  it("succes din prima încercare: o singură rulare, fără pauză, cod 0", async () => {
    const h = harness([{ code: 0, timedOut: false }]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(0);
    expect(h.runs).toHaveLength(1);
    expect(h.runs[0]?.command).toEqual(COMMAND);
    expect(h.runs[0]?.timeoutSeconds).toBe(150);
    expect(h.sleeps).toEqual([]);
    expect(h.warnings).toEqual([]);
    expect(h.logs.join("\n")).toContain("Încercarea 1 din 3");
    expect(h.logs.join("\n")).toContain("Reușit la încercarea 1 din 3");
  });

  it("eșec apoi succes: două rulări, o pauză (delay × 1), cod 0, un avertisment cu motivul", async () => {
    const h = harness([
      { code: 100, timedOut: false },
      { code: 0, timedOut: false },
    ]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(0);
    expect(h.runs).toHaveLength(2);
    expect(h.sleeps).toEqual([15]);
    expect(h.warnings).toHaveLength(1);
    expect(h.warnings[0]).toContain("Încercarea 1 din 3");
    expect(h.warnings[0]).toContain("100");
    const logs = h.logs.join("\n");
    expect(logs).toContain("Încercarea 2 din 3");
    expect(logs).toContain("Reușit la încercarea 2 din 3");
  });

  it("eșec la toate încercările: ultimul cod, pauze crescătoare exact cele calculate, fără pauză după ultima", async () => {
    const h = harness([
      { code: 100, timedOut: false },
      { code: 101, timedOut: false },
      { code: 102, timedOut: false },
    ]);
    const exit = await retryCommand(options({ delaySeconds: 10 }), h.deps);
    expect(exit).toBe(102);
    expect(h.runs).toHaveLength(3);
    expect(h.sleeps).toEqual([10, 20]);
    expect(h.warnings).toHaveLength(3);
    expect(h.logs.join("\n")).toContain("Toate cele 3 încercări au eșuat");
  });

  it("numărul de încercări e respectat (nici una în plus, nici una în minus)", async () => {
    for (const attempts of [1, 2, 4, 5]) {
      const failures: RunResult[] = Array.from({ length: attempts }, () => ({
        code: 7,
        timedOut: false,
      }));
      const h = harness(failures);
      const exit = await retryCommand(options({ attempts }), h.deps);
      expect(exit, `attempts=${attempts}`).toBe(7);
      expect(h.runs, `attempts=${attempts}`).toHaveLength(attempts);
      expect(h.sleeps, `attempts=${attempts}`).toHaveLength(attempts - 1);
    }
  });

  it("o singură încercare: fără reîncercare și fără pauză", async () => {
    const h = harness([{ code: 3, timedOut: false }]);
    const exit = await retryCommand(options({ attempts: 1 }), h.deps);
    expect(exit).toBe(3);
    expect(h.runs).toHaveLength(1);
    expect(h.sleeps).toEqual([]);
  });

  it("depășirea timpului e tratată ca eșec: se reîncearcă, iar mesajul spune timpul limită", async () => {
    const h = harness([
      { code: null, timedOut: true },
      { code: 0, timedOut: false },
    ]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(0);
    expect(h.runs).toHaveLength(2);
    expect(h.sleeps).toEqual([15]);
    expect(h.warnings[0]).toContain("150");
    expect(h.warnings[0]).toMatch(/timp/i);
  });

  it("depășire de timp la toate încercările: cod distinct (124), pauzele calculate", async () => {
    const h = harness([
      { code: null, timedOut: true },
      { code: null, timedOut: true },
      { code: null, timedOut: true },
    ]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(EXIT_TIMEOUT);
    expect(EXIT_TIMEOUT).toBe(124);
    expect(h.sleeps).toEqual([15, 30]);
  });

  it("un proces oprit la timp, chiar dacă a apucat să iasă cu 0, NU e succes", async () => {
    const h = harness([
      { code: 0, timedOut: true },
      { code: 0, timedOut: false },
    ]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(0);
    expect(h.runs).toHaveLength(2);
  });

  it("fără timp limită pe încercare (null) se trimite null mai departe", async () => {
    const h = harness([{ code: 0, timedOut: false }]);
    await retryCommand(options({ attemptTimeoutSeconds: null }), h.deps);
    expect(h.runs[0]?.timeoutSeconds).toBeNull();
  });

  it("comanda care nu poate porni (ex. fișier inexistent) nu se reîncearcă: cod 127 din prima", async () => {
    const h = harness([{ code: 127, timedOut: false, spawnError: "spawn nope ENOENT" }]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(127);
    expect(h.runs).toHaveLength(1);
    expect(h.sleeps).toEqual([]);
    expect(h.logs.join("\n")).toContain("ENOENT");
  });

  it("o oprire din afară (SIGTERM la job anulat) încheie imediat, fără reîncercare", async () => {
    const h = harness([{ code: 143, timedOut: false, interruptedBy: "SIGTERM" }]);
    const exit = await retryCommand(options(), h.deps);
    expect(exit).toBe(143);
    expect(h.runs).toHaveLength(1);
    expect(h.sleeps).toEqual([]);
  });

  it("comanda se trece NESCHIMBATĂ, cu argumentele cu spații intacte", async () => {
    const command = ["node", "-e", "console.log('a  b')", "două cuvinte", "--attempts", "9"];
    const h = harness([{ code: 0, timedOut: false }]);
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
    expect(
      ok([
        "--attempts",
        "3",
        "--delay-seconds",
        "15",
        "--attempt-timeout-seconds",
        "150",
        "--",
        ...COMMAND,
      ]),
    ).toEqual({ attempts: 3, delaySeconds: 15, attemptTimeoutSeconds: 150, command: COMMAND });
  });

  it("valori implicite: 3 încercări, 15 s, fără timp limită", () => {
    expect(DEFAULTS).toEqual({ attempts: 3, delaySeconds: 15, attemptTimeoutSeconds: null });
    expect(ok(["--", "node", "-v"])).toEqual({ ...DEFAULTS, command: ["node", "-v"] });
  });

  it("forma `--opțiune=valoare`", () => {
    expect(ok(["--attempts=2", "--delay-seconds=1", "--", "node"])).toMatchObject({
      attempts: 2,
      delaySeconds: 1,
    });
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

  it("pauza și timpul limită: întregi pozitive, cu plafon", () => {
    for (const value of ["0", "-5", "1.5", "x", "", "601"]) {
      bad(["--delay-seconds", value, "--", "node"]);
    }
    for (const value of ["0", "-5", "1.5", "x", "", "3601"]) {
      bad(["--attempt-timeout-seconds", value, "--", "node"]);
    }
    expect(ok(["--delay-seconds", "600", "--", "node"]).delaySeconds).toBe(600);
    expect(ok(["--attempt-timeout-seconds", "3600", "--", "node"]).attemptTimeoutSeconds).toBe(
      3600,
    );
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
    expect(await runCommand([node, "-e", "process.exit(3)"], null)).toMatchObject({
      code: 3,
      timedOut: false,
    });
    expect(await runCommand([node, "-e", "process.exit(0)"], null)).toMatchObject({
      code: 0,
      timedOut: false,
    });
  });

  it("argumentele ajung neschimbate, fără shell: un argument cu spații și caractere de shell rămâne unul singur", async () => {
    const script = "process.exit(process.argv[1] === 'a b; echo $HOME `x` \"q\"' ? 0 : 9)";
    const result = await runCommand([node, "-e", script, 'a b; echo $HOME `x` "q"'], null);
    expect(result.code).toBe(0);
  });

  it("comanda inexistentă: cod 127 și motivul, fără excepție", async () => {
    const result = await runCommand(["comanda-care-nu-exista-xyz-123"], null);
    expect(result.code).toBe(127);
    expect(result.spawnError).toBeTruthy();
    expect(result.timedOut).toBe(false);
  });

  it(
    "depășirea timpului oprește procesul și îl marchează timedOut",
    { timeout: 20_000 },
    async () => {
      const started = Date.now();
      const result = await runCommand([node, "-e", "setInterval(() => {}, 1000)"], 1);
      expect(result.timedOut).toBe(true);
      expect(Date.now() - started).toBeLessThan(4500);
    },
  );

  it(
    "depășirea timpului oprește și procesele-copil ale comenzii (nu rămâne nimic care ține blocate resursele)",
    { timeout: 30_000 },
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "retry-command-"));
      const pidFile = join(dir, "child.pid");
      const parent = [
        "const { spawn } = require('node:child_process');",
        "const { writeFileSync } = require('node:fs');",
        "const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });",
        `writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));`,
        "setInterval(() => {}, 1000);",
      ].join("\n");
      try {
        const result = await runCommand([node, "-e", parent], 3);
        expect(result.timedOut).toBe(true);
        expect(existsSync(pidFile), "procesul-părinte n-a apucat să pornească copilul").toBe(true);
        const childPid = Number(readFileSync(pidFile, "utf8"));
        expect(childPid).toBeGreaterThan(0);
        let alive = true;
        for (let i = 0; i < 40 && alive; i++) {
          try {
            process.kill(childPid, 0);
            await new Promise((resolve) => setTimeout(resolve, 100));
          } catch {
            alive = false;
          }
        }
        expect(alive, "procesul-copil era încă pornit după oprire").toBe(false);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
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
  });
});
