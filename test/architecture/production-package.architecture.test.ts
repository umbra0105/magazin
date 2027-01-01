/**
 * Pachetul de producție (Faza 18b): imaginea, `.dockerignore`, compose-ul și scripturile. Testele citesc fișierele din
 * depozit, fără Docker și fără rețea; dovada pe imaginea construită e în `docs/PROGRESS.md`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseComposeYaml, type Yaml } from "../support/compose-yaml";
import { isIgnored, parseDockerignore } from "../support/dockerignore";
import { MIGRATE_SCRIPT } from "../../scripts/package/bundle.mjs";
import { shellScriptProblems } from "../support/shell-rules";
import { parseInternalOrigin } from "../../apps/web/src/lib/internal-origin";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string): string => readFileSync(join(root, path), "utf8");

const PROD = "docker/docker-compose.prod.yml";

/** Toate fișierele din depozit, fără directoarele generate sau locale. */
function repoFiles(dir = ""): string[] {
  const skipped =
    /^(node_modules|\.git|\.turbo|\.next.*|local-data|test-results|playwright-report|generated)$/;
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    if (skipped.test(entry.name)) return [];
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    return entry.isDirectory() ? repoFiles(path) : [path];
  });
}

/**
 * LISTA DE PERMISE a scripturilor din `packages/*\/scripts/`: doar ce folosește pachetul (instalare, migrare, administrare).
 * Orice alt script e exclus din imagine. Un script nou pică testul de mai jos până e trecut într-una dintre liste.
 */
/** Imaginile construite de noi (etichetă «current», Faza 19). */
const OWN_IMAGE = /^\$\{ECOM_IMAGE_PREFIX:-ecom\}-(app|worker):current$/;

const ALLOWED_SCRIPTS: readonly string[] = [
  "packages/core/scripts/_runtime.ts", // ajutorul comun al scripturilor de mai jos
  "packages/core/scripts/seed.ts", // seed-ul de bază, la fiecare pornire (serviciul `migrate`)
  "packages/core/scripts/admin-create.ts", // contul Owner (`install.sh`)
  "packages/core/scripts/admin-set-password.ts", // recuperarea parolei unui administrator
  "packages/core/scripts/admin-unlock.ts", // deblocarea unui cont blocat
  "packages/core/scripts/admin-reset-2fa.ts", // recuperarea 2FA a ultimului proprietar (Faza 20c)
  "packages/core/scripts/storage-init.ts", // bucketul S3, dacă o instalare trece de pe discul local pe S3
  "packages/core/scripts/system-record.ts", // versiunea, istoricul și versiunea disponibilă, scrise de `update.sh` (Faza 19)
  "packages/core/scripts/db-roles.ts", // utilizatorul de bază de date al aplicației, fără modificarea jurnalului de audit
  "packages/core/scripts/rbac-revoke.ts", // scoate o permisiune dintr-un rol: simulare implicită, `--apply` pentru modificare
  "packages/jobs/scripts/media-regenerate.ts", // regenerează variantele media (după restaurare sau schimbarea lățimilor)
];
/** Scripturile existente care NU intră în imagine (dezvoltare, diagnostic, generatoare). */
const EXCLUDED_SCRIPTS: readonly string[] = [
  "packages/core/scripts/_dev-age-session-args.test.ts",
  "packages/core/scripts/_dev-age-session-args.ts",
  "packages/core/scripts/_dev-neutrality-scan.test.ts",
  "packages/core/scripts/_dev-neutrality-scan.ts",
  "packages/core/scripts/dev-age-session.ts",
  "packages/core/scripts/dev-apply-preset.ts",
  "packages/core/scripts/dev-availability.ts",
  "packages/core/scripts/dev-digital-demo.ts",
  "packages/core/scripts/dev-flag.ts",
  "packages/core/scripts/dev-install-probe.ts",
  "packages/core/scripts/dev-loyalty.ts",
  "packages/core/scripts/dev-neutrality-scan.ts",
  "packages/core/scripts/dev-mail.ts",
  "packages/core/scripts/dev-perf-catalog.ts",
  "packages/core/scripts/dev-seed-products.ts",
  "packages/core/scripts/dev-seed-stock.ts",
  "packages/core/scripts/dev-stock-adjust.ts",
  "packages/core/scripts/dev-stock-race.ts",
  "packages/core/scripts/dev-voucher.ts",
  "packages/core/scripts/docs-sweep-orphans.ts",
  "packages/core/scripts/media-recent.ts",
  "packages/core/scripts/seed-store.ts",
  "packages/core/scripts/siruta-build.ts",
  "packages/core/scripts/tty-test.ts",
  "packages/jobs/scripts/dev-back-in-stock.ts",
  "packages/jobs/scripts/dev-queue-fail.ts",
  "packages/jobs/scripts/dev-stock-jobs.ts",
  "packages/jobs/scripts/stock-jobs.ts",
];
const isPackageScript = (path: string): boolean => /^packages\/[^/]+\/scripts\//.test(path);

/** Ce nu are voie în imagine: cod de test, fixture-uri, scripturi în afara listei de permise, logica scripturilor `dev:*`. */
const FORBIDDEN_IN_IMAGE: readonly RegExp[] = [
  /(^|\/)(test|test-utils|e2e|__tests__)\//,
  /\.(test|spec|e2e)\.tsx?$/,
  /\.fixtures?\.(ts|json)$/,
  /^packages\/core\/src\/features\/dev-flag\.ts$/, // logica scriptului `dev:flag`: îl importă doar scripturile și testele
  /(^|\/)(seed-store|dev-apply-preset|tty-test)\.ts$/,
  /^(vitest\.config\.mts|playwright\.config\.ts)$/,
  /^scripts\/(autonom|ci|facturare)\//,
  /^scripts\/e2e-/,
  // scripturile de instalare, copiere și restaurare rulează pe gazdă, nu în imagine
  /^scripts\/(install|backup|drive|restore|update|release-pack|dev-update-probe)\.sh$/,
  /^scripts\/lib\//,
  /^docker\/env\.production\.example$/,
];
const forbidden = (path: string): boolean =>
  FORBIDDEN_IN_IMAGE.some((rule) => rule.test(path)) ||
  (isPackageScript(path) && !ALLOWED_SCRIPTS.includes(path));

/**
 * Orice cale cu «dev», «test», «e2e», «fixture», «mock», «seed-store» sau «preset» ca cuvânt (și în camelCase). Cele care
 * rămân în imagine sunt DOAR cele de mai jos, fiecare cu motivul ei; o cale nouă pică testul până e exclusă sau justificată.
 */
const RISKY_NAME =
  /(^|[^a-z0-9])(dev|tests?|e2e|fixtures?|mocks?|seed-store|presets?)([^a-z0-9]|$)/i;
const riskyName = (path: string): boolean =>
  RISKY_NAME.test(path.replace(/([a-z0-9])([A-Z])/g, "$1-$2"));
const RUNTIME_RISKY_NAMES: readonly string[] = [
  // presetările de blocuri CMS, funcție a aplicației (ecranele din admin și serviciul lor)
  "apps/web/src/components/admin/content/insert-preset-dialog.tsx",
  "apps/web/src/components/admin/content/preset-list.tsx",
  "apps/web/src/components/admin/content/preset-name-dialog.tsx",
  "packages/core/src/cms/preset-service.ts",
  "packages/db/prisma/migrations/20261202150000_cms_block_presets/migration.sql",
  // presetările de temă (culorile magazinului), citite la rulare
  "packages/core/src/branding/presets.ts",
  // importat de `instrumentation.ts` (necesar la build); pornește doar cu NODE_ENV=development
  "apps/web/src/lib/dev-worker.ts",
];

describe("ajutoarele testului", () => {
  const rules = parseDockerignore("# c\n**/.env*\n!**/.env*.example\nlocal-data\n**/test\n*.log\n");

  it("potrivirea .dockerignore: `**`, `*` pe un segment, readmitere, director cu tot conținutul", () => {
    expect(isIgnored(".env", rules)).toBe(true);
    expect(isIgnored("docker/.env", rules)).toBe(true);
    expect(isIgnored(".env.example", rules)).toBe(false);
    expect(isIgnored("local-data/x/y.sql", rules)).toBe(true);
    expect(isIgnored("packages/db/test/global-setup.ts", rules)).toBe(true);
    expect(isIgnored("packages/db/testing.ts", rules)).toBe(false);
    expect(isIgnored("a.log", rules)).toBe(true);
    expect(isIgnored("packages/a.log", rules)).toBe(false);
  });

  it("cititorul de compose: dicționare, liste, ghilimele, comentarii; refuză ce nu cunoaște", () => {
    const parsed = parseComposeYaml(
      'a:\n  b: "x # y" # c\n  c:\n    - ["p", "q r"]\n    - k: v\n      l: ${Z:-1}\nd: 5432:5432\n',
    );
    expect(parsed).toEqual({
      a: { b: "x # y", c: [["p", "q r"], { k: "v", l: "${Z:-1}" }] },
      d: "5432:5432",
    });
    expect(parseComposeYaml('t: ["CMD", "a, b", \'c, d\', e]\n')).toEqual({
      t: ["CMD", "a, b", "c, d", "e"],
    });
    // forma în care Prettier desface o listă lungă
    expect(parseComposeYaml('t:\n  [\n    "CMD",\n    "a, ] b",\n  ]\nu: 1\n')).toEqual({
      t: ["CMD", "a, ] b"],
      u: "1",
    });
    for (const bad of [
      't:\n  [\n    "a",\n',
      "a: &x\n  b: 1\n",
      "a: |\n  b\n",
      "a:\n\tb: 1\n",
      "a: 1\na: 2\n",
    ]) {
      expect(() => parseComposeYaml(bad), bad).toThrow();
    }
  });

  it("regulile de script prind `set +e`, parola în argumente și secretul afișat", () => {
    const head = "#!/usr/bin/env bash\nset -euo pipefail\n";
    const good = `${head}APP_KEY="$(openssl rand -base64 32)"\nprintf 'APP_KEY=%s\\n' "$APP_KEY" >>"$ENV_FILE"\n[[ -n "$APP_KEY" ]]\ncat >"$F" <<EOF\nPOSTGRES_PASSWORD=$DB_PASSWORD\nEOF\n`;
    expect(shellScriptProblems(good)).toEqual([]);
    for (const bad of [
      "set +e",
      "set -x",
      'echo "parola: $DB_PASSWORD"',
      'echo "$APP_KEY"',
      'redis-cli -a "$REDIS_PASSWORD" ping',
      'docker compose exec redis redis-server --requirepass "$X"',
      'psql "postgresql://ecom:$DB_PASSWORD@db/ecom"',
      'printf "%s" "$APP_KEY"',
    ]) {
      expect(shellScriptProblems(`${head}${bad}\n`), bad).not.toEqual([]);
    }
    expect(shellScriptProblems("#!/bin/sh\nls\n")).toHaveLength(2);
  });
});

describe("fișierele pachetului există", () => {
  it.each(["Dockerfile", ".dockerignore", PROD, "docker/env.production.example"])("%s", (file) => {
    expect(existsSync(join(root, file)), file).toBe(true);
  });
});

describe(".dockerignore", () => {
  const rules = () => parseDockerignore(read(".dockerignore"));

  it("ține în afara contextului secretele, datele locale și directoarele generate", () => {
    for (const path of [
      ".env",
      ".env.local",
      "docker/.env",
      "apps/web/.env.production",
      "local-data/export.csv",
      "local-data/backups/ecom.sql",
      ".git/config",
      ".claude/launch.json",
      "node_modules/x/index.js",
      "packages/db/node_modules/x.js",
      "packages/db/generated/prisma/client.ts",
      "apps/web/.next/server/app.js",
      "apps/web/.next-probe/server.js",
      "test-results/x",
      "playwright-report/index.html",
      "storage/public/media/a.webp",
      "docs/PROGRESS.md",
      "backup.dump",
    ]) {
      expect(isIgnored(path, rules()), path).toBe(true);
    }
  });

  it("niciun fișier de test, fixture sau script de dezvoltare din depozit nu intră în context", () => {
    const testFiles = repoFiles().filter(forbidden);
    expect(testFiles.length).toBeGreaterThan(300);
    expect(testFiles).toContain("packages/core/test/e2e-support.ts");
    expect(testFiles).toContain("packages/core/scripts/seed-store.ts");
    expect(testFiles).toContain("packages/core/scripts/dev-apply-preset.ts");
    expect(testFiles.filter((path) => !isIgnored(path, rules()))).toEqual([]);
  });

  it("scripturile din packages/*/scripts: în imagine rămân doar cele de pe lista de permise; unul nou pică testul", () => {
    const present = repoFiles().filter(isPackageScript).sort();
    expect(
      present,
      "script nou: trece-l în ALLOWED_SCRIPTS (dacă îl folosește pachetul) sau în EXCLUDED_SCRIPTS",
    ).toEqual([...ALLOWED_SCRIPTS, ...EXCLUDED_SCRIPTS].sort());
    expect(ALLOWED_SCRIPTS.filter((path) => isIgnored(path, rules()))).toEqual([]);
    expect(EXCLUDED_SCRIPTS.filter((path) => !isIgnored(path, rules()))).toEqual([]);
    // chiar și un script necunoscut, apărut mâine, e exclus implicit
    expect(isIgnored("packages/core/scripts/ceva-nou.ts", rules())).toBe(true);
  });

  it("nicio cale cu dev, test, e2e, fixture, mock, seed-store sau preset în nume nu rămâne în imagine în afara listei de excepții", () => {
    const staying = repoFiles()
      .filter((path) => riskyName(path) && !isIgnored(path, rules()))
      .sort();
    expect(staying).toEqual([...RUNTIME_RISKY_NAMES].sort());
  });

  it("dar codul aplicației, migrațiile și fișierele de care are nevoie build-ul rămân", () => {
    const sources = repoFiles().filter(
      (path) => /^(apps\/web|packages\/[^/]+)\/(src|prisma|data)\//.test(path) && !forbidden(path),
    );
    expect(sources.length).toBeGreaterThan(500);
    expect(
      [
        ...sources,
        "package.json",
        "pnpm-lock.yaml",
        "pnpm-workspace.yaml",
        ".npmrc",
        "tsconfig.base.json",
        "vendor/xlsx-0.20.3.tgz",
        "apps/web/next.config.ts",
        "apps/web/postcss.config.mjs",
        "packages/db/prisma.config.ts",
        "packages/jobs/tsconfig.run.json",
        "packages/core/scripts/seed.ts",
        "packages/core/scripts/admin-create.ts",
        "scripts/package/bundle.mjs",
        "packages/core/scripts/_runtime.ts",
      ].filter((path) => isIgnored(path, rules())),
    ).toEqual([]);
  });
});

interface Stage {
  name: string;
  from: string;
  lines: string[];
}

function stages(dockerfile: string): { args: Record<string, string>; stages: Stage[] } {
  const logical = dockerfile
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n")
    .replace(/\\\n/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const args: Record<string, string> = {};
  const out: Stage[] = [];
  for (const line of logical) {
    const from = /^FROM\s+(\S+)(?:\s+AS\s+(\S+))?$/i.exec(line);
    if (from) {
      const image = (from[1] ?? "").replace(
        /^\$\{?(\w+)\}?$/,
        (_, name: string) => args[name] ?? "",
      );
      out.push({ name: from[2] ?? "", from: image, lines: [] });
    } else if (out.length === 0) {
      const arg = /^ARG\s+(\w+)=(\S+)$/i.exec(line);
      if (arg) args[arg[1] ?? ""] = arg[2] ?? "";
    } else out[out.length - 1]?.lines.push(line);
  }
  return { args, stages: out };
}

describe("Dockerfile", () => {
  const parsed = () => stages(read("Dockerfile"));
  /** Instrucțiunile unei etape, cu cele ale etapelor din care pornește. */
  const chain = (name: string): string[] => {
    const stage = parsed().stages.find((s) => s.name === name);
    if (!stage) return [];
    const parent = parsed().stages.some((s) => s.name === stage.from) ? chain(stage.from) : [];
    return [...parent, ...stage.lines];
  };

  it("are etapele finale `app` și `worker`, pornite din imagini fixate prin tag și digest, pe Node 24 (≥ 24.7)", () => {
    const { stages: list } = parsed();
    const names = list.map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["app", "worker"]));
    const external = list.filter((s, i) => !names.slice(0, i).includes(s.from));
    expect(external.length).toBeGreaterThan(0);
    for (const stage of external) {
      expect(stage.from, stage.name).toMatch(/^node:24\.\d+\.\d+-[a-z-]+@sha256:[0-9a-f]{64}$/);
      expect(Number(/^node:24\.(\d+)/.exec(stage.from)?.[1])).toBeGreaterThanOrEqual(7);
    }
  });

  it.each(["app", "worker"])(
    "etapa `%s`: non-root, producție, fără secrete și fără NODE_OPTIONS",
    (name) => {
      const lines = chain(name);
      const users = lines.filter((l) => /^USER\s/i.test(l));
      expect(users.at(-1), "USER").toMatch(/^USER\s+(node|1000)(:\S+)?$/i);
      expect(lines.some((l) => /^ENV\s.*\bNODE_ENV=production\b/i.test(l))).toBe(true);
      for (const line of lines.filter((l) => /^(ENV|ARG)\s/i.test(l))) {
        expect(line).not.toMatch(
          /NODE_OPTIONS|PASSWORD|SECRET|APP_KEY|TOKEN|DATABASE_URL|REDIS_URL/,
        );
      }
    },
  );

  it("aplicația poate scrie în .next (cache-ul de regenerare) și în volumul de fișiere ca utilizatorul node", () => {
    const text = chain("app").join("\n");
    expect(text).toMatch(/mkdir -p [^\n]*\/app\/apps\/web\/\.next\/cache/);
    expect(text).toMatch(/chown [^\n]*node:node [^\n]*\/app\/apps\/web\/\.next(\s|$)/);
    expect(text).toMatch(/chown [^\n]*node:node [^\n]*\/app\/storage/);
  });

  it("aplicația are HEALTHCHECK pe /api/health", () => {
    expect(
      chain("app")
        .filter((l) => /^HEALTHCHECK\s/i.test(l))
        .join(" "),
    ).toContain("/api/health");
  });

  it("build-ul e `standalone`, cu limită de heap explicită, iar niciun .env nu e copiat", () => {
    const text = parsed()
      .stages.flatMap((s) => s.lines)
      .join("\n");
    expect(text).toContain("NEXT_OUTPUT=standalone");
    expect(text).toMatch(/--max-old-space-size=/);
    expect(text).not.toMatch(/^(COPY|ADD)\s.*\.env/im);
  });
});

type Service = { [key: string]: Yaml };

function compose(file: string): { services: Record<string, Service>; [key: string]: unknown } {
  return parseComposeYaml(read(file)) as unknown as {
    services: Record<string, Service>;
  };
}

const list = (value: Yaml | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value.map(String) : [String(value)];
const flat = (value: Yaml | undefined): string => JSON.stringify(value ?? "");
/** `${X}` sau `${X:?mesaj}`: fără valoare implicită, care ar fi un secret scris în fișier. */
const PURE_VARIABLE = /^\$\{[A-Z0-9_]+(:?\?[^}]*)?\}$/;

describe("docker-compose.prod.yml", () => {
  const services = () => compose(PROD).services;
  const service = (name: string): Service => services()[name] ?? {};
  const LONG_RUNNING = ["app", "worker", "postgres", "redis"];

  it("are aplicația, worker-ul, Postgres, Redis și serviciul de migrare", () => {
    expect(Object.keys(services())).toEqual(expect.arrayContaining([...LONG_RUNNING, "migrate"]));
  });

  it("nu publică niciun port în afară de proxy (baza și Redis nu ies niciodată pe gazdă)", () => {
    for (const [name, value] of Object.entries(services())) {
      if (name === "caddy") continue;
      expect(value["ports"], name).toBeUndefined();
      expect(value["network_mode"], name).toBeUndefined();
      expect(value["privileged"], name).toBeUndefined();
    }
  });

  it("nu permite plata, curierul și facturarea DEMO (marcajele de probă nu apar în pachet)", () => {
    for (const file of [PROD, "Dockerfile", "docker/env.production.example"]) {
      expect(read(file), file).not.toMatch(/E2E_HARNESS\s*[:=]|ECOM_DEMO_PAYMENTS/);
    }
  });

  it("Postgres și Redis stau doar pe rețeaua internă", () => {
    const networks = compose(PROD)["networks"] as Record<string, Service>;
    for (const name of ["postgres", "redis"]) {
      const used = list(service(name)["networks"]);
      expect(used.length, name).toBeGreaterThan(0);
      for (const network of used) expect(networks[network]?.["internal"], network).toBe("true");
    }
  });

  it("imaginile străine sunt fixate prin tag și digest, aceleași Postgres și Redis ca în dezvoltare", () => {
    const dev = compose("docker/docker-compose.dev.yml").services;
    for (const name of ["postgres", "redis"]) {
      expect(service(name)["image"], name).toBe(dev[name]?.["image"]);
    }
    for (const [name, value] of Object.entries(services())) {
      if (value["build"] !== undefined) continue;
      // imaginile noastre (aplicația și worker-ul, Faza 19): etichetă proprie «current», fără pull, mutată de update.sh
      if (OWN_IMAGE.test(String(value["image"]))) {
        expect(value["pull_policy"], name).toBe("never");
        continue;
      }
      expect(value["image"], name).toMatch(/^[^@\s]+:[^@\s]+@sha256:[0-9a-f]{64}$/);
    }
  });

  it("aplicația și worker-ul se construiesc din Dockerfile-ul depozitului; migrarea folosește imaginea worker-ului", () => {
    for (const [name, target] of [
      ["app", "app"],
      ["worker", "worker"],
    ] as const) {
      expect(service(name)["build"], name).toEqual({
        context: "..",
        dockerfile: "Dockerfile",
        target,
      });
    }
    // migrarea nu construiește a doua oară aceeași țintă: folosește eticheta worker-ului (Faza 19)
    expect(service("migrate")["build"]).toBeUndefined();
    expect(service("migrate")["image"]).toBe(service("worker")["image"]);
  });

  it("imaginile noastre au etichete stabile «current» (prefix din ECOM_IMAGE_PREFIX), fără pull (Faza 19)", () => {
    expect(service("app")["image"]).toBe("${ECOM_IMAGE_PREFIX:-ecom}-app:current");
    expect(service("worker")["image"]).toBe("${ECOM_IMAGE_PREFIX:-ecom}-worker:current");
    for (const name of ["app", "worker", "migrate"]) {
      expect(service(name)["pull_policy"], name).toBe("never");
    }
  });

  it("serviciile de durată au restart și healthcheck; migrarea rulează o dată, înaintea lor", () => {
    for (const name of LONG_RUNNING) {
      expect(service(name)["restart"], name).toBe("unless-stopped");
      expect((service(name)["healthcheck"] as Service)?.["test"], name).toBeDefined();
    }
    expect(service("migrate")["restart"]).toBe("no");
    expect(flat(service("migrate")["command"])).toContain("/app/dist/migrate.sh");
    // pasul rulează, în ordine: migrările, drepturile utilizatorului aplicației, seed-ul de bază
    const steps = ["migrate deploy", "/app/dist/cli/db-roles.mjs", "/app/dist/cli/seed.mjs"].map(
      (step) => MIGRATE_SCRIPT.indexOf(step),
    );
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(MIGRATE_SCRIPT).toContain("set -eu");
    expect((service("migrate")["depends_on"] as Record<string, Service>)["postgres"]).toEqual({
      condition: "service_healthy",
    });
    for (const name of ["app", "worker"]) {
      const depends = service(name)["depends_on"] as Record<string, Service>;
      expect(depends["migrate"], name).toEqual({ condition: "service_completed_successfully" });
    }
  });

  it("Redis păstrează datele (AOF pe volum), iar baza și fișierele stau pe volume", () => {
    expect(flat(service("redis")["command"])).toMatch(/appendonly yes/);
    const volumes = Object.keys(compose(PROD)["volumes"] as object);
    const mounted = (name: string, path: string): string | undefined =>
      list(service(name)["volumes"])
        .find((v) => v.endsWith(`:${path}`))
        ?.split(":")[0];
    expect(volumes).toContain(mounted("redis", "/data"));
    expect(volumes).toContain(mounted("postgres", "/var/lib/postgresql/data"));
    const shared = new Set<string | undefined>();
    for (const name of ["app", "worker"]) {
      const env = service(name)["environment"] as Record<string, string>;
      expect(env["STORAGE_DRIVER"], name).toBe("local");
      const volume = mounted(name, env["STORAGE_LOCAL_PATH"] ?? "lipsă");
      expect(volumes, name).toContain(volume);
      shared.add(volume);
    }
    expect(shared.size).toBe(1);
  });

  it("nu conține nicio parolă sau cheie scrisă în fișier și nu pune secrete în argumente", () => {
    for (const [name, value] of Object.entries(services())) {
      expect(value["env_file"], name).toBeUndefined();
      const env = (value["environment"] ?? {}) as Record<string, string>;
      for (const [key, text] of Object.entries(env)) {
        if (/PASSWORD|SECRET|APP_KEY|TOKEN|DSN|AUTH$/.test(key)) {
          expect(text, `${name}.${key}`).toMatch(PURE_VARIABLE);
        }
      }
      const argv = [value["command"], value["entrypoint"], value["healthcheck"]]
        .map(flat)
        .join(" ");
      expect(argv, name).not.toMatch(/(?<!\$)\$\{[A-Z0-9_]*(PASSWORD|SECRET|KEY|TOKEN)/);
      expect(argv, name).not.toMatch(/--requirepass|--password| -a /);
    }
    // în orice adresă, parola e o variabilă
    for (const match of read(PROD).matchAll(/:\/\/[^\s"/@]*:([^\s"@]+)@/g)) {
      expect(match[1]).toMatch(PURE_VARIABLE);
    }
  });

  it("codul de instalare ajunge doar la aplicație, din .env (Faza 18c)", () => {
    for (const [name, value] of Object.entries(services())) {
      const env = (value["environment"] ?? {}) as Record<string, string>;
      if (name === "app") expect(env["INSTALL_CODE"]).toBe("${INSTALL_CODE:-}");
      else expect(env["INSTALL_CODE"], name).toBeUndefined();
    }
  });

  it("fiecare variabilă folosită e descrisă în docker/env.production.example, fără valori secrete", () => {
    const example = read("docker/env.production.example");
    const used = new Set(
      [...read(PROD).matchAll(/(?<!\$)\$\{([A-Z0-9_]+)/g)].map((match) => match[1] ?? ""),
    );
    expect(used.size).toBeGreaterThan(3);
    for (const name of used) expect(example, name).toMatch(new RegExp(`^#? ?${name}=`, "m"));
    for (const match of example.matchAll(
      /^([A-Z0-9_]*(PASSWORD|SECRET|APP_KEY|TOKEN|INSTALL_CODE)[A-Z0-9_]*)=(.*)$/gm,
    )) {
      expect(match[3], match[1]).toBe("");
    }
  });
});

describe("scripturile de administrare din pachet își păstrează gardurile", () => {
  const run = (script: string, args: string[]) =>
    spawnSync(process.execPath, ["--import", "tsx", script, ...args], {
      cwd: root,
      encoding: "utf8",
      // fără bază de date: gardurile trebuie să oprească scriptul înainte de orice conexiune
      env: {
        ...process.env,
        DATABASE_URL: "postgresql://x:x@db.invalid:5432/x",
        REDIS_URL: "redis://redis.invalid:6379",
      },
    });

  it("rbac-revoke: simulare implicită (modifică doar cu --apply), cere rolul și permisiunea, scrie în audit", () => {
    const source = read("packages/core/scripts/rbac-revoke.ts");
    expect(source).toMatch(/const apply = args\.includes\("--apply"\);/);
    expect(source).toMatch(/revokeRolePermission\(db, roleKey, permissionKey, apply\)/);
    expect(source).toMatch(/action: "rbac\.permission_revoked"/);
    const result = run("packages/core/scripts/rbac-revoke.ts", []);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Folosire: pnpm rbac:revoke <rol> <permisiune> [--apply]");
  }, 60_000);

  it("media-regenerate: nimic fără un selector explicit, nu șterge nimic, scrie în audit", () => {
    const source = read("packages/jobs/scripts/media-regenerate.ts");
    expect(source).not.toMatch(/\.delete\(|deleteMany|\brm\(|unlink|\.remove\(/);
    expect(source).toMatch(/action: "media\.regenerate"/);
    const none = run("packages/jobs/scripts/media-regenerate.ts", []);
    expect(none.status).toBe(1);
    expect(none.stderr).toContain("Folosire: pnpm media:regenerate");
    const unknown = run("packages/jobs/scripts/media-regenerate.ts", ["--nimic"]);
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain("Folosire: pnpm media:regenerate");
  }, 60_000);
});

describe("adresa internă a aplicației (INTERNAL_APP_ORIGIN, Faza 18b)", () => {
  const appEnv = (file: string): Record<string, string> =>
    (compose(file).services["app"]?.["environment"] ?? {}) as Record<string, string>;

  it("compose-ul de producție o setează pe aplicație, validă și pe portul pe care ascultă aplicația", () => {
    const env = appEnv(PROD);
    expect(parseInternalOrigin(env["INTERNAL_APP_ORIGIN"])).toBe(env["INTERNAL_APP_ORIGIN"]);
    expect(env["INTERNAL_APP_ORIGIN"]).toBe(`http://127.0.0.1:${env["PORT"] ?? "3000"}`);
  });

  it("override-ul de probă (alt port) și-o ține la zi", () => {
    const env = appEnv("docker/docker-compose.probe.yml");
    expect(env["INTERNAL_APP_ORIGIN"]).toBe(`http://127.0.0.1:${env["PORT"]}`);
  });

  it("serverele E2E (local și S3) o primesc, ca testele din spatele unui proxy cu TLS să nu fie goale", () => {
    const config = read("playwright.config.ts");
    expect(config).toContain("INTERNAL_APP_ORIGIN: `http://127.0.0.1:${port}`");
    expect(config).toContain("INTERNAL_APP_ORIGIN: `http://127.0.0.1:${s3Port}`");
  });

  it("middleware-ul își cheamă sondele doar pe adresa rezolvată de funcția validată, nu pe una din cerere", () => {
    const source = read("apps/web/src/middleware.ts");
    expect(source.match(/nextUrl\.origin/g)).toHaveLength(1);
    expect(source).toMatch(/resolveSelfOrigin\(request\.nextUrl\.origin, process\.env\)/);
    expect(source.match(/isInMaintenance\(selfOrigin\)/g)).toHaveLength(1);
    // declarația + sonda de mentenanță + cele două apeluri ale politicii de securitate
    expect(source.match(/\bselfOrigin\b/g)).toHaveLength(4);
    expect(source).not.toMatch(/x-forwarded|x-internal|headers\.get\("host"\)/i);
  });

  it("adresa internă nu se citește nicăieri altundeva din aplicație decât în funcția validată", () => {
    const readers = repoFiles()
      .filter((path) => /^apps\/web\/src\/.*\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
      .filter((path) => read(path).includes("INTERNAL_APP_ORIGIN"));
    expect(readers).toEqual(["apps/web/src/lib/internal-origin.ts"]);
  });
});

describe("scripturile shell ale pachetului", () => {
  it("fără `set +e`, fără parole în argumente, fără secrete afișate", () => {
    const scripts = repoFiles().filter((path) => /^(scripts|docker)\/.*\.sh$/.test(path));
    for (const file of scripts) expect(shellScriptProblems(read(file)), file).toEqual([]);
  });
});
