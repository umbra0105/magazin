import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import {
  AuditService,
  MemoryCounterStore,
  WITHDRAWAL_ACK_TEMPLATE,
  WITHDRAWAL_INTERNAL_TEMPLATE,
  WithdrawalService,
  type MailerConfig,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import type { EmailTheme } from "@ecom/emails";
import { MemoryAudit } from "../../core/src/test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../../core/src/test-utils/rollback";
import type { OutgoingMessage } from "./email-processor";
import type { StoreEmailSettings } from "./order-email-context";
import { createOrderEmailDelivery } from "./order-email-delivery";

/**
 * Emailurile declarației de retragere, de la rândul din coadă la mesajul trimis, pe Postgres real (tranzacție anulată):
 * cumpărătorul primește conținutul declarației cu data și ora (suport durabil), echipa primește alerta cu legătura din admin.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const TEAM = "echipa@exemplu.test";
// 14:05 în România (ora de vară): data și ora din email trebuie să fie ale magazinului
const NOW = new Date("2030-07-10T11:05:00.000Z");
const MAILER: MailerConfig = {
  host: "smtp.test",
  port: 587,
  secure: false,
  fromName: "Magazin Test",
  fromAddress: "noreply@magazin.test",
};
const THEME: EmailTheme = {
  storeName: "Magazin Test",
  logoUrl: null,
  colors: {
    bg: "#ffffff",
    fg: "#111111",
    muted: "#555555",
    border: "#dddddd",
    primary: "#0b5fff",
    primaryFg: "#ffffff",
  },
  fontFamily: "Arial, sans-serif",
  radiusPx: 6,
};
const STORE: StoreEmailSettings = {
  storeName: "Magazin Test",
  currency: "RON",
  locale: "ro-RO",
  timeZone: "Europe/Bucharest",
  company: {
    legalName: "Firma Test SRL",
    vatId: "RO12345678",
    tradeRegisterNo: "J01/001/2020",
    address: { street: "", city: "", county: "", postalCode: "", country: "RO" },
    email: "contact@magazin.test",
    phone: "0700 111 222",
    iban: "",
    bankName: "",
  },
  legal: { anpcUrl: "https://anpc.test", salUrl: "https://sal.test" },
};

async function send(tx: TestTx) {
  await tx.withdrawalStatement.deleteMany({});
  await tx.emailDispatch.deleteMany({
    where: { template: { in: [WITHDRAWAL_ACK_TEMPLATE, WITHDRAWAL_INTERNAL_TEMPLATE] } },
  });
  await tx.setting.upsert({
    where: { key: "email.internalRecipients" },
    create: { key: "email.internalRecipients", group: "email", value: [TEAM] },
    update: { value: [TEAM] },
  });
  const service = new WithdrawalService({
    db: tx,
    audit: new AuditService(new MemoryAudit()),
    counter: new MemoryCounterStore(),
    now: () => NOW,
  });
  await service.submit(
    {
      name: "Ana Santinelă",
      orderRef: "100200",
      email: "ana@exemplu.test",
      items: "Pompa de 15 mc\nFiltrul <b>mare</b>",
      clientKey: randomUUID(),
    },
    { ip: null },
  );
  const statement = await tx.withdrawalStatement.findFirstOrThrow();
  const sent: OutgoingMessage[] = [];
  const deliver = createOrderEmailDelivery({
    db: tx,
    appUrl: "https://magazin.test",
    now: () => NOW,
    loadMailer: async () => MAILER,
    loadTexts: async () => ({}),
    loadTheme: async () => THEME,
    loadStore: async () => STORE,
    loadOverride: async () => null,
    sendMail: async (_config, message) => {
      sent.push(message);
    },
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  });
  const run = async (template: string) => {
    const dispatch = await tx.emailDispatch.findFirstOrThrow({
      where: { template, eventKey: `withdrawal:${statement.id}` },
    });
    await deliver(dispatch.id, { jobId: "j1", attempt: 1, maxAttempts: 3 });
    return (await tx.emailDispatch.findUniqueOrThrow({ where: { id: dispatch.id } })).status;
  };
  return { statement, sent, run };
}

describe("emailurile declarației de retragere", () => {
  it("cumpărătorul primește conținutul declarației, cu numărul, data și ora", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const w = await send(tx);
      expect(await w.run(WITHDRAWAL_ACK_TEMPLATE)).toBe("sent");
      const [mail] = w.sent;
      expect(mail?.to).toBe("ana@exemplu.test");
      for (const part of [
        String(w.statement.number),
        "Ana Santinelă",
        "100200",
        "ana@exemplu.test",
        "Pompa de 15 mc",
        "10 iulie 2030",
        "14:05",
      ]) {
        expect(mail?.text, part).toContain(part);
      }
      expect(mail?.html).not.toContain("<b>mare</b>");
    });
  });

  it("echipa primește alerta cu starea potrivirii și legătura spre declarație", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const w = await send(tx);
      expect(await w.run(WITHDRAWAL_INTERNAL_TEMPLATE)).toBe("sent");
      const [mail] = w.sent;
      expect(mail?.to).toBe(TEAM);
      expect(mail?.text).toContain("negăsită");
      expect(mail?.text).toContain(
        `https://magazin.test/admin/comenzi/retrageri/${w.statement.id}`,
      );
    });
  });
});
