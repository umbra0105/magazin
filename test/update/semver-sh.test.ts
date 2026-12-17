/**
 * `scripts/lib/semver.sh` (comparația de versiuni din update.sh) trebuie să dea exact răspunsurile lui
 * `packages/config/src/semver.ts`: același tabel de perechi trece prin amândouă.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compareSemver, isValidSemver } from "../../packages/config/src/semver";
import { root } from "../support/repo-files";

const BASH =
  process.platform === "win32"
    ? ["C:/Program Files/Git/bin/bash.exe", "C:/Program Files (x86)/Git/bin/bash.exe"].find(
        existsSync,
      )
    : "bash";

const VERSIONS = [
  "0.0.1",
  "0.1.0",
  "0.1.1",
  "0.2.0",
  "0.10.0",
  "0.9.0",
  "1.0.0",
  "1.0.0-alpha",
  "1.0.0-alpha.1",
  "1.0.0-alpha.beta",
  "1.0.0-beta",
  "1.0.0-beta.2",
  "1.0.0-beta.11",
  "1.0.0-rc.1",
  "1.0.0+build.5",
  "1.0.0-rc.1+x",
  "2.0.0",
  "10.0.0",
  "99999999999999999999.0.1",
  "99999999999999999998.9.9",
];
const INVALID = [
  "",
  "1",
  "1.2",
  "1.2.3.4",
  "v1.2.3",
  "01.2.3",
  "1.2.3-",
  "1.2.3-01",
  "1.2.3+",
  "a.b.c",
  "1.2.3 ",
];

function bash(script: string) {
  return spawnSync(BASH as string, ["-s"], {
    input: script,
    encoding: "utf8",
    cwd: root,
    env: { ...process.env, LC_ALL: "C" },
    timeout: 120_000,
  });
}

describe("scripts/lib/semver.sh", () => {
  it(
    "compară la fel ca packages/config/src/semver.ts, pe toate perechile",
    { timeout: 60_000 },
    () => {
      const pairs = VERSIONS.flatMap((a) => VERSIONS.map((b) => [a, b] as const));
      const script = [
        `source "${join(root, "scripts/lib/semver.sh").replaceAll("\\", "/")}"`,
        ...pairs.map(([a, b]) => `printf '%s|%s|' '${a}' '${b}'; semver_cmp '${a}' '${b}'`),
      ].join("\n");
      const result = bash(script);
      expect(result.status, result.stderr).toBe(0);
      const lines = result.stdout.trim().split("\n");
      expect(lines).toHaveLength(pairs.length);
      for (const line of lines) {
        const [a, b, got] = line.split("|") as [string, string, string];
        expect(Number(got), `${a} vs ${b}`).toBe(compareSemver(a, b));
      }
    },
  );

  it("recunoaște aceleași versiuni valide și invalide ca varianta TypeScript", () => {
    const all = [...VERSIONS, ...INVALID];
    const script = [
      `source "${join(root, "scripts/lib/semver.sh").replaceAll("\\", "/")}"`,
      ...all.map((v) => `if semver_valid '${v}'; then echo "${v}|1"; else echo "${v}|0"; fi`),
    ].join("\n");
    const result = bash(script);
    expect(result.status, result.stderr).toBe(0);
    for (const line of result.stdout.split("\n").filter(Boolean)) {
      const index = line.lastIndexOf("|");
      const version = line.slice(0, index);
      expect(line.slice(index + 1) === "1", `«${version}»`).toBe(isValidSemver(version));
    }
  });

  it("o versiune invalidă face semver_cmp să iasă cu 2", () => {
    const result = bash(
      `source "${join(root, "scripts/lib/semver.sh").replaceAll("\\", "/")}"; semver_cmp 1.0 1.0.0`,
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Versiune invalidă");
  });
});
