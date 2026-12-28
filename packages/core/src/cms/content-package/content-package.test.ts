import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { AuditService, type AuditRow, type AuditStore } from "../../audit/audit-service";
import { MemoryCounterStore } from "../../auth/counter-store";
import { MediaUploadGuard } from "../../media/upload-guard";
import type { PermissionSubject } from "../../rbac/can";
import { MAX_PACKAGE_ENTRIES } from "./format";
import { handleContentPackage } from "./handler";
import { ContentPackageError, readContentPackage } from "./read";
import type { PackagePlan } from "./service";

/** Arhiva (limite și nume) și ruta de încărcare (origine, sesiune, permisiuni, mărime, limită de cereri, jurnal). */

const APP = "https://magazin.test";
const MANIFEST = { format: "content-package", version: 1, name: "Probă" };
const manifest = strToU8(JSON.stringify(MANIFEST));

const problem = (bytes: Uint8Array): string => {
  try {
    readContentPackage(bytes);
  } catch (error) {
    if (error instanceof ContentPackageError) return error.message;
    throw error;
  }
  return "";
};

describe("readContentPackage", () => {
  it("citește manifestul și fișierele media", () => {
    const read = readContentPackage(
      zipSync({ "manifest.json": manifest, "media/a.png": new Uint8Array([1]) }),
    );
    expect(read.manifest.name).toBe("Probă");
    expect([...read.files.keys()].sort()).toEqual(["manifest.json", "media/a.png"]);
  });

  it.each(["../x", "media/../x", "/etc/passwd", "media/sub/x.png", "altceva.txt", "media/.ascuns"])(
    "respinge numele «%s»",
    (name) => {
      expect(problem(zipSync({ "manifest.json": manifest, [name]: new Uint8Array([1]) }))).toBe(
        "Pachetul conține fișiere cu nume nepermise.",
      );
    },
  );

  it("respinge prea multe fișiere și un fișier umflat", () => {
    const many: Record<string, Uint8Array> = { "manifest.json": manifest };
    for (let i = 0; i < MAX_PACKAGE_ENTRIES; i += 1) many[`media/f${i}.png`] = new Uint8Array(1);
    expect(problem(zipSync(many))).toBe("Pachetul are prea multe fișiere.");
    const bomb = zipSync({
      "manifest.json": manifest,
      "media/mare.png": new Uint8Array(16 * 1024 * 1024),
    });
    expect(bomb.length).toBeLessThan(100_000);
    expect(problem(bomb)).toBe("Pachetul conține fișiere prea mari.");
  });

  it("respinge un total prea mare, chiar dacă fiecare fișier încape", () => {
    const part = new Uint8Array(14 * 1024 * 1024);
    const files: Record<string, Uint8Array> = { "manifest.json": manifest };
    for (let i = 0; i < 11; i += 1) files[`media/p${i}.png`] = part;
    expect(problem(zipSync(files))).toBe("Pachetul conține fișiere prea mari.");
  });

  it("respinge alt format sau altă versiune", () => {
    for (const bad of [
      { ...MANIFEST, format: "x" },
      { ...MANIFEST, version: 2 },
    ])
      expect(problem(zipSync({ "manifest.json": strToU8(JSON.stringify(bad)) }))).toBe(
        "Pachetul nu are forma așteptată.",
      );
  });
});

const subject = (permissions: string[]): PermissionSubject => ({
  userId: "u1",
  email: "u1@exemplu.test",
  roles: ["personalizat"],
  permissions: new Set(permissions),
});
const ALL = ["admin.access", "content.write", "media.write", "settings.write"];
const PLAN = { name: "Probă" } as PackagePlan;

function setup(user: PermissionSubject | null, over: { fail?: Error; max?: number } = {}) {
  const rows: Omit<AuditRow, "id" | "createdAt">[] = [];
  const store: AuditStore = {
    async append(row) {
      rows.push(row);
    },
    async list() {
      return [];
    },
  };
  const calls: string[] = [];
  const counter = new MemoryCounterStore();
  const step = (name: string) => async () => {
    calls.push(name);
    if (over.fail) throw over.fail;
    return PLAN;
  };
  const send = (query = "?step=apply", init: { origin?: string; body?: Buffer } = {}) =>
    handleContentPackage(
      new Request(`${APP}/api/admin/content-package${query}`, {
        method: "POST",
        headers: { origin: init.origin ?? APP },
        body: init.body ?? Buffer.from("arhiva"),
      }),
      {
        getSubject: async () => user,
        getProxy: async () => ({ trustedProxyHops: 0, behindCloudflare: false }),
        appUrl: APP,
        guard: async () =>
          new MediaUploadGuard(
            counter,
            { uploadMaxAttempts: 3, uploadWindowMinutes: 10, refusedAuditMaxAttempts: 5 },
            "content-package",
          ),
        audit: new AuditService(store),
        service: { plan: step("plan"), apply: step("apply") },
        maxBytes: over.max ?? 1024,
      },
    );
  return { send, rows, calls };
}

describe("handleContentPackage", () => {
  it("verifică sau aplică, după pas", async () => {
    const { send, calls } = setup(subject(ALL));
    expect((await send("?step=check")).status).toBe(200);
    const applied = await send("?step=apply");
    expect(await applied.json()).toEqual({ plan: PLAN });
    expect(applied.headers.get("cache-control")).toBe("no-store");
    expect(calls).toEqual(["plan", "apply"]);
  });

  it("refuză altă origine, fără sesiune și fără oricare permisiune, și notează refuzul", async () => {
    const foreign = setup(subject(ALL));
    expect((await foreign.send("?step=apply", { origin: "https://rau.test" })).status).toBe(403);
    const anonymous = setup(null);
    expect((await anonymous.send()).status).toBe(401);
    for (const missing of ALL) {
      const partial = setup(subject(ALL.filter((permission) => permission !== missing)));
      expect((await partial.send()).status).toBe(403);
      expect(partial.calls).toEqual([]);
      expect(partial.rows.map((row) => [row.action, row.outcome])).toEqual([
        ["cms.package.apply", "denied"],
      ]);
    }
    expect([...foreign.calls, ...anonymous.calls]).toEqual([]);
  });

  it("cere un pas cunoscut, limitează mărimea și numărul de cereri", async () => {
    const { send, calls } = setup(subject(ALL), { max: 4 });
    expect((await send("?step=altceva")).status).toBe(400);
    expect((await send()).status).toBe(413);
    expect((await send()).status).toBe(413);
    expect((await send()).status).toBe(413);
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).not.toBeNull();
    expect(calls).toEqual([]);
  });

  it("întoarce problemele pachetului; o eroare neașteptată nu ajunge la client", async () => {
    const bad = setup(subject(ALL), { fail: new ContentPackageError("Stricat.", ["linia"]) });
    const response = await bad.send();
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      code: "CMS_PACKAGE_INVALID",
      message: "Stricat.",
      problems: ["linia"],
    });
    const broken = setup(subject(ALL), { fail: new Error("detaliu intern") });
    const failed = await broken.send();
    expect(failed.status).toBe(500);
    expect(await failed.text()).toBe('{"code":"CMS_PACKAGE_FAILED"}');
  });
});
