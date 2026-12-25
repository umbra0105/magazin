/**
 * Avertismentul pentru copia zilnică pe Postgres real (mini-faza `alerta-copie`): starea scrisă de evenimentele de pe server,
 * notificarea din administrare și emailul (aceiași destinatari ca la alerta de stoc), o dată la apariție și cel mult o dată pe
 * zi, apoi închiderea la prima copie reușită. Totul în tranzacții anulate, cu ceasul injectat; nu presupune date de seed.
 */
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { BACKUP_ALERT_TEMPLATE, checkBackupAlert, isBackupAlertRecipient } from "./backup-alert";
import { readBackupStatus, recordBackupEvent, type BackupEvent } from "./backup-status";

const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const T0 = new Date("2031-03-10T03:17:00.000Z");
const after = (hours: number): Date => new Date(T0.getTime() + hours * 3_600_000);

let seq = 0;

async function prepare(tx: TestTx) {
  await runBaseSeed(tx);
  await tx.setting.deleteMany({ where: { key: { startsWith: "system.backup" } } });
  await tx.adminNotification.deleteMany({ where: { kind: "backup_problem" } });
}

async function user(tx: TestTx, roles: string[], verified = true) {
  const id = `u-copie-${++seq}-${process.pid}`;
  const created = await tx.user.create({
    data: {
      id,
      name: "Utilizator copie",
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

const record = (tx: TestTx, event: BackupEvent, at: Date) =>
  recordBackupEvent(tx, event, { now: () => at });
const check = (tx: TestTx, at: Date) => checkBackupAlert(tx, { now: at });

const emails = (tx: TestTx, recipients: string[]) =>
  tx.emailDispatch.findMany({
    where: { template: BACKUP_ALERT_TEMPLATE, recipient: { in: recipients } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
const notifications = (tx: TestTx) =>
  tx.adminNotification.findMany({ where: { kind: "backup_problem" } });

describe("copia zilnică: avertismentul", () => {
  it("fără programare anunțată nu se trimite nimic, oricât ar trece", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      expect(await check(tx, after(500))).toEqual({
        opened: false,
        reminded: false,
        closed: false,
      });
      expect(await emails(tx, [owner.email])).toHaveLength(0);
      expect((await readBackupStatus(tx, after(500))).health).toBe("not_configured");
    }));

  it("un eșec: o notificare și un email către aceiași destinatari ca la alerta de stoc", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      const manager = await user(tx, ["manager"]);
      const support = await user(tx, ["support"]);
      const unverified = await user(tx, ["owner"], false);
      const all = [owner, manager, support, unverified].map((u) => u.email);

      await record(tx, { type: "scheduled", time: "03:17" }, after(-2));
      await record(tx, { type: "failed" }, T0);
      expect(await check(tx, after(0.1))).toMatchObject({ opened: true });

      const sent = await emails(tx, all);
      expect(sent.map((row) => row.recipient).sort()).toEqual([owner.email, manager.email].sort());
      expect(sent[0]).toMatchObject({ audience: "internal", status: "queued", orderId: null });
      expect(sent[0]?.data).toEqual({ problem: "failed", lastSuccessAt: null });
      expect(await notifications(tx)).toEqual([
        expect.objectContaining({
          permission: "inventory.write",
          href: "/admin/#copie-de-siguranta",
          context: "Ultima copie programată a eșuat",
        }),
      ]);
      expect(await isBackupAlertRecipient(tx, manager.email)).toBe(true);
      expect(await isBackupAlertRecipient(tx, support.email)).toBe(false);
    }));

  it("un email la apariție și cel mult unul pe zi cât ține problema", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      await record(tx, { type: "scheduled", time: "03:17" }, T0);

      expect(await check(tx, after(26))).toMatchObject({ opened: false });
      expect(await check(tx, after(27))).toMatchObject({ opened: true });
      for (const hours of [27.1, 30, 50.9]) {
        expect(await check(tx, after(hours))).toEqual({
          opened: false,
          reminded: false,
          closed: false,
        });
      }
      expect(await emails(tx, [owner.email])).toHaveLength(1);
      expect(await check(tx, after(51))).toMatchObject({ reminded: true });
      expect(await check(tx, after(52))).toMatchObject({ reminded: false });
      expect(await emails(tx, [owner.email])).toHaveLength(2);
      expect(await notifications(tx)).toHaveLength(1);
    }));

  it("următoarea copie reușită închide avertismentul; un eșec nou e un episod nou", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      await record(tx, { type: "failed" }, T0);
      await check(tx, after(0.1));

      await record(tx, { type: "success" }, after(1));
      expect(await check(tx, after(1.1))).toMatchObject({ closed: true });
      expect(await notifications(tx)).toHaveLength(0);
      expect(await readBackupStatus(tx, after(1.1))).toMatchObject({ health: "ok" });
      expect(await check(tx, after(2))).toEqual({
        opened: false,
        reminded: false,
        closed: false,
      });

      await record(tx, { type: "failed" }, after(3));
      expect(await check(tx, after(3.1))).toMatchObject({ opened: true });
      expect(await emails(tx, [owner.email])).toHaveLength(2);
    }));

  it("programarea scoasă: niciun email, avertismentul se închide", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const owner = await user(tx, ["owner"]);
      await record(tx, { type: "failed" }, T0);
      await check(tx, after(0.1));
      await record(tx, { type: "unscheduled" }, after(1));
      expect(await check(tx, after(80))).toEqual({ opened: false, reminded: false, closed: true });
      expect(await emails(tx, [owner.email])).toHaveLength(1);
      expect((await readBackupStatus(tx, after(80))).health).toBe("off");
    }));

  it("fiecare eveniment lasă un rând de audit, fără alte date decât starea copiei", () =>
    inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const rows = () =>
        tx.auditLog.findMany({
          where: { action: "system.backup_recorded" },
          select: { after: true },
        });
      const before = (await rows()).length;
      await record(tx, { type: "scheduled", time: "03:17" }, T0);
      await record(tx, { type: "success" }, after(1));
      const added = (await rows()).slice(before);
      expect(added).toHaveLength(2);
      for (const row of added) {
        expect(Object.keys(row.after as object).sort()).toEqual([
          "event",
          "lastFailureAt",
          "lastSuccessAt",
          "scheduled",
          "since",
          "time",
        ]);
      }
    }));
});
