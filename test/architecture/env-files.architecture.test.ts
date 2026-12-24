/**
 * Fișierele de mediu din depozit (Faza 18b). Poarta de îmbinare respinge orice fișier al cărui nume începe cu `.env` în
 * diferența unei faze (e păzitul secretelor), deci exemplul pachetului de producție stă la `docker/env.production.example`,
 * iar depozitul nu are alt fișier `.env*` decât cel din `main`. Testul rulează `git`, nu Docker.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { read, root } from "../support/repo-files";

/** Fișierele urmărite sau noi (nu ignorate) din depozit. */
function trackedFiles(): string[] {
  const result = spawnSync("git", ["ls-files", "-co", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.split("\n").filter(Boolean);
}

/** Singurul fișier `.env*` din `main` la începutul fazei 18b. */
const ENV_FILES_IN_MAIN = [".env.example"];
/** Numele vechi al exemplului, scris în bucăți: acest fișier nu trebuie să-l conțină. */
const OLD_EXAMPLE_NAME = [".env", ".production", ".example"].join("");
const EXAMPLE = "docker/env.production.example";

const TEXT =
  /\.(ts|tsx|mts|cts|js|mjs|cjs|json|md|yml|yaml|sh|css|prisma|sql|txt|example|ps1)$|(^|\/)(Dockerfile|Caddyfile|\.[a-z]+)$|\.Caddyfile$/;

describe("fișierele .env din depozit", () => {
  it("niciun fișier al cărui nume începe cu `.env` în afară de cele din main", () => {
    const envNamed = trackedFiles().filter((path) => /^\.env/.test(path.split("/").pop() ?? ""));
    expect(envNamed.sort()).toEqual([...ENV_FILES_IN_MAIN].sort());
  });

  it("nicio referință la numele vechi al exemplului, în tot depozitul (cod, teste, documente, note)", () => {
    const found = trackedFiles()
      .filter(
        (path) => TEXT.test(path) && !path.startsWith("vendor/") && existsSync(join(root, path)),
      )
      .filter((path) => statSync(join(root, path)).size < 2_000_000)
      .filter((path) => readFileSync(join(root, path), "utf8").includes(OLD_EXAMPLE_NAME));
    expect(found).toEqual([]);
  });
});

describe("docker/env.production.example", () => {
  const example = () => read(EXAMPLE);
  const variables = (text: string): Record<string, string> =>
    Object.fromEntries(
      text
        .split("\n")
        .map((line) => /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line))
        .filter((match): match is RegExpExecArray => match !== null)
        .map((match) => [match[1] ?? "", match[2] ?? ""]),
    );

  it("există", () => {
    expect(existsSync(join(root, EXAMPLE))).toBe(true);
  });

  it("install.sh scrie exact variabilele din exemplu (același set de nume), cu secretele generate în locul celor goale", () => {
    const bash =
      process.platform === "win32"
        ? ["C:/Program Files/Git/bin/bash.exe", "C:/Program Files (x86)/Git/bin/bash.exe"].find(
            existsSync,
          )
        : "bash";
    expect(bash, "bash").toBeDefined();
    const dir = mkdtempSync(join(tmpdir(), "ecom-env-example-"));
    const file = join(dir, "generat.env");
    const result = spawnSync(
      bash as string,
      [
        join(root, "scripts/install.sh"),
        "--write-env-only",
        "--domain",
        "magazin.exemplu.ro",
        "--env-file",
        file,
      ],
      { encoding: "utf8", cwd: root },
    );
    expect(result.status, result.stderr).toBe(0);
    const generated = variables(readFileSync(file, "utf8"));
    rmSync(dir, { recursive: true, force: true });
    const names = Object.keys(variables(example())).sort();
    expect(Object.keys(generated).sort()).toEqual(names);
    for (const secret of [
      "APP_KEY",
      "POSTGRES_PASSWORD",
      "APP_DB_PASSWORD",
      "REDIS_PASSWORD",
      "INSTALL_CODE",
    ]) {
      expect(variables(example())[secret], secret).toBe("");
      expect(generated[secret], secret).not.toBe("");
    }
  }, 60_000);

  it("nu conține secrete: cheile secrete goale și nicio valoare care arată a cheie generată", () => {
    const values = variables(example());
    for (const [name, value] of Object.entries(values)) {
      if (/PASSWORD|SECRET|APP_KEY|TOKEN|DSN|INSTALL_CODE/.test(name)) expect(value, name).toBe("");
      expect(value, name).not.toMatch(/^[A-Za-z0-9+/=_-]{24,}$/);
    }
    expect(example()).not.toMatch(/[0-9a-f]{32,}/);
  });
});
