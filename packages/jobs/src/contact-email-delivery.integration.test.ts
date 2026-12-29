import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import {
  AuditService,
  CONTACT_EMAIL_TEMPLATE,
  ContactService,
  MemoryCounterStore,
  issueContactToken,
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
 * Emailul intern al unui mesaj de contact (Faza 16c), de la rândul din coadă la mesajul trimis, pe Postgres real (tranzacție
 * anulată): conținutul se citește abia la trimitere, expeditorul nu primește nimic, iar un mesaj șters sau mutat la spam
 * între timp nu mai pleacă.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const KEY = randomBytes(32).toString("base64");
const NOW = new Date("2030-03-10T12:00:00.000Z");
const TEAM = "echipa@exemplu.test";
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

async function world(tx: TestTx) {
  await tx.contactMessage.deleteMany({});
  await tx.emailDispatch.deleteMany({ where: { template: CONTACT_EMAIL_TEMPLATE } });
  await tx.setting.upsert({
    where: { key: "email.internalRecipients" },
    create: { key: "email.internalRecipients", group: "email", value: [TEAM] },
    update: { value: [TEAM] },
  });
  const service = new ContactService({
    db: tx,
    audit: new AuditService(new MemoryAudit()),
    counter: new MemoryCounterStore(),
    appKey: KEY,
    now: () => NOW,
    readLimits: async () => ({
      perIpPerHour: 50,
      unknownIpPerHour: 50,
      perEmailPerHour: 50,
      minFillSeconds: 3,
      tokenMaxAgeMinutes: 60,
      maxLinks: 2,
      retentionDays: 365,
    }),
    consentVersion: "test-1",
  });
  const send = async (name: string) => {
    await service.submit(
      {
        name,
        email: "ana@exemplu.test",
        message: "Prima linie\nA doua linie <b>ne-HTML</b>",
        consent: true,
        token: issueContactToken(KEY, new Date(NOW.getTime() - 30_000)),
      },
      { ip: null },
    );
    const message = await tx.contactMessage.findFirstOrThrow({ where: { name } });
    const dispatch = await tx.emailDispatch.findFirstOrThrow({
      where: { eventKey: `contact:${message.id}` },
    });
    return { message, dispatch };
  };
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
  const run = (id: string) => deliver(id, { jobId: "j1", attempt: 1, maxAttempts: 3 });
  const statusOf = async (id: string) =>
    (await tx.emailDispatch.findUniqueOrThrow({ where: { id } })).status;
  return { tx, send, sent, run, statusOf };
}

describe("emailul intern al unui mesaj de contact", () => {
  it("pleacă doar la echipă, cu numele, adresa, textul și legătura spre admin", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const w = await world(tx);
      const { message, dispatch } = await w.send("Ana Popescu");
      expect(w.sent).toHaveLength(0);
      await w.run(dispatch.id);
      expect(await w.statusOf(dispatch.id)).toBe("sent");
      expect(w.sent.map((m) => m.to)).toEqual([TEAM]);
      const [mail] = w.sent;
      for (const part of ["Ana Popescu", "ana@exemplu.test", "Prima linie", "A doua linie"]) {
        expect(mail?.text, part).toContain(part);
      }
      expect(mail?.text).toContain(`https://magazin.test/admin/continut/mesaje/${message.id}`);
      expect(mail?.html).not.toContain("<b>ne-HTML</b>");
      expect(mail?.subject).not.toContain("Ana");
    });
  });

  it("un mesaj șters sau mutat la spam înainte de trimitere nu mai pleacă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const w = await world(tx);
      const gone = await w.send("Șters");
      const spam = await w.send("Spam");
      await w.tx.contactMessage.delete({ where: { id: gone.message.id } });
      await w.tx.contactMessage.update({
        where: { id: spam.message.id },
        data: { status: "spam" },
      });
      await w.run(gone.dispatch.id);
      await w.run(spam.dispatch.id);
      expect(await w.statusOf(gone.dispatch.id)).toBe("skipped");
      expect(await w.statusOf(spam.dispatch.id)).toBe("skipped");
      expect(w.sent).toHaveLength(0);
    });
  });
});
