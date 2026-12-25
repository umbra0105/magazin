/**
 * `backup.sh` la eșec: în folderul copiilor nu rămâne nimic neterminat (arhivă, sumă de control sau cheie), iar copiile bune
 * de dinainte nu se ating. Rulează pe docker-ul FALS al testelor de actualizare, cu unelte false (`tar`, `sha256sum`, `mv`)
 * care strică exact pasul cerut.
 */
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PROJECT, makeWorld, type World } from "./update-harness";
import { TIMEOUT } from "./update-scenarios";

const posix = (value: string): string => value.replaceAll("\\", "/");

const worlds: World[] = [];
afterEach(() => {
  while (worlds.length > 0) worlds.pop()?.cleanup();
});

/** Unelte false: delegă la cele reale, mai puțin la pasul cerut prin `FAKE_BREAK`. */
const TOOLS: Record<string, string> = {
  tar: `#!/usr/bin/env bash
real="$(PATH=/usr/bin:/bin command -v tar)"
args=("$@")
for ((i = 0; i < \${#args[@]}; i++)); do
  if [ "\${args[$i]}" = "-czf" ]; then
    target="\${args[$((i + 1))]}"
    case "\${FAKE_BREAK:-}" in
      disc_plin) printf 'jumatate' >"$target"; echo "tar: No space left on device" >&2; exit 2 ;;
      intrerupt) printf 'jumatate' >"$target"; kill -TERM "$PPID"; sleep 1; exit 1 ;;
      continut)
        "$real" --force-local -C "\${args[$((i - 1))]}" -czf "$target" MANIFEST.txt
        exit 0
        ;;
    esac
  fi
done
exec "$real" "$@"
`,
  sha256sum: `#!/usr/bin/env bash
real="$(PATH=/usr/bin:/bin command -v sha256sum)"
if [ "\${FAKE_BREAK:-}" = "suma" ]; then
  for a in "$@"; do case "$a" in *.tar.gz) echo "sha256sum: eroare de citire" >&2; exit 1 ;; esac; done
fi
exec "$real" "$@"
`,
  mv: `#!/usr/bin/env bash
real="$(PATH=/usr/bin:/bin command -v mv)"
last="\${@: -1}"
case "\${FAKE_BREAK:-}:$last" in
  mutare_arhiva:*/ecom-backup-*.tar.gz) echo "mv: eroare" >&2; exit 1 ;;
  mutare_cheie:*/app-key-*.txt) echo "mv: eroare" >&2; exit 1 ;;
esac
exec "$real" "$@"
`,
};

function setup() {
  const world = makeWorld();
  worlds.push(world);
  for (const [name, text] of Object.entries(TOOLS)) {
    const path = join(world.dir, "bin", name);
    writeFileSync(path, text);
    chmodSync(path, 0o755);
  }
  const out = join(world.dir, "copii");
  const keys = join(out, "chei");
  mkdirSync(keys, { recursive: true });
  // o copie bună de dinainte, cu suma și cheia ei
  writeFileSync(join(out, "ecom-backup-20200101-000000.tar.gz"), "copie bună");
  writeFileSync(join(out, "ecom-backup-20200101-000000.tar.gz.sha256"), "suma bună\n");
  writeFileSync(join(keys, "app-key-20200101-000000.txt"), "cheie bună\n");
  const common = ["--project", PROJECT, "--env-file", posix(world.envFile)];
  const backup = (breakAt?: string) =>
    world.run(
      "backup.sh",
      [...common, "--out", posix(out), "--key-out", posix(keys)],
      breakAt ? { FAKE_BREAK: breakAt } : {},
    );
  const daily = (args: string[] = [], breakAt?: string) =>
    world.run(
      "backup-daily.sh",
      [...common, "--out", posix(out), ...args],
      breakAt ? { FAKE_BREAK: breakAt } : {},
    );
  const listing = () => ({
    out: readdirSync(out)
      .filter((name) => name !== "chei")
      .sort(),
    keys: readdirSync(keys).sort(),
  });
  return { world, out, keys, backup, daily, listing };
}

const GOOD = {
  out: ["ecom-backup-20200101-000000.tar.gz", "ecom-backup-20200101-000000.tar.gz.sha256"],
  keys: ["app-key-20200101-000000.txt"],
};

describe("backup.sh: o copie reușită", { timeout: TIMEOUT }, () => {
  it("lasă arhiva, suma ei și cheia; nimic temporar", () => {
    const f = setup();
    const result = f.backup();
    expect(result.status, result.output).toBe(0);
    const after = f.listing();
    expect(after.out).toHaveLength(4);
    expect(after.keys).toHaveLength(2);
    expect([...after.out, ...after.keys].filter((name) => name.startsWith("."))).toEqual([]);
    const archive = after.out.find((n) => n.endsWith(".tar.gz") && !n.includes("2020"))!;
    expect(result.stdout).toContain(`ARHIVA=${posix(f.out)}/${archive}`);
    expect(readFileSync(join(f.out, `${archive}.sha256`), "utf8")).toMatch(
      new RegExp(`^[0-9a-f]{64}  ${archive}\\n$`),
    );
  });
});

describe(
  "backup.sh: la eșec nu rămâne nimic neterminat, iar copiile bune stau",
  { timeout: TIMEOUT },
  () => {
    it.each([
      ["disc plin în timpul arhivării", "disc_plin"],
      ["întrerupere în timpul arhivării", "intrerupt"],
      ["arhivă fără cele trei fișiere", "continut"],
      ["suma de control nu se poate calcula", "suma"],
      ["cheia nu se poate muta la loc", "mutare_cheie"],
      ["arhiva nu se poate muta la loc", "mutare_arhiva"],
    ])("%s", (_name, breakAt) => {
      const f = setup();
      const result = f.backup(breakAt);
      expect(result.status, result.output).not.toBe(0);
      expect(result.stdout).not.toContain("ARHIVA=");
      expect(f.listing()).toEqual(GOOD);
      expect(readFileSync(join(f.out, "ecom-backup-20200101-000000.tar.gz"), "utf8")).toBe(
        "copie bună",
      );
    });
  },
);

describe("backup-daily.sh", { timeout: TIMEOUT }, () => {
  it("un folder care nu se poate crea dă «Eroare» pe înțeles, nu doar mesajul lui mkdir", () => {
    const f = setup();
    // sub un FIȘIER nu se poate face folder, pe orice sistem
    const result = f.daily(["--out", `${posix(f.world.envFile)}/copii`]);
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toContain("Eroare: Nu pot crea folderul copiilor");
    expect(f.listing()).toEqual(GOOD);
  });

  it("o copie eșuată nu șterge copiile bune, nici cu --keep 1", () => {
    const f = setup();
    const result = f.daily(["--keep", "1"], "disc_plin");
    expect(result.status, result.output).not.toBe(0);
    expect(f.listing()).toEqual(GOOD);
  });

  it("șterge resturile vechi ale unei copii omorâte (nu pe cele de azi)", () => {
    const f = setup();
    const old = join(f.out, ".partial-ecom-backup-20200202-000000.tar.gz");
    const oldKey = join(f.keys, ".partial-app-key-20200202-000000.txt");
    const recent = join(f.out, ".partial-ecom-backup-20200303-000000.tar.gz");
    for (const path of [old, oldKey, recent]) writeFileSync(path, "rest");
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3_600_000);
    utimesSync(old, twoDaysAgo, twoDaysAgo);
    utimesSync(oldKey, twoDaysAgo, twoDaysAgo);
    const result = f.daily();
    expect(result.status, result.output).toBe(0);
    expect(existsSync(old)).toBe(false);
    expect(existsSync(oldKey)).toBe(false);
    expect(existsSync(recent)).toBe(true);
  });
});
