import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { NOW, harness, type Harness } from "../test-utils/checkout-fixtures";
import { setSetting } from "../test-utils/loyalty-fixtures";
import { createStaff } from "../test-utils/staff-fixtures";
import {
  LATE_REPORT_TEMPLATE,
  SALES_REPORT_TEMPLATE,
  enqueueScheduledReports,
  scheduledReportRecipient,
  type ScheduledReportsConfig,
} from "./scheduled-reports";

/**
 * Rapoartele programate pe email, pe Postgres real, în tranzacție anulată (Faza 20a): doar conturi de personal eligibile, o singură
 * dată pe (raport, destinatar, perioadă), reverificare la trimitere, fără date personale în datele din coadă. Ceasul e injectat (`NOW`).
 */
const db = getDb();
afterAll(() => db.$disconnect());

const TZ = "Europe/Bucharest";
const context = {
  now: NOW,
  timeZone: TZ,
  late: { timeZone: TZ, nonWorkingDates: [], lateAfterWorkdays: 3 },
};
const AGO = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const config = (over: Partial<ScheduledReportsConfig>): ScheduledReportsConfig => ({
  salesEnabled: false,
  salesFrequency: "weekly",
  salesRecipients: [],
  lateEnabled: false,
  lateRecipients: [],
  ...over,
});

async function lateShipment(h: Harness) {
  const product = await h.product();
  const owner = await h.fill([{ variantId: product.variantId }]);
  const { orderId } = await h.checkout.place(owner, await h.input(owner));
  await h.tx.shipment.create({
    data: {
      orderId,
      kind: "outbound",
      mode: "manual",
      carrier: "Transportator",
      awb: `AWB-${randomUUID().slice(0, 8)}`,
      status: "in_transit",
      createdAt: AGO(12),
    },
  });
}

const dispatchesOf = (h: Harness, template: string) =>
  h.tx.emailDispatch.findMany({ where: { template }, orderBy: { recipient: "asc" } });

async function enable(h: Harness, over: Record<string, unknown>) {
  for (const [key, value] of Object.entries(over)) await setSetting(h.tx, `reports.${key}`, value);
}

describe("Vânzări programat: destinatari eligibili, o singură dată", () => {
  it("doar conturile cu `reports.financial`; contabilul primește, suportul nu (nu are permisiunea)", async () => {
    await harness(async (h) => {
      const accountant = await createStaff(h.tx, "accountant");
      const support = await createStaff(h.tx, "support");
      const result = await enqueueScheduledReports(
        h.tx,
        config({ salesEnabled: true, salesRecipients: [accountant.userId, support.userId] }),
        context,
      );
      expect(result.sales).toBe(1);
      const rows = await dispatchesOf(h, SALES_REPORT_TEMPLATE);
      expect(rows.map((r) => r.recipient)).toEqual([accountant.email.toLowerCase()]);
      expect(rows[0]).toMatchObject({ audience: "internal", status: "queued" });
    });
  });

  it("nu trimite adrese libere: un id care nu e un cont nu produce nimic", async () => {
    await harness(async (h) => {
      const result = await enqueueScheduledReports(
        h.tx,
        config({ salesEnabled: true, salesRecipients: ["nimeni@exemplu.test", "u-inexistent"] }),
        context,
      );
      expect(result.sales).toBe(0);
      expect(await dispatchesOf(h, SALES_REPORT_TEMPLATE)).toHaveLength(0);
    });
  });

  it("idempotent: a doua rulare, repornirea workerului și un al doilea worker nu dublează; altă săptămână = alt email", async () => {
    await harness(async (h) => {
      const accountant = await createStaff(h.tx, "accountant");
      const cfg = config({ salesEnabled: true, salesRecipients: [accountant.userId] });
      expect((await enqueueScheduledReports(h.tx, cfg, context)).sales).toBe(1);
      expect((await enqueueScheduledReports(h.tx, cfg, context)).sales).toBe(0);
      const later = { ...context, now: new Date(NOW.getTime() + 3 * 3_600_000) };
      expect((await enqueueScheduledReports(h.tx, cfg, later)).sales).toBe(0); // aceeași săptămână
      expect(await dispatchesOf(h, SALES_REPORT_TEMPLATE)).toHaveLength(1);
      const nextWeek = { ...context, now: new Date(NOW.getTime() + 7 * 86_400_000) };
      expect((await enqueueScheduledReports(h.tx, cfg, nextWeek)).sales).toBe(1);
      expect(await dispatchesOf(h, SALES_REPORT_TEMPLATE)).toHaveLength(2);
    });
  });

  it("dezactivat: nu pune nimic în coadă", async () => {
    await harness(async (h) => {
      const accountant = await createStaff(h.tx, "accountant");
      const result = await enqueueScheduledReports(
        h.tx,
        config({ salesEnabled: false, salesRecipients: [accountant.userId] }),
        context,
      );
      expect(result).toEqual({ sales: 0, late: 0 });
    });
  });

  it("conturile fără rol, neverificate sau anonimizate nu primesc nimic, fără eroare", async () => {
    await harness(async (h) => {
      const accountant = await createStaff(h.tx, "accountant");
      const revoked = await createStaff(h.tx, "accountant");
      await h.tx.userRole.deleteMany({ where: { userId: revoked.userId } });
      const unverified = await createStaff(h.tx, "accountant");
      await h.tx.user.update({ where: { id: unverified.userId }, data: { emailVerified: false } });
      const anonymized = await createStaff(h.tx, "accountant");
      await h.tx.user.update({ where: { id: anonymized.userId }, data: { anonymizedAt: NOW } });
      const result = await enqueueScheduledReports(
        h.tx,
        config({
          salesEnabled: true,
          salesRecipients: [
            accountant.userId,
            revoked.userId,
            unverified.userId,
            anonymized.userId,
          ],
        }),
        context,
      );
      expect(result.sales).toBe(1);
      expect((await dispatchesOf(h, SALES_REPORT_TEMPLATE)).map((r) => r.recipient)).toEqual([
        accountant.email.toLowerCase(),
      ]);
    });
  });

  it("datele din coadă conțin doar perioada și id-ul contului, nicio dată personală sau sumă", async () => {
    await harness(async (h) => {
      const accountant = await createStaff(h.tx, "accountant");
      await enqueueScheduledReports(
        h.tx,
        config({
          salesEnabled: true,
          salesFrequency: "monthly",
          salesRecipients: [accountant.userId],
        }),
        context,
      );
      const [row] = await dispatchesOf(h, SALES_REPORT_TEMPLATE);
      expect(row?.data).toEqual({
        userId: accountant.userId,
        frequency: "monthly",
        from: "2030-05-01",
        to: "2030-05-31",
      });
      expect(row?.orderId).toBeNull();
    });
  });
});

describe("Colete întârziate programat: doar dacă există cel puțin unul", () => {
  it("fără colete întârziate nu pleacă nimic; cu unul, un email pe destinatar și pe zi", async () => {
    await harness(async (h) => {
      const accountant = await createStaff(h.tx, "accountant");
      const support = await createStaff(h.tx, "support"); // fără reports.read
      // baza comună poate avea colete întârziate comise de alte teste: fără ele nu pot dovedi cazul gol, deci îl simulez cu un prag uriaș
      const strict = {
        ...context,
        late: { ...context.late, lateAfterWorkdays: 30 },
        now: AGO(3650),
      };
      const cfg = config({
        lateEnabled: true,
        lateRecipients: [accountant.userId, support.userId],
      });
      expect((await enqueueScheduledReports(h.tx, cfg, strict)).late).toBe(0);

      await lateShipment(h);
      const result = await enqueueScheduledReports(h.tx, cfg, context);
      expect(result.late).toBe(1);
      expect((await enqueueScheduledReports(h.tx, cfg, context)).late).toBe(0);
      const rows = await dispatchesOf(h, LATE_REPORT_TEMPLATE);
      expect(rows.map((r) => r.recipient)).toEqual([accountant.email.toLowerCase()]);
      expect(rows[0]?.eventKey).toBe("report-late:2030-06-15");
    });
  });
});

describe("la trimitere, destinatarul se reverifică", () => {
  it("rolul retras, scoaterea din listă sau dezactivarea raportului după punerea în coadă = nimic de trimis", async () => {
    await harness(async (h) => {
      const accountant = await createStaff(h.tx, "accountant");
      await enable(h, { salesEnabled: true, salesRecipients: [accountant.userId] });
      await enqueueScheduledReports(
        h.tx,
        config({ salesEnabled: true, salesRecipients: [accountant.userId] }),
        context,
      );
      const [row] = await dispatchesOf(h, SALES_REPORT_TEMPLATE);
      if (!row) throw new Error("emailul nu s-a pus în coadă");
      const check = () => scheduledReportRecipient(h.tx, row);
      expect((await check())?.userId).toBe(accountant.userId);

      await enable(h, { salesRecipients: [] });
      expect(await check()).toBeNull(); // scos din listă
      await enable(h, { salesRecipients: [accountant.userId], salesEnabled: false });
      expect(await check()).toBeNull(); // raport dezactivat
      await enable(h, { salesEnabled: true });
      expect((await check())?.userId).toBe(accountant.userId);
      await h.tx.userRole.deleteMany({ where: { userId: accountant.userId } });
      expect(await check()).toBeNull(); // rol retras
    });
  });

  it("alt destinatar decât al contului din date, șablon necunoscut sau date lipsă: refuzat", async () => {
    await harness(async (h) => {
      const accountant = await createStaff(h.tx, "accountant");
      await enable(h, { salesEnabled: true, salesRecipients: [accountant.userId] });
      const base = { template: SALES_REPORT_TEMPLATE, data: { userId: accountant.userId } };
      expect(
        await scheduledReportRecipient(h.tx, { ...base, recipient: "altcineva@exemplu.test" }),
      ).toBeNull();
      expect(
        await scheduledReportRecipient(h.tx, { ...base, recipient: accountant.email }),
      ).not.toBeNull();
      expect(
        await scheduledReportRecipient(h.tx, {
          template: SALES_REPORT_TEMPLATE,
          recipient: accountant.email,
          data: null,
        }),
      ).toBeNull();
    });
  });
});
