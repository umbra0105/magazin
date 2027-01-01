/**
 * Copiile în Google Drive (mini-faza `copii-si-email`, scripts/drive.sh). Docker și `rclone` sunt false: «Drive» e un folder, iar
 * `crypt` e imitat prin câte un subfolder pentru fiecare pereche de parole (cu altă cheie nu se vede nimic, ca la rclone).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { read, root } from "../support/repo-files";
import { BASH, PROJECT, makeWorld, type World } from "./update-harness";

const TIMEOUT = 180_000;
const APP_KEY = Buffer.alloc(32, 9).toString("base64");
const OTHER_KEY = Buffer.alloc(32, 7).toString("base64");
const posix = (value: string): string => value.replaceAll("\\", "/");
const sha = (data: string) => createHash("sha256").update(data).digest("hex");

const worlds: World[] = [];
afterEach(() => {
  while (worlds.length > 0) worlds.pop()?.cleanup();
});

/** Toate fișierele dintr-un folder, cu calea relativă. */
function filesUnder(folder: string, prefix = ""): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesUnder(join(folder, entry.name), `${prefix}${entry.name}/`)
      : [`${prefix}${entry.name}`],
  );
}

function bash(script: string, ...args: string[]) {
  const result = spawnSync(BASH, ["-c", script, "_", ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout;
}

function setup(options: { connected?: boolean } = {}) {
  const world = makeWorld();
  worlds.push(world);
  const rclone = join(world.dir, "bin", "rclone");
  writeFileSync(rclone, read("test/update/fake-rclone.sh").replaceAll("\r\n", "\n"));
  chmodSync(rclone, 0o755);
  const config = `${world.envFile}.drive`;
  const settings = `${world.envFile}.drive-setari`;
  if (options.connected !== false) {
    writeFileSync(config, '[gdrive]\ntype = drive\nscope = drive.file\ntoken = {"a":"b"}\n');
  }
  const common = ["--project", PROJECT, "--env-file", posix(world.envFile)];
  const drive = (args: string[], env: Record<string, string> = {}, input = "") =>
    world.run("drive.sh", [...args, ...common], env, input);
  const driveRoot = join(world.fakeDir, "drive");
  /** Folderul «decriptat» din Drive (unic dacă s-a folosit o singură cheie). */
  const vault = () => {
    const folder = join(driveRoot, "copii-magazin");
    const encrypted = existsSync(folder)
      ? readdirSync(folder).filter((name) => name.startsWith("enc-"))
      : [];
    expect(encrypted.length).toBeLessThanOrEqual(1);
    return join(folder, encrypted[0] ?? "enc-lipsa");
  };
  const inDrive = (folder: string) => filesUnder(join(vault(), folder)).sort();
  const blobs = () =>
    inDrive("fisiere")
      .map((name) => name.split("/")[1])
      .sort();
  const rcloneLog = () =>
    existsSync(join(world.fakeDir, "rclone.log"))
      ? readFileSync(join(world.fakeDir, "rclone.log"), "utf8").split("\n").filter(Boolean)
      : [];
  /** Argumentele fiecărui anunț despre copiile din Drive. */
  const announced = () =>
    world
      .records()
      .filter((line) => line.includes("system-record.mjs drive "))
      .map((line) => line.replace(/^.*system-record\.mjs drive /, ""));
  /** O arhivă ca a lui backup.sh, cu baza și fișierele date. */
  const makeArchive = (stamp: string, db: string, files: Record<string, string>) => {
    const parts = join(world.dir, `parti-${stamp}`);
    const storage = join(parts, "storage");
    mkdirSync(storage, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(join(storage, name, ".."), { recursive: true });
      writeFileSync(join(storage, name), content);
    }
    writeFileSync(join(parts, "db.dump"), db);
    const out = join(world.dir, "copii-test");
    mkdirSync(out, { recursive: true });
    const archive = posix(join(out, `ecom-backup-${stamp}.tar.gz`));
    bash(
      'cd "$1" && tar -C storage --force-local -cf storage.tar . && ' +
        '{ printf "copie=ecom\\ncreata_utc=%s\\n" "$3"; ' +
        'printf "db.dump.sha256=%s\\n" "$(sha256sum db.dump | cut -d " " -f 1)"; ' +
        'printf "storage.tar.sha256=%s\\n" "$(sha256sum storage.tar | cut -d " " -f 1)"; } >MANIFEST.txt && ' +
        'tar --force-local -czf "$2" db.dump storage.tar MANIFEST.txt',
      posix(parts),
      archive,
      stamp,
    );
    return archive;
  };
  const connect = () => {
    const result = drive(["conecteaza"]);
    expect(result.status, result.output).toBe(0);
  };
  const send = (stamp: string, db: string, files: Record<string, string>) => {
    const result = drive(["trimite", "--arhiva", makeArchive(stamp, db, files)]);
    expect(result.status, result.output).toBe(0);
    return result;
  };
  return {
    world,
    drive,
    driveRoot,
    vault,
    inDrive,
    blobs,
    rcloneLog,
    announced,
    makeArchive,
    connect,
    send,
    config,
    settings,
    setting: (key: string) =>
      new RegExp(`^${key}=(.*)$`, "m").exec(
        existsSync(settings) ? readFileSync(settings, "utf8") : "",
      )?.[1] ?? "",
  };
}

const FILES = { "media/a.jpg": "fotografia A", "media/b.jpg": "fotografia B" };

describe("drive.sh conecteaza", { timeout: TIMEOUT }, () => {
  it("pe un folder gol: pornește copiile, ține minte serverul și anunță magazinul", () => {
    const f = setup();
    f.connect();
    expect(f.setting("activ")).toBe("da");
    expect(f.setting("folder")).toBe("copii-magazin");
    expect(f.setting("server_id")).toMatch(/^[0-9a-f]{32}$/);
    expect(readFileSync(join(f.vault(), "server.txt"), "utf8").trim()).toBe(f.setting("server_id"));
    expect(f.announced()).toEqual(["--event configured"]);
  });

  it("fără autorizare: cere ID-ul și secretul, cu dreptul restrâns, și nu arată secretul", () => {
    const f = setup({ connected: false });
    const result = f.drive(["conecteaza"], {}, "id-client-de-proba\nsecret-de-proba\n");
    expect(result.status, result.output).toBe(0);
    const create = f.rcloneLog().find((line) => line.startsWith("config create"));
    expect(create).toContain("gdrive drive scope=drive.file");
    // prin mediu, nu prin argumente (se văd în lista de procese); apoi în fișier, pentru reînnoirea permisiunii
    for (const line of f.rcloneLog()) expect(line).not.toContain("secret-de-proba");
    expect(f.rcloneLog()).toContain("env client_id=id-client-de-proba");
    const saved = readFileSync(f.config, "utf8");
    expect(saved).toContain("client_id = id-client-de-proba");
    expect(saved).toContain("client_secret = secret-de-proba");
    expect(result.output).not.toContain("secret-de-proba");
    expect(result.output).not.toContain("access_token");
    expect(result.output).toContain("ssh -L 53682:localhost:53682");
    expect(f.setting("activ")).toBe("da");
  });

  it("autorizare neîncheiată: nu pornește nimic", () => {
    const f = setup({ connected: false });
    const result = f.drive(["conecteaza"], { FAKE_NO_TOKEN: "1" }, "id\nsecret\n");
    expect(result.status).not.toBe(0);
    expect(f.setting("activ")).not.toBe("da");
    expect(f.announced()).toEqual([]);
  });

  it("folderul altui server: nu pornește trimiterea, nu scrie nimic și spune ce comenzi sunt", () => {
    const f = setup();
    f.connect();
    const owner = f.setting("server_id");
    // «alt server»: aceeași cheie și același Drive, alte setări
    writeFileSync(f.settings, "");
    const result = f.drive(["conecteaza"]);
    expect(result.status, result.output).toBe(0);
    expect(f.setting("activ")).toBe("nu");
    expect(readFileSync(join(f.vault(), "server.txt"), "utf8").trim()).toBe(owner);
    expect(result.output).toContain("drive.sh restaureaza");
    expect(result.output).toContain("drive.sh preia");
    expect(f.announced()).toEqual(["--event configured"]);
  });

  it("folder criptat cu altă APP_KEY: refuz, fără să scrie lângă copiile existente", () => {
    const f = setup();
    f.connect();
    const before = filesUnder(f.driveRoot);
    const env = readFileSync(f.world.envFile, "utf8").replace(APP_KEY, OTHER_KEY);
    writeFileSync(f.world.envFile, env);
    writeFileSync(f.settings, "");
    const result = f.drive(["conecteaza"]);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("altă cheie");
    expect(filesUnder(f.driveRoot)).toEqual(before);
    expect(f.setting("activ")).not.toBe("da");
  });

  it("numele folderului se poate alege; un nume cu «..» sau «/» e refuzat", () => {
    const f = setup();
    const refused = f.drive(["conecteaza", "--folder", "../altundeva"]);
    expect(refused.status).not.toBe(0);
    const result = f.drive(["conecteaza", "--folder", "copii-de-proba"]);
    expect(result.status, result.output).toBe(0);
    expect(f.setting("folder")).toBe("copii-de-proba");
    expect(existsSync(join(f.driveRoot, "copii-de-proba"))).toBe(true);
  });

  it("fără rclone instalat spune comanda de instalare", () => {
    const f = setup();
    const result = f.drive(["conecteaza"], { ECOM_RCLONE: "rclone-care-nu-exista" });
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("apt install rclone");
  });
});

describe("drive.sh trimite", { timeout: TIMEOUT }, () => {
  it("trimite baza, fișierele (o dată fiecare conținut) și lista copiei; anunță spațiul", () => {
    const f = setup();
    f.connect();
    const files = { ...FILES, "media/copie-a.jpg": "fotografia A" };
    f.send("20010101-031700", "baza întâi", files);
    expect(f.inDrive("db")).toEqual(["ecom-db-20010101-031700.dump"]);
    expect(f.inDrive("liste")).toEqual(["20010101-031700.lista"]);
    expect(f.blobs()).toEqual([sha("fotografia A"), sha("fotografia B")].sort());
    const list = readFileSync(join(f.vault(), "liste/20010101-031700.lista"), "utf8");
    expect(list).toContain("# versiune=0.1.0");
    expect(list).toContain(`${sha("fotografia A")}\tmedia/copie-a.jpg`);
    expect(f.announced().at(-1)).toBe("--event success --total 16106127360 --free 9000000000");
  });

  it("la a doua trimitere pleacă doar fișierele noi", () => {
    const f = setup();
    f.connect();
    f.send("20010101-031700", "baza", FILES);
    f.send("20010102-031700", "baza a doua", { ...FILES, "media/c.jpg": "fotografia C" });
    const copied = readFileSync(join(f.world.fakeDir, "copied.log"), "utf8").trim().split("\n");
    // fiecare conținut a plecat o singură dată, deși apare în amândouă copiile
    for (const content of ["fotografia A", "fotografia B", "fotografia C"]) {
      expect(copied.filter((name) => name.endsWith(sha(content)))).toHaveLength(1);
    }
    expect(f.blobs()).toHaveLength(3);
  });

  it("APP_KEY nu ajunge în Drive, nici ca fișier, nici ca parolă de criptare", () => {
    const f = setup();
    f.connect();
    f.send("20010101-031700", "baza", FILES);
    for (const name of filesUnder(f.driveRoot)) {
      expect(readFileSync(join(f.driveRoot, name), "utf8")).not.toContain(APP_KEY);
      expect(name).not.toContain("app-key");
    }
    for (const line of f.rcloneLog()) expect(line).not.toContain(APP_KEY);
  });

  it("păstrează ultimele 30; șterge definitiv, iar o fotografie doar când nu o mai cere nicio copie", () => {
    const f = setup();
    f.connect();
    f.send("20010301-031700", "baza", { "media/nou.jpg": "fotografia nouă" });
    const vault = f.vault();
    // 30 de copii mai vechi: cea mai veche cere și o fotografie pe care nu o mai cere nimeni; a doua cere una încă păstrată
    const only = "doar în cea mai veche";
    const kept = "cerută de o copie păstrată";
    for (let day = 1; day <= 30; day++) {
      const stamp = `200101${String(day).padStart(2, "0")}-031700`;
      const lines = [`# versiune=0.1.0`];
      if (day === 1) lines.push(`${sha(only)}\tmedia/veche.jpg`);
      if (day === 2) lines.push(`${sha(kept)}\tmedia/pastrata.jpg`);
      writeFileSync(join(vault, "liste", `${stamp}.lista`), `${lines.join("\n")}\n`);
      writeFileSync(join(vault, "db", `ecom-db-${stamp}.dump`), "veche");
    }
    for (const content of [only, kept]) {
      const folder = join(vault, "fisiere", sha(content).slice(0, 2));
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, sha(content)), content);
    }
    f.send("20010302-031700", "baza a doua", { "media/nou.jpg": "fotografia nouă" });
    const lists = f.inDrive("liste");
    expect(lists).toHaveLength(30);
    expect(lists[0]).toBe("20010103-031700.lista");
    expect(f.inDrive("db")).toHaveLength(30);
    expect(f.inDrive("db")[0]).toBe("ecom-db-20010103-031700.dump");
    // cele două copii șterse (1 și 2 ianuarie) erau singurele care cereau fotografiile vechi
    expect(f.blobs()).toEqual([sha("fotografia nouă")]);
    for (const line of f.rcloneLog().filter((l) => /^(delete|deletefile) /.test(l))) {
      expect(line).toContain("[trash=false]");
    }
    expect(f.rcloneLog().some((line) => line.startsWith("deletefile "))).toBe(true);
  });

  it("o fotografie ștearsă din magazin rămâne cât timp o cere o copie păstrată", () => {
    const f = setup();
    f.connect();
    f.send("20010101-031700", "baza", FILES);
    f.send("20010102-031700", "baza a doua", { "media/a.jpg": "fotografia A" });
    expect(f.blobs()).toEqual([sha("fotografia A"), sha("fotografia B")].sort());
  });

  it("dacă listele nu se pot citi, nu șterge nicio fotografie", () => {
    const f = setup();
    f.connect();
    f.send("20010101-031700", "baza", FILES);
    const orphan = join(f.vault(), "fisiere", "ff");
    mkdirSync(orphan, { recursive: true });
    writeFileSync(join(orphan, "ff".repeat(32)), "rest");
    const archive = f.makeArchive("20010102-031700", "baza a doua", FILES);
    const result = f.drive(["trimite", "--arhiva", archive], {
      FAKE_RCLONE_FAIL: "copy:copii:liste",
    });
    expect(result.status).not.toBe(0);
    expect(f.blobs()).toContain("ff".repeat(32));
    expect(f.announced().at(-1)).toBe("--event failed");
  });

  it("o trimitere întreruptă nu lasă o copie pe jumătate: lista se scrie la sfârșit", () => {
    const f = setup();
    f.connect();
    const archive = f.makeArchive("20010101-031700", "baza", FILES);
    const result = f.drive(["trimite", "--arhiva", archive], {
      FAKE_RCLONE_FAIL: "copyto:copii:db/",
    });
    expect(result.status).not.toBe(0);
    expect(f.inDrive("liste")).toEqual([]);
    expect(f.announced().at(-1)).toBe("--event failed");
    // următoarea trimitere reușește și nu rămâne blocată
    f.send("20010102-031700", "baza", FILES);
    expect(f.inDrive("liste")).toEqual(["20010102-031700.lista"]);
  });

  it("dacă alt server a preluat folderul, refuză și nu șterge nimic", () => {
    const f = setup();
    f.connect();
    f.send("20010101-031700", "baza", FILES);
    writeFileSync(join(f.vault(), "server.txt"), "0".repeat(32));
    const result = f.drive(["trimite", "--arhiva", f.makeArchive("20010102-031700", "baza", {})]);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("alt server");
    expect(f.inDrive("liste")).toEqual(["20010101-031700.lista"]);
    expect(f.blobs()).toHaveLength(2);
    expect(f.announced().at(-1)).toBe("--event failed");
  });

  it("o arhivă care nu se potrivește cu MANIFEST nu se trimite", () => {
    const f = setup();
    f.connect();
    const archive = f.makeArchive("20010101-031700", "baza", FILES);
    const parts = posix(join(f.world.dir, "parti-20010101-031700"));
    bash(
      'cd "$1" && echo altceva >db.dump && tar --force-local -czf "$2" db.dump storage.tar MANIFEST.txt',
      parts,
      archive,
    );
    const result = f.drive(["trimite", "--arhiva", archive]);
    expect(result.status).not.toBe(0);
    expect(f.inDrive("db")).toEqual([]);
  });

  it("fără --arhiva face întâi o copie nouă, pe care o șterge după trimitere", () => {
    const f = setup();
    f.connect();
    const result = f.drive(["trimite"]);
    expect(result.status, result.output).toBe(0);
    expect(f.inDrive("liste")).toHaveLength(1);
    const backups = join(f.world.dir, "backups");
    expect(filesUnder(backups).filter((name) => /ecom-backup|app-key/.test(name))).toEqual([]);
  });

  it("fără configurare refuză și nu atinge rclone", () => {
    const f = setup({ connected: false });
    const result = f.drive(["trimite"]);
    expect(result.status).not.toBe(0);
    expect(f.rcloneLog()).toEqual([]);
  });
});

describe("copia zilnică și Google Drive", { timeout: TIMEOUT }, () => {
  function daily(f: ReturnType<typeof setup>, args: string[], env: Record<string, string> = {}) {
    return f.world.run(
      "backup-daily.sh",
      [
        "--project",
        PROJECT,
        "--env-file",
        posix(f.world.envFile),
        "--out",
        posix(join(f.world.dir, "copii")),
        ...args,
      ],
      env,
    );
  }

  it("fără configurare, copia zilnică nu cheamă rclone și nu anunță nimic despre Drive", () => {
    const f = setup({ connected: false });
    const result = daily(f, ["--scheduled"]);
    expect(result.status, result.output).toBe(0);
    expect(f.rcloneLog()).toEqual([]);
    expect(f.announced()).toEqual([]);
  });

  it("copia programată pleacă și în Drive; cea cerută de mână, nu", () => {
    const f = setup();
    f.connect();
    // cea de mână în alt folder: pe un calculator rapid ambele copii cad în aceeași secundă, iar backup.sh refuză a doua marcă
    const manual = posix(join(f.world.dir, "copii-de-mana"));
    expect(daily(f, ["--out", manual]).status).toBe(0);
    expect(f.inDrive("liste")).toEqual([]);
    const result = daily(f, ["--scheduled"]);
    expect(result.status, result.output).toBe(0);
    expect(f.inDrive("liste")).toHaveLength(1);
  });

  it("o trimitere eșuată nu strică copia de pe server și e anunțată", () => {
    const f = setup();
    f.connect();
    const result = daily(f, ["--scheduled"], { FAKE_RCLONE_FAIL: "copyto:copii:db/" });
    expect(result.status, result.output).toBe(0);
    expect(result.stdout).toContain("ARHIVA=");
    expect(result.output).toContain("Google Drive a eșuat");
    expect(f.announced().at(-1)).toBe("--event failed");
  });
});

describe("drive.sh restaureaza", { timeout: TIMEOUT }, () => {
  function restored(f: ReturnType<typeof setup>, stamp: string) {
    const folder = join(f.world.dir, "backups/din-drive");
    const archive = posix(join(folder, `ecom-backup-${stamp}.tar.gz`));
    expect(existsSync(archive)).toBe(true);
    const out = join(f.world.dir, `desfacut-${stamp}`);
    mkdirSync(join(out, "storage"), { recursive: true });
    bash(
      'tar --force-local -C "$1" -xzf "$2" && tar --force-local -C "$1/storage" -xf "$1/storage.tar"',
      posix(out),
      archive,
    );
    return {
      db: readFileSync(join(out, "db.dump"), "utf8"),
      files: Object.fromEntries(
        filesUnder(join(out, "storage")).map((name) => [
          name,
          readFileSync(join(out, "storage", name), "utf8"),
        ]),
      ),
    };
  }

  function twoCopies() {
    const f = setup();
    f.connect();
    f.send("20010101-031700", "db:0.1.0\norders:1\n", { "media/a.jpg": "fotografia A" });
    f.send("20010102-031700", "db:0.1.0\norders:2\n", FILES);
    // serverul nou: alte setări, aceeași autorizare, altă APP_KEY în .env (cea de la instalare)
    writeFileSync(f.settings, "");
    writeFileSync(
      f.world.envFile,
      readFileSync(f.world.envFile, "utf8").replace(APP_KEY, OTHER_KEY),
    );
    const keyFile = join(f.world.dir, "cheia-pastrata.txt");
    writeFileSync(keyFile, `${APP_KEY}\n`);
    return { f, key: ["--app-key-file", posix(keyFile)] };
  }

  it("cea mai nouă: baza și fotografiile de la aceeași dată, apoi APP_KEY în .env", () => {
    const { f, key } = twoCopies();
    const result = f.drive(["restaureaza", ...key, "--yes"]);
    expect(result.status, result.output).toBe(0);
    expect(restored(f, "20010102-031700")).toEqual({ db: "db:0.1.0\norders:2\n", files: FILES });
    expect(f.world.state("orders")).toBe("2");
    expect(readFileSync(f.world.envFile, "utf8")).toContain(`APP_KEY=${APP_KEY}`);
    // cheia pusă temporar pe disc pentru restore.sh nu rămâne
    expect(
      filesUnder(join(f.world.dir, "backups")).filter((name) => name.includes("app-key")),
    ).toEqual([]);
    // serverul nou nu preia singur folderul
    expect(f.setting("activ")).not.toBe("da");
    expect(result.output).toContain("drive.sh preia");
  });

  it("o copie mai veche, aleasă cu --copie", () => {
    const { f, key } = twoCopies();
    const result = f.drive(["restaureaza", ...key, "--copie", "20010101-031700", "--yes"]);
    expect(result.status, result.output).toBe(0);
    expect(restored(f, "20010101-031700")).toEqual({
      db: "db:0.1.0\norders:1\n",
      files: { "media/a.jpg": "fotografia A" },
    });
    expect(f.world.state("orders")).toBe("1");
  });

  it("cu altă cheie spune asta și nu atinge baza", () => {
    const { f } = twoCopies();
    const wrong = join(f.world.dir, "cheie-gresita.txt");
    writeFileSync(wrong, `${OTHER_KEY}\n`);
    const result = f.drive(["restaureaza", "--app-key-file", posix(wrong), "--yes"]);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("altă cheie");
    expect(f.world.calls().some((call) => call.includes("pg_restore"))).toBe(false);
  });

  it("o fotografie alterată în Drive oprește restaurarea înainte să atingă baza", () => {
    const { f, key } = twoCopies();
    const blob = sha("fotografia B");
    writeFileSync(join(f.vault(), "fisiere", blob.slice(0, 2), blob), "alterată");
    const result = f.drive(["restaureaza", ...key, "--yes"]);
    expect(result.status).not.toBe(0);
    expect(f.world.calls().some((call) => call.includes("pg_restore"))).toBe(false);
  });

  it("după restaurare, «preia» mută trimiterea pe serverul nou; cel vechi e refuzat", () => {
    const { f, key } = twoCopies();
    const old = readFileSync(join(f.vault(), "server.txt"), "utf8");
    expect(f.drive(["restaureaza", ...key, "--yes"]).status).toBe(0);
    const result = f.drive(["preia", "--yes"]);
    expect(result.status, result.output).toBe(0);
    expect(f.setting("activ")).toBe("da");
    expect(readFileSync(join(f.vault(), "server.txt"), "utf8")).not.toBe(old);
    expect(f.announced().at(-1)).toBe("--event configured");
  });
});

describe("drive.sh deconecteaza și stare", { timeout: TIMEOUT }, () => {
  it("oprește trimiterea, șterge autorizarea și lasă copiile în Drive", () => {
    const f = setup();
    f.connect();
    f.send("20010101-031700", "baza", FILES);
    const before = filesUnder(f.driveRoot);
    const result = f.drive(["deconecteaza", "--yes"]);
    expect(result.status, result.output).toBe(0);
    expect(existsSync(f.config)).toBe(false);
    expect(f.setting("activ")).toBe("nu");
    expect(filesUnder(f.driveRoot)).toEqual(before);
    expect(f.announced().at(-1)).toBe("--event removed");
  });

  it("fără nicio copie încă, stare și restaureaza spun asta (nu se opresc fără mesaj)", () => {
    const f = setup();
    f.connect();
    const status = f.drive(["stare"]);
    expect(status.status, status.output).toBe(0);
    expect(status.output).toContain("Copii în Drive: 0");
    const keyFile = join(f.world.dir, "cheie.txt");
    writeFileSync(keyFile, `${APP_KEY}\n`);
    const restore = f.drive(["restaureaza", "--app-key-file", posix(keyFile), "--yes"]);
    expect(restore.status).not.toBe(0);
    expect(restore.output).toContain("Nu găsesc nicio copie");
  });

  it("stare spune câte copii sunt și care e cea mai nouă", () => {
    const f = setup();
    f.connect();
    f.send("20010101-031700", "baza", FILES);
    const result = f.drive(["stare"]);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("Copii în Drive: 1");
    expect(result.output).toContain("20010101-031700");
  });
});

describe("drive.sh în pachet", () => {
  it("intră în pachetul de instalare și nu în imagine", () => {
    expect(read("scripts/package/build-package.mjs")).toContain('"drive"');
    expect(read("scripts/package/verify-contents.mjs")).toMatch(/\|drive\|?/);
    expect(read(".dockerignore")).toContain("scripts/drive.sh");
    expect(read("scripts/prepare-server.sh")).toMatch(/apt-get install[^\n]* rclone/);
    expect(read(".gitignore")).toContain(".env.drive");
    expect(existsSync(join(root, "scripts/drive.sh"))).toBe(true);
  });
});
