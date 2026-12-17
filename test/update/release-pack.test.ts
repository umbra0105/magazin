/**
 * `scripts/release-pack.sh` (Faza 19) pe docker fals: arhiva rezultată are ce cere update.sh și face dus-întors cu el; refuză versiuni
 * care nu se potrivesc cu codul sau cu imaginile, un jurnal fără secțiunea versiunii și imagini lipsă.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { BASH, OLD, PROJECT, makeWorld, type World } from "./update-harness";

const NEW = "0.2.0";
const worlds: World[] = [];
afterEach(() => {
  while (worlds.length > 0) worlds.pop()?.cleanup();
});

/** O lume în care codul și imaginile construite sunt la versiunea NEW (ca după `docker compose build`). */
function built(version = NEW): World {
  const world = makeWorld();
  worlds.push(world);
  world.write("packages/config/src/version.ts", `export const APP_VERSION = "${version}";\n`);
  world.write(
    "CHANGELOG.md",
    `# Jurnal\n\n## [${version}] - 2027-01-01\n\n- Schimbare ${version}.\n`,
  );
  for (const image of ["app", "worker"]) {
    writeFileSync(join(world.fakeDir, "tags", `${PROJECT}-${image}_current`), version);
  }
  return world;
}

const pack = (world: World, args: string[] = []) =>
  world.run("release-pack.sh", [
    "--project",
    PROJECT,
    "--out",
    join(world.dir, "releases").replaceAll("\\", "/"),
    ...args,
  ]);

const archiveOf = (world: World) =>
  join(world.dir, "releases", `ecom-release-${NEW}.tar.gz`).replaceAll("\\", "/");

describe("release-pack.sh", { timeout: 120_000 }, () => {
  it("scrie arhiva cu cele patru fișiere și suma de control; imaginile primesc numele canonice", () => {
    const world = built();
    const result = pack(world, ["--notes", "O notă scurtă"]);
    expect(result.status, result.output).toBe(0);
    const archive = archiveOf(world);
    expect(existsSync(archive)).toBe(true);
    expect(existsSync(`${archive}.sha256`)).toBe(true);
    const listing = spawnSync(
      BASH,
      ["-c", `tar --force-local -tzf "${archive}" | sort | tr '\\n' ' '`],
      { encoding: "utf8" },
    ).stdout;
    expect(listing.trim()).toBe("CHANGELOG.md SHA256SUMS images.tar release.json");
    expect(world.tag(`ecom-app:${NEW}`)).toBe(NEW);
    expect(world.tag(`ecom-worker:${NEW}`)).toBe(NEW);
    // nu construiește și nu trimite nimic nicăieri
    const calls = world.calls().join("\n");
    expect(calls).not.toMatch(/build|push|pull|login/);
  });

  it("dus-întors: arhiva făcută de release-pack.sh e acceptată de update.sh (instalarea veche e la 0.1.0)", () => {
    const world = built();
    expect(pack(world).status).toBe(0);
    // instalarea de pe server: versiunea veche, fără imaginile noi
    for (const image of ["app", "worker"]) {
      writeFileSync(join(world.fakeDir, "tags", `${PROJECT}-${image}_current`), OLD);
    }
    world.setState("original_version", OLD);
    world.setState("running_app", OLD);
    const result = world.update(["--archive", archiveOf(world)]);
    expect(result.status, result.output).toBe(0);
    expect(world.state("running_app")).toBe(NEW);
  });

  it("notele apar în release.json și ajung în «versiunea disponibilă» prin --check", () => {
    const world = built();
    expect(pack(world, ["--notes", "Corecturi de securitate"]).status).toBe(0);
    for (const image of ["app", "worker"]) {
      writeFileSync(join(world.fakeDir, "tags", `${PROJECT}-${image}_current`), OLD);
    }
    const result = world.update(["--archive", archiveOf(world), "--check"]);
    expect(result.status, result.output).toBe(0);
    expect(world.records().some((line) => line.includes("Corecturi de securitate"))).toBe(true);
  });

  it("refuză o versiune diferită de cea din cod", () => {
    const world = built();
    const result = pack(world, ["--version", "0.3.0"]);
    expect(result.status).toBe(1);
    expect(result.output).toContain("diferă de cea din cod");
    expect(existsSync(join(world.dir, "releases"))).toBe(false);
  });

  it("refuză imagini construite dintr-un cod cu altă versiune", () => {
    const world = built();
    const result = world.run(
      "release-pack.sh",
      ["--project", PROJECT, "--out", join(world.dir, "releases").replaceAll("\\", "/")],
      { FAKE_IMAGE_VERSION_OVERRIDE: "0.1.5" },
    );
    expect(result.status).toBe(1);
    expect(result.output).toContain("Reconstruiește imaginile");
  });

  it("refuză un jurnal de modificări fără secțiunea versiunii", () => {
    const world = built();
    world.write("CHANGELOG.md", "# Jurnal\n\n## [0.0.1] - 2026-01-01\n\n- veche\n");
    const result = pack(world);
    expect(result.status).toBe(1);
    expect(result.output).toContain("CHANGELOG.md nu are o secțiune");
  });

  it("refuză dacă imaginile nu au fost construite", () => {
    const world = built();
    writeFileSync(join(world.fakeDir, "tags", `${PROJECT}-app_current`), NEW);
    const result = world.run("release-pack.sh", [
      "--project",
      "altul",
      "--out",
      join(world.dir, "r").replaceAll("\\", "/"),
    ]);
    expect(result.status).toBe(1);
    expect(result.output).toContain("Lipsește imaginea");
  });

  it("refuză o versiune invalidă și note cu ghilimele", () => {
    const world = built();
    expect(pack(world, ["--version", "unu"]).status).toBe(1);
    const quoted = pack(world, ["--notes", 'cu "ghilimele"']);
    expect(quoted.status).toBe(1);
    expect(readFileSync(join(world.dir, "CHANGELOG.md"), "utf8")).toContain(NEW);
  });
});
