/**
 * Construirea folderului de instalare (mini-faza `ghid-instalare`): pachetul nou se face într-un folder temporar, iar cel vechi
 * se înlocuiește doar după o construire reușită. La eșec rămâne neatins. Fără Docker: construirea se oprește pentru că
 * `docker` nu e de găsit în PATH.
 */
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { root } from "../support/repo-files";

const worlds: string[] = [];
afterAll(() => {
  for (const dir of worlds) rmSync(dir, { recursive: true, force: true });
});

/** Un folder de instalare «vechi», făcut de script (are `server/SUME.sha256`), cu instrucțiunile doar pentru citire. */
function oldPackage() {
  const parent = mkdtempSync(join(tmpdir(), "ecom-build-test-"));
  worlds.push(parent);
  const target = join(parent, "website-proba");
  mkdirSync(join(target, "server", "images"), { recursive: true });
  writeFileSync(join(target, "server", "SUME.sha256"), "suma veche\n");
  writeFileSync(join(target, "server", "images", "ecom-release-0.0.1.tar.gz"), "imagini vechi");
  writeFileSync(join(target, "instructiuni-proba.txt"), "instrucțiuni vechi");
  chmodSync(join(target, "instructiuni-proba.txt"), 0o444);
  return { parent, target };
}

function buildWithoutDocker(target: string, extra: string[] = []) {
  const empty = mkdtempSync(join(tmpdir(), "ecom-build-path-"));
  worlds.push(empty);
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (name.toUpperCase() !== "PATH") env[name] = value;
  }
  env["PATH"] = empty;
  return spawnSync(
    process.execPath,
    [
      join(root, "scripts/package/build-package.mjs"),
      "--name",
      "website-proba",
      "--out",
      target,
      ...extra,
    ],
    { cwd: root, env, encoding: "utf8", timeout: 60_000 },
  );
}

describe("build-package.mjs: folderul vechi", { timeout: 90_000 }, () => {
  it.each([[[]], [["--skip-build"]]])(
    "o construire eșuată îl lasă neatins și nu lasă resturi (%j)",
    (extra) => {
      const { parent, target } = oldPackage();
      const result = buildWithoutDocker(target, extra);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Eroare:");
      expect(readFileSync(join(target, "server", "SUME.sha256"), "utf8")).toBe("suma veche\n");
      expect(
        readFileSync(join(target, "server", "images", "ecom-release-0.0.1.tar.gz"), "utf8"),
      ).toBe("imagini vechi");
      expect(readFileSync(join(target, "instructiuni-proba.txt"), "utf8")).toBe(
        "instrucțiuni vechi",
      );
      expect(readdirSync(parent)).toEqual(["website-proba"]);
    },
  );

  it("un folder care nu e un pachet nu se atinge deloc", () => {
    const parent = mkdtempSync(join(tmpdir(), "ecom-build-test-"));
    worlds.push(parent);
    writeFileSync(join(parent, "ale-mele.txt"), "important");
    const result = buildWithoutDocker(parent);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("nu pare un pachet");
    expect(existsSync(join(parent, "ale-mele.txt"))).toBe(true);
  });
});

describe("înlocuirea folderului după o construire reușită", () => {
  const load = () => import("../../scripts/package/build-package.mjs");

  it("cel nou ia locul celui vechi, fără resturi", async () => {
    const { replaceFolder } = await load();
    const { parent, target } = oldPackage();
    const fresh = join(parent, ".nou");
    mkdirSync(join(fresh, "server"), { recursive: true });
    writeFileSync(join(fresh, "server", "SUME.sha256"), "suma nouă\n");
    replaceFolder(fresh, target);
    expect(readFileSync(join(target, "server", "SUME.sha256"), "utf8")).toBe("suma nouă\n");
    expect(existsSync(join(target, "instructiuni-proba.txt"))).toBe(false);
    expect(readdirSync(parent)).toEqual(["website-proba"]);
  });

  it("dacă folderul nou nu poate fi pus la loc, cel vechi revine", async () => {
    const { replaceFolder } = await load();
    const { parent, target } = oldPackage();
    expect(() => replaceFolder(join(parent, ".nu-exista"), target)).toThrow();
    expect(readFileSync(join(target, "server", "SUME.sha256"), "utf8")).toBe("suma veche\n");
    expect(readdirSync(parent)).toEqual(["website-proba"]);
  });
});
