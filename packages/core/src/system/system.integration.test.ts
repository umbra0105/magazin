/**
 * Versiunea și actualizările pe Postgres real (Faza 19): alinierea cu codul, istoricul, versiunea disponibilă, modul sigur
 * și cursorul extensiilor, în tranzacții anulate (nimic nu rămâne în `audit_log`). Nu presupune date de seed: compară
 * înainte/după.
 */
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { ForbiddenError, ValidationError } from "@ecom/shared";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { alignAppVersion } from "./version";
import { runIntegrityCheck } from "./integrity-service";
import { recordAvailableUpdate, recordUpdate } from "./updates";
import { readSystemValue, readSystemState, setExtensionsSafeMode } from "./state";

const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const NOW = new Date("2030-01-01T10:00:00.000Z");
const OWNER = {
  userId: "user-owner",
  email: "owner@example.test",
  roles: ["owner"],
  permissions: new Set<string>(),
};
const ADMIN = { ...OWNER, roles: ["admin"], permissions: new Set(["settings.write"]) };

async function clean(tx: TestTx) {
  await tx.setting.deleteMany({ where: { key: { startsWith: "system." } } });
}

async function auditActions(tx: TestTx, action: string) {
  return tx.auditLog.findMany({ where: { action }, orderBy: { createdAt: "asc" } });
}

describe("alignAppVersion", () => {
  it("prima aliniere scrie versiunea din cod și lasă un rând de audit", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      const before = (await auditActions(tx, "system.version_aligned")).length;
      const result = await alignAppVersion(tx, { codeVersion: "0.1.0", now: () => NOW });
      expect(result).toEqual({ status: "initialized", changed: true, stored: "", code: "0.1.0" });
      expect(await readSystemValue(tx, "appVersion")).toBe("0.1.0");
      expect((await auditActions(tx, "system.version_aligned")).length).toBe(before + 1);
    }));

  it("aceeași versiune: nimic scris, nimic în audit", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await alignAppVersion(tx, { codeVersion: "0.1.0", now: () => NOW });
      const before = (await auditActions(tx, "system.version_aligned")).length;
      const again = await alignAppVersion(tx, { codeVersion: "0.1.0", now: () => NOW });
      expect(again.status).toBe("aligned");
      expect(again.changed).toBe(false);
      expect((await auditActions(tx, "system.version_aligned")).length).toBe(before);
    }));

  it("o versiune mai nouă în cod: se aliniază (actualizare)", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await alignAppVersion(tx, { codeVersion: "0.1.0", now: () => NOW });
      const result = await alignAppVersion(tx, { codeVersion: "0.2.0", now: () => NOW });
      expect(result).toMatchObject({
        status: "upgraded",
        changed: true,
        stored: "0.1.0",
        code: "0.2.0",
      });
      expect(await readSystemValue(tx, "appVersion")).toBe("0.2.0");
    }));

  it("baza are o versiune MAI NOUĂ decât codul: avertisment, nu se suprascrie și nu aruncă", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await alignAppVersion(tx, { codeVersion: "0.3.0", now: () => NOW });
      const result = await alignAppVersion(tx, { codeVersion: "0.2.0", now: () => NOW });
      expect(result).toMatchObject({ status: "database_newer", changed: false });
      expect(await readSystemValue(tx, "appVersion")).toBe("0.3.0");
    }));

  it("o valoare stricată în bază se corectează cu audit", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await tx.setting.create({
        data: { key: "system.appVersion", group: "system", value: "nu-e-versiune" },
      });
      const result = await alignAppVersion(tx, { codeVersion: "0.1.0", now: () => NOW });
      expect(result.status).toBe("repaired");
      expect(await readSystemValue(tx, "appVersion")).toBe("0.1.0");
    }));

  it("refuză o versiune de cod invalidă", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await expect(
        alignAppVersion(tx, { codeVersion: "x", now: () => NOW }),
      ).rejects.toBeInstanceOf(ValidationError);
    }));
});

describe("istoricul actualizărilor", () => {
  it("adaugă intrarea la început și scrie auditul", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await recordUpdate(tx, {
        from: "0.1.0",
        to: "0.2.0",
        result: "success",
        note: "ok",
        now: () => NOW,
      });
      await recordUpdate(tx, {
        from: "0.2.0",
        to: "0.3.0",
        result: "rolled_back",
        note: "sănătate",
        now: () => NOW,
      });
      const history = await readSystemValue(tx, "updateHistory");
      expect(history.map((entry) => entry.to)).toEqual(["0.3.0", "0.2.0"]);
      expect(history[0]).toMatchObject({
        result: "rolled_back",
        note: "sănătate",
        at: NOW.toISOString(),
      });
      expect((await auditActions(tx, "system.update_recorded")).length).toBeGreaterThanOrEqual(2);
    }));

  it("păstrează cel mult 50 de intrări (cele mai noi)", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      for (let i = 0; i < 55; i += 1) {
        await recordUpdate(tx, {
          from: "0.1.0",
          to: `0.1.${i + 1}`,
          result: "success",
          note: "",
          now: () => NOW,
        });
      }
      const history = await readSystemValue(tx, "updateHistory");
      expect(history).toHaveLength(50);
      expect(history[0]?.to).toBe("0.1.55");
    }));

  it("refuză versiuni invalide și un rezultat necunoscut", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await expect(
        recordUpdate(tx, { from: "x", to: "0.2.0", result: "success", note: "", now: () => NOW }),
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        recordUpdate(tx, {
          from: "0.1.0",
          to: "0.2.0",
          result: "magie" as never,
          note: "",
          now: () => NOW,
        }),
      ).rejects.toBeInstanceOf(ValidationError);
    }));

  it("o actualizare reușită șterge «versiunea disponibilă» dacă a fost atinsă", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await alignAppVersion(tx, { codeVersion: "0.1.0", now: () => NOW });
      await recordAvailableUpdate(tx, { version: "0.2.0", notes: "nou", now: () => NOW });
      expect((await readSystemValue(tx, "availableUpdate"))?.version).toBe("0.2.0");
      await recordUpdate(tx, {
        from: "0.1.0",
        to: "0.2.0",
        result: "success",
        note: "",
        now: () => NOW,
      });
      expect(await readSystemValue(tx, "availableUpdate")).toBeNull();
    }));

  it("un eșec nu șterge «versiunea disponibilă»", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await alignAppVersion(tx, { codeVersion: "0.1.0", now: () => NOW });
      await recordAvailableUpdate(tx, { version: "0.2.0", notes: "", now: () => NOW });
      await recordUpdate(tx, {
        from: "0.1.0",
        to: "0.2.0",
        result: "rolled_back",
        note: "",
        now: () => NOW,
      });
      expect((await readSystemValue(tx, "availableUpdate"))?.version).toBe("0.2.0");
    }));
});

describe("versiunea disponibilă (dintr-un manifest local, fără rețea)", () => {
  it("se înregistrează doar dacă e mai nouă decât cea instalată", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await alignAppVersion(tx, { codeVersion: "0.2.0", now: () => NOW });
      expect(
        await recordAvailableUpdate(tx, { version: "0.1.0", notes: "", now: () => NOW }),
      ).toEqual({
        recorded: false,
        reason: "not_newer",
      });
      expect(
        await recordAvailableUpdate(tx, { version: "0.2.0", notes: "", now: () => NOW }),
      ).toEqual({
        recorded: false,
        reason: "not_newer",
      });
      expect(await readSystemValue(tx, "availableUpdate")).toBeNull();
      expect(
        await recordAvailableUpdate(tx, { version: "0.3.0", notes: "x", now: () => NOW }),
      ).toEqual({
        recorded: true,
      });
      expect(await readSystemValue(tx, "availableUpdate")).toEqual({
        version: "0.3.0",
        checkedAt: NOW.toISOString(),
        notes: "x",
      });
    }));

  it("refuză o versiune invalidă", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await expect(
        recordAvailableUpdate(tx, { version: "ultima", notes: "", now: () => NOW }),
      ).rejects.toBeInstanceOf(ValidationError);
    }));
});

describe("modul sigur al extensiilor", () => {
  it("îl schimbă doar cine are permisiunea de securitate, cu audit; a doua cerere identică nu scrie", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await expect(setExtensionsSafeMode(tx, ADMIN, true)).rejects.toBeInstanceOf(ForbiddenError);
      expect(await readSystemValue(tx, "extensionsSafeMode")).toBe(false);

      const before = (await auditActions(tx, "system.extensions_safe_mode")).length;
      const first = await setExtensionsSafeMode(tx, OWNER, true);
      expect(first.changed).toBe(true);
      expect(await readSystemValue(tx, "extensionsSafeMode")).toBe(true);
      const second = await setExtensionsSafeMode(tx, OWNER, true);
      expect(second.changed).toBe(false);
      expect((await auditActions(tx, "system.extensions_safe_mode")).length).toBe(before + 1);
    }));
});

describe("starea de sistem", () => {
  it("fără rânduri: valorile implicite", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      expect(await readSystemState(tx)).toEqual({
        appVersion: "",
        extensionsSafeMode: false,
        extensionsCursor: null,
        updateHistory: [],
        availableUpdate: null,
        integrity: null,
      });
    }));

  it("un rând stricat în bază cade pe valoarea implicită, nu aruncă", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      await tx.setting.create({
        data: { key: "system.updateHistory", group: "system", value: "nu-e-lista" },
      });
      expect(await readSystemValue(tx, "updateHistory")).toEqual([]);
    }));
});

describe("verificarea de integritate memorată", () => {
  it("rezultatul se memorează, auditul are doar numere, iar un cont fără permisiune e refuzat", () =>
    inRolledBackTransaction(db, async (tx) => {
      await clean(tx);
      const dir = mkdtempSync(join(tmpdir(), "integ-"));
      try {
        const manifestPath = join(dir, "integrity.json");
        writeFileSync(
          manifestPath,
          JSON.stringify({
            version: 1,
            generatedAt: NOW.toISOString(),
            appVersion: "0.1.0",
            rules: { roots: ["a.js"], extensions: [".js"], excludeDirs: [] },
            files: { "a.js": "0".repeat(64) },
          }),
        );
        writeFileSync(join(dir, "a.js"), "console.log(1)");
        await expect(
          runIntegrityCheck(tx, ADMIN, { root: dir, manifestPath, now: () => NOW }),
        ).rejects.toBeInstanceOf(ForbiddenError);
        expect(await readSystemValue(tx, "integrity")).toBeNull();

        const result = await runIntegrityCheck(tx, OWNER, {
          root: dir,
          manifestPath,
          now: () => NOW,
        });
        expect(result.status).toBe("modified");
        expect((await readSystemValue(tx, "integrity"))?.modified).toEqual(["a.js"]);
        const audit = await auditActions(tx, "system.integrity_checked");
        const after = audit.at(-1)?.after as Record<string, unknown>;
        expect(after).toEqual({ status: "modified", total: 1, modified: 1, missing: 0, added: 0 });
        expect(JSON.stringify(after)).not.toContain("a.js");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }));
});
