/**
 * Extensiile au fost scoase din Faza 19 (decizia utilizatorului, 2026-12-18; codul scos e arhivat în ramura
 * `arhiva-extensii-19`). Acest test păzește ABSENȚA lor și starea finală a ceea ce a rămas din fază:
 *  - copia de siguranță are exact trei fișiere (`db.dump`, `storage.tar`, `MANIFEST.txt`) și `restore.sh` cere exact trei;
 *  - Compose-ul de producție nu montează niciun folder de extensii și nu are variabila `EXTENSIONS_DIR`;
 *  - nimic din afara `packages/extensions/` nu importă `@ecom/extensions`, iar pachetul e doar scheletul (`export {}`);
 *  - ecranele de sub /admin/sistem din meniu sunt doar «Actualizări» și «Cozi de lucru»;
 *  - registrul de setări nu are cheile de extensii;
 *  - definițiile blocurilor CMS sunt cele de bază (niciun tip de bloc de extensie).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_NAV } from "../../apps/web/src/lib/admin-nav";
import { BLOCK_TYPES } from "../../packages/core/src/cms/blocks/definitions";
import { settingGroups } from "../../packages/core/src/settings/registry";
import { read, repoFiles, root } from "../support/repo-files";

const stripShellComments = (text: string): string => text.replace(/^\s*#.*$/gm, "");

describe("copia de siguranță are exact trei fișiere", () => {
  const backup = read("scripts/backup.sh");
  const restore = read("scripts/restore.sh");

  it("backup.sh scrie și verifică doar db.dump, storage.tar și MANIFEST.txt", () => {
    expect(backup).not.toMatch(/extensions|--extensions-dir|EXT_DIR/i);
    // arhiva se scrie sub un nume temporar, se verifică și abia apoi primește numele ei
    expect(backup).toMatch(/-czf "\$PART_ARCHIVE" db\.dump storage\.tar MANIFEST\.txt\n/);
    expect(backup).toMatch(/host_tar -tzf "\$PART_ARCHIVE" \| sort/);
    expect(backup).toMatch(/\[ "\$LISTING" = 'MANIFEST\.txt db\.dump storage\.tar ' \] \|\| fail/);
    expect(backup).toMatch(/mv -- "\$PART_ARCHIVE" "\$ARCHIVE"/);
    expect(backup).toMatch(/exact cele trei fișiere/);
  });

  it("restore.sh acceptă doar o arhivă cu exact trei fișiere și nu are opțiuni despre extensii", () => {
    expect(restore).not.toMatch(
      /extensions|--extensions-dir|--no-extensions|HAS_EXTENSIONS|EXT_DIR/i,
    );
    expect(restore).toMatch(/grep -qx 'MANIFEST\.txt db\.dump storage\.tar '/);
    // `--keep-env` rămâne (îl folosește update.sh la revenire)
    expect(restore).toMatch(/--keep-env/);
  });

  it("restore.sh și backup.sh nu mai citesc folderul extensiilor din ajutorul comun", () => {
    expect(read("scripts/lib/package-common.sh")).not.toMatch(/extensions_dir|ECOM_EXTENSIONS_DIR/);
  });
});

describe("Compose-ul de producție fără extensii", () => {
  it("nu conține «extensions», EXTENSIONS_DIR sau montări de extensii", () => {
    for (const path of ["docker/docker-compose.prod.yml", "docker/env.production.example"]) {
      const text = stripShellComments(read(path));
      expect(text, path).not.toMatch(/extensions/i);
      expect(text, path).not.toMatch(/EXTENSIONS_DIR/);
    }
  });

  it("etichetele imaginilor «current» rămân (le folosește update.sh)", () => {
    const compose = read("docker/docker-compose.prod.yml");
    expect(compose).toContain("${ECOM_IMAGE_PREFIX:-ecom}-app:current");
    expect(compose).toContain("${ECOM_IMAGE_PREFIX:-ecom}-worker:current");
  });
});

describe("pachetul `packages/extensions` e doar scheletul", () => {
  const sources = (dir: string): string[] =>
    readdirSync(join(root, dir)).flatMap((name) => {
      if (name === "node_modules" || name.startsWith(".")) return [];
      const path = `${dir}/${name}`;
      return statSync(join(root, path)).isDirectory() ? sources(path) : [path];
    });

  it("în `src/` e un singur fișier, `index.ts`, cu `export {};`", () => {
    expect(sources("packages/extensions/src")).toEqual(["packages/extensions/src/index.ts"]);
    expect(read("packages/extensions/src/index.ts").trim()).toBe("export {};");
  });

  it("`package.json` nu are dependențe", () => {
    const pkg = JSON.parse(read("packages/extensions/package.json")) as Record<string, unknown>;
    expect(pkg["dependencies"]).toBeUndefined();
    expect(pkg["devDependencies"]).toBeUndefined();
  });

  it("niciun fișier din afara pachetului nu importă sau nu declară `@ecom/extensions`", () => {
    const offenders: string[] = [];
    for (const path of repoFiles()) {
      if (path.startsWith("packages/extensions/")) continue;
      if (
        path === "pnpm-lock.yaml" ||
        path === "test/architecture/extensions-removed.architecture.test.ts"
      )
        continue;
      if (!/\.(ts|tsx|mjs|json|ya?ml|sh)$/.test(path)) continue;
      if (/@ecom\/extensions/.test(readFileSync(join(root, path), "utf8"))) offenders.push(path);
    }
    expect(offenders, offenders.join(", ")).toEqual([]);
  });

  it("nu există folderul `extensions/` și nici fișiere cu «extension» în cale, în afara scheletului", () => {
    expect(existsSync(join(root, "extensions"))).toBe(false);
    const named = repoFiles()
      .filter((path) => /extensi/i.test(path))
      // fișiere fără legătură, din `main`: extensia adreselor de pagini (de exemplu «.html»)
      .filter((path) => !path.startsWith("packages/extensions/") && !/page-extensions/.test(path))
      .filter((path) => path !== "test/architecture/extensions-removed.architecture.test.ts");
    expect(named, named.join(", ")).toEqual([]);
  });

  it("nicio variabilă de mediu EXTENSIONS_DIR în cod, configurări sau scripturi", () => {
    const offenders: string[] = [];
    for (const path of repoFiles()) {
      if (path.startsWith("docs/") || path.startsWith("local-data/")) continue;
      if (path === "test/architecture/extensions-removed.architecture.test.ts") continue;
      if (!/\.(ts|tsx|mjs|json|ya?ml|sh|example|env)$/.test(path) && !path.endsWith("Dockerfile"))
        continue;
      if (/EXTENSIONS_(DIR|SOURCE)/.test(readFileSync(join(root, path), "utf8")))
        offenders.push(relative(root, join(root, path)).split(sep).join("/"));
    }
    expect(offenders, offenders.join(", ")).toEqual([]);
  });
});

describe("sub /admin/sistem sunt doar «Actualizări» și «Cozi de lucru» (Faza 20c)", () => {
  it("în meniu: exact cele două; actualizările au aceeași permisiune ca înainte", () => {
    const system = ADMIN_NAV.flatMap((entry) => entry.children ?? []).filter((item) =>
      item.href.startsWith("/admin/sistem/"),
    );
    expect(system.map((item) => item.id)).toEqual(["updates", "queues"]);
    expect(system[0]?.href).toBe("/admin/sistem/actualizari");
    expect(system[0]?.permission).toBe("settings.security.write");
  });

  it("nu există nicio pagină sub /admin/sistem în afară de cele două", () => {
    const base = "apps/web/src/app/(admin)/admin/sistem";
    const pages = repoFiles(base).filter((path) => /\/page\.tsx$/.test(path));
    expect(pages.sort()).toEqual([`${base}/actualizari/page.tsx`, `${base}/cozi/page.tsx`]);
  });
});

describe("registrul de setări fără chei de extensii", () => {
  it("system.* are doar cheile actualizărilor și ale copiilor de siguranță", () => {
    expect(Object.keys(settingGroups.system).sort()).toEqual([
      "appVersion",
      "availableUpdate",
      "backup",
      "backupAlert",
      "driveAlert",
      "driveCopy",
      "integrity",
      "updateHistory",
    ]);
  });
});

describe("blocurile CMS sunt cele de bază", () => {
  it("niciun tip de bloc de extensie în definiții", () => {
    expect(BLOCK_TYPES.filter((type) => /^ext-|extension/i.test(type))).toEqual([]);
  });

  it("nimic din modulul CMS nu pomenește extensii", () => {
    const offenders: string[] = [];
    for (const path of repoFiles("packages/core/src/cms")) {
      if (!/\.tsx?$/.test(path)) continue;
      if (/extension|extensii/i.test(readFileSync(join(root, path), "utf8"))) offenders.push(path);
    }
    expect(offenders, offenders.join(", ")).toEqual([]);
  });
});
