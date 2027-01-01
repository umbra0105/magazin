/**
 * Avertismentul pentru copia din Google Drive pe Postgres real (mini-faza `copii-si-email`): notificare în administrare și
 * email (aceiași destinatari ca la copia de pe server), o dată la apariție și cel mult o dată pe zi, imediat dacă problema se
 * schimbă, apoi închidere. Totul în tranzacții anulate, cu ceasul injectat; nu presupune date de seed.
 */
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { DRIVE_ALERT_TEMPLATE, checkDriveAlert } from "./drive-alert";
import { readDriveStatus, recordDriveEvent, type DriveEvent } from "./drive-status";

const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const T0 = new Date("2031-03-10T03:17:00.000Z");
const after = (hours: number): Date => new Date(T0.getTime() + hours * 3_600_000);
const SPACE = { totalBytes: 15_000_000_000 };

let seq = 0;

async function prepare(tx: TestTx) {
  await runBaseSeed(tx);
  await tx.setting.deleteMany({ where: { key: { startsWith: "system.drive" } } });
  await tx.adminNotification.deleteMany({ where: { kind: "drive_copy_problem" } });
}

async function user(tx: TestTx, roles: string[], verified = true) {
  const id = `u-drive-${++seq}-${process.pid}`;
  const created = await tx.user.create({
    data: {
      id,
      name: "Utilizator Drive",
      email: `${id}@exemplu.test`,
      emailVerified: verified,
    },
  });
  for (const key of roles) {
    const role = await tx.role.findUniqueOrThrow({ where: { key } });
    await tx.userRole.create({ data: { userId: created.id, roleId: role.id } });
  }
  return created;
}

const record = (tx: TestTx, event: DriveEvent, at: Date) =>
  recordDriveEvent(tx, event, { now: () => at });
const check = (tx: TestTx, at: Date) => checkDriveAlert(tx, { now: at });
const emails = (tx: TestTx, recipients: string[]) =>
  tx.emailDispatch.findMany({
    where: { template: DRIVE_ALERT_TEMPLATE, recipient: { in: recipients } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
const notifications = (tx: TestTx) =>
  tx.adminNotification.findMany({ where: { kind: "drive_copy_problem" } });
const QUIET = { opened: false, reminded: false, closed: false };

describe("copia din Google Drive: avertismentul", () => {
  it("fără configurare nu se trimite nimic, oricât ar trece", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      expect(await check(tx, after(500))).toEqual(QUIET);
      expect(await emails(tx, [owner.email])).toHaveLength(0);
      expect((await readDriveStatus(tx, after(500))).health).toBe("not_configured");
    }));

  it("un eșec: o notificare și un email către cine are dreptul de stoc", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      const support = await user(tx, ["support"]);
      const unverified = await user(tx, ["owner"], false);
      await record(tx, { type: "configured" }, after(-1));
      await record(tx, { type: "failed" }, T0);
      expect(await check(tx, after(0.1))).toMatchObject({ opened: true });
      const sent = await emails(tx, [owner.email, support.email, unverified.email]);
      expect(sent.map((row) => row.recipient)).toEqual([owner.email]);
      expect(sent[0]?.data).toEqual({ problem: "failed", lastSuccessAt: null });
      expect(await notifications(tx)).toEqual([
        expect.objectContaining({
          permission: "inventory.write",
          href: "/admin/#copie-drive",
          context: "Ultima trimitere în Google Drive a eșuat",
        }),
      ]);
    }));

  it("cel mult un email pe zi; o problemă diferită se anunță imediat; apoi se închide", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      await record(tx, { type: "success", ...SPACE, freeBytes: 1_000_000_000 }, T0);
      expect(await check(tx, after(0.1))).toMatchObject({ opened: true });
      expect(await check(tx, after(20))).toEqual(QUIET);
      expect(await check(tx, after(24.2))).toMatchObject({ reminded: true });
      // trimiterea eșuează: e altă problemă, se spune acum, cu notificarea ei
      await record(tx, { type: "failed" }, after(25));
      expect(await check(tx, after(25.1))).toMatchObject({ opened: true });
      expect((await emails(tx, [owner.email])).map((row) => row.data)).toMatchObject([
        { problem: "space_low" },
        { problem: "space_low" },
        { problem: "failed" },
      ]);
      expect(await notifications(tx)).toEqual([
        expect.objectContaining({ context: "Ultima trimitere în Google Drive a eșuat" }),
      ]);
      await record(tx, { type: "success", ...SPACE, freeBytes: 9_000_000_000 }, after(26));
      expect(await check(tx, after(26.1))).toMatchObject({ closed: true });
      expect(await notifications(tx)).toHaveLength(0);
      expect(await check(tx, after(27))).toEqual(QUIET);
    }));

  it("deconectarea închide avertismentul; fiecare eveniment lasă un rând de audit", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      const rows = () => tx.auditLog.count({ where: { action: "system.drive_recorded" } });
      const before = await rows();
      await record(tx, { type: "failed" }, T0);
      await check(tx, after(0.1));
      await record(tx, { type: "removed" }, after(1));
      expect(await check(tx, after(80))).toEqual({ ...QUIET, closed: true });
      expect(await emails(tx, [owner.email])).toHaveLength(1);
      expect(await rows()).toBe(before + 2);
    }));
});
