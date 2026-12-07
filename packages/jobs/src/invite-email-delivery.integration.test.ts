import { createHash, randomBytes } from "node:crypto";
import { getDb } from "@ecom/db";
import type { EmailTheme } from "@ecom/emails";
import { UnrecoverableError } from "bullmq";
import { afterAll, describe, expect, it } from "vitest";
import { inRolledBackTransaction, type TestTx } from "../../core/src/test-utils/rollback";
import type { JobLogger, OutgoingMessage } from "./email-processor";
import { createInviteEmailDelivery } from "./invite-email-delivery";
import type { StoreEmailSettings } from "./order-email-context";

/** Emailul de invitație: doar pentru o invitație încă bună; adresa și jetonul nu ajung în loguri sau în erori. */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const NOW = new Date("2027-02-10T10:00:00.000Z");
const HOUR = 3_600_000;
const MAILER = {
  host: "smtp.exemplu.test",
  port: 1025,
  secure: false,
  fromName: "Magazin",
  fromAddress: "magazin@exemplu.test",
};
const theme: EmailTheme = {
  storeName: "Piscine Demo",
  logoUrl: null,
  colors: {
    bg: "#fafafa",
    fg: "#111111",
    muted: "#555555",
    border: "#dddddd",
    primary: "#0b5fff",
    primaryFg: "#ffffff",
  },
  fontFamily: "Arial, Helvetica, sans-serif",
  radiusPx: 8,
};
const store: StoreEmailSettings = {
  storeName: "Piscine Demo",
  currency: "RON",
  locale: "ro-RO",
  timeZone: "Europe/Bucharest",
  company: {
    legalName: "Demo SRL",
    vatId: "RO1",
    tradeRegisterNo: "J1",
    address: {
      street: "Strada 1",
      city: "Cluj",
      county: "Cluj",
      postalCode: "400000",
      country: "RO",
    },
    email: "contact@exemplu.test",
    phone: "0700",
    iban: "",
    bankName: "",
  },
  legal: { anpcUrl: "", salUrl: "", odrUrl: "" },
};

const RUN = { jobId: "j1", attempt: 1, maxAttempts: 5 };

interface World {
  tx: TestTx;
  sent: OutgoingMessage[];
  logs: string[];
  token: string;
  email: string;
  deliver: (over?: { mailer?: typeof MAILER | null; fail?: string }) => Promise<void>;
}

async function inWorld(
  state: { revokedAt?: Date; acceptedAt?: Date; expiresAt?: Date },
  fn: (world: World) => Promise<void>,
): Promise<void> {
  await inRolledBackTransaction(db, async (tx) => {
    const id = `inv_${randomBytes(5).toString("hex")}`;
    await tx.user.create({ data: { id, name: "Invitator", email: `${id}@exemplu.test` } });
    const role = await tx.role.create({ data: { key: id, name: "Rol de sezon" } });
    const token = randomBytes(32).toString("base64url");
    const email = `invitat-${id}@exemplu.test`;
    await tx.adminInvitation.create({
      data: {
        emailNormalized: email,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        roleId: role.id,
        invitedById: id,
        createdAt: new Date(NOW.getTime() - HOUR),
        expiresAt: state.expiresAt ?? new Date(NOW.getTime() + HOUR),
        ...(state.revokedAt && { revokedAt: state.revokedAt }),
        ...(state.acceptedAt && { acceptedAt: state.acceptedAt, acceptedUserId: id }),
      },
    });
    const sent: OutgoingMessage[] = [];
    const logs: string[] = [];
    const logger: JobLogger = {
      info: (obj, msg) => logs.push(`${JSON.stringify(obj)} ${msg}`),
      warn: (obj, msg) => logs.push(`${JSON.stringify(obj)} ${msg}`),
      error: (obj, msg) => logs.push(`${JSON.stringify(obj)} ${msg}`),
    };
    const deliver: World["deliver"] = (over = {}) =>
      createInviteEmailDelivery({
        db: tx,
        appUrl: "https://magazin.test/orice/cale",
        now: () => NOW,
        loadMailer: async () => (over.mailer === undefined ? MAILER : over.mailer),
        loadTheme: async () => theme,
        loadStore: async () => store,
        sendMail: async (_config, message) => {
          if (over.fail) throw new Error(over.fail);
          sent.push(message);
        },
        logger,
      })({ token }, RUN);
    await fn({ tx, sent, logs, token, email, deliver });
  });
}

describe("emailul de invitație", () => {
  it("pleacă la adresa din invitație, cu linkul, rolul și termenul în ora magazinului", async () => {
    await inWorld({}, async ({ deliver, sent, logs, token, email }) => {
      await deliver();
      expect(sent).toHaveLength(1);
      expect(sent[0]?.to).toBe(email);
      expect(sent[0]?.text).toContain(`https://magazin.test/admin/invitatie/${token}`);
      expect(sent[0]?.text).toContain("Rol de sezon");
      expect(sent[0]?.text).toContain("13:00");
      const written = logs.join("\n");
      expect(written).not.toContain(token);
      expect(written).not.toContain(email);
    });
  });

  it.each([
    ["revocată", { revokedAt: NOW }],
    ["deja acceptată", { acceptedAt: NOW }],
    ["expirată", { expiresAt: NOW }],
  ])("o invitație %s nu mai primește email", async (_label, state) => {
    await inWorld(state, async ({ deliver, sent }) => {
      await deliver();
      expect(sent).toEqual([]);
    });
  });

  it("fără SMTP renunță definitiv", async () => {
    await inWorld({}, async ({ deliver, sent }) => {
      await expect(deliver({ mailer: null })).rejects.toBeInstanceOf(UnrecoverableError);
      expect(sent).toEqual([]);
    });
  });

  it("o eroare de trimitere se reîncearcă, cu mesajul curățat de adresă și de jeton", async () => {
    await inWorld({}, async ({ tx, deliver, token, email }) => {
      const row = await tx.adminInvitation.findFirstOrThrow({ where: { emailNormalized: email } });
      const error = await deliver({ fail: `550 ${email} refuzat ${token}` }).then(
        () => null,
        (e: Error) => e,
      );
      expect(error?.name).toBe("EmailSendError");
      expect(error?.message).not.toContain(email);
      expect(error?.message).not.toContain(token);
      expect(row.revokedAt).toBeNull();
    });
  });
});
