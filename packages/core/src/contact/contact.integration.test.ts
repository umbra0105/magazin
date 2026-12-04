import { randomBytes } from "node:crypto";
import { getDb } from "@ecom/db";
import { DomainError, ValidationError, getLogger } from "@ecom/shared";
import { afterAll, describe, expect, it, vi } from "vitest";
import { AuditService } from "../audit/audit-service";
import { MemoryCounterStore } from "../auth/counter-store";
import { INTERNAL_RECIPIENTS_SETTING } from "../email/order-email-triggers";
import { roleSubject } from "../test-utils/cms-fixtures";
import { wipeLegalVersions } from "../test-utils/legal-fixtures";
import { publishLegalForTest } from "../test-utils/legal-publish";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { ContactService, type ContactLimits } from "./contact-service";
import { issueContactToken } from "./contact-token";

/**
 * Formularul de contact (Faza 16c), pe Postgres real, în tranzacție anulată: anti-spam intern, notificare doar prin coadă,
 * drepturi în serviciu, jurnal fără date personale, păstrare limitată și constrângerile tabelului.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const KEY = randomBytes(32).toString("base64");
const NOW = new Date("2030-03-10T12:00:00.000Z");
const LIMITS: ContactLimits = {
  perIpPerHour: 5,
  unknownIpPerHour: 50,
  perEmailPerHour: 3,
  minFillSeconds: 3,
  tokenMaxAgeMinutes: 60,
  maxLinks: 2,
  retentionDays: 365,
};
const TEMPLATE = "internal.contact_message";

async function world(tx: TestTx, recipients: string[] = ["echipa@exemplu.test"]) {
  await wipeLegalVersions(tx);
  await tx.contactMessage.deleteMany({});
  await tx.emailDispatch.deleteMany({ where: { template: TEMPLATE } });
  await tx.setting.upsert({
    where: { key: INTERNAL_RECIPIENTS_SETTING },
    create: { key: INTERNAL_RECIPIENTS_SETTING, group: "email", value: recipients },
    update: { value: recipients },
  });
  const audit = new MemoryAudit();
  const clock = { now: NOW };
  const service = new ContactService({
    db: tx,
    audit: new AuditService(audit),
    counter: new MemoryCounterStore(),
    appKey: KEY,
    now: () => clock.now,
    readLimits: () => Promise.resolve(LIMITS),
    consentVersion: "test-1",
  });
  return {
    tx,
    audit,
    clock,
    service,
    support: roleSubject("support"),
    manager: roleSubject("manager"),
    editor: roleSubject("editor"),
    warehouse: roleSubject("warehouse"),
    reader: roleSubject("support", ["admin.access", "contact.read"]),
  };
}

type World = Awaited<ReturnType<typeof world>>;

const run = <T>(fn: (context: World) => Promise<T>, recipients?: string[]) =>
  inRolledBackTransaction(db, async (tx) => fn(await world(tx, recipients)));

/** O cerere ca de la un om: jetonul emis acum 30 de secunde. */
const form = (over: Record<string, unknown> = {}) => ({
  name: "Ioana Santinelă",
  email: "Ioana@Exemplu.test",
  phone: "0722 000 000",
  subject: "Pompă de căldură",
  message: "Bună ziua, text-santinelă despre piscină.",
  consent: true,
  website: "",
  token: issueContactToken(KEY, new Date(NOW.getTime() - 30_000)),
  ...over,
});

const send = (c: World, over: Record<string, unknown> = {}, ip: string | null = "203.0.113.5") =>
  c.service.submit(form(over), { ip });

const stored = (c: World) => c.tx.contactMessage.findMany({ orderBy: { createdAt: "asc" } });
const queued = (c: World) => c.tx.emailDispatch.findMany({ where: { template: TEMPLATE } });

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
};

const fieldsOf = async (promise: Promise<unknown>): Promise<string[]> => {
  try {
    await promise;
    return [];
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    return Object.keys((error.details as { fields: Record<string, string> }).fields).sort();
  }
};

describe("trimiterea", () => {
  it("un mesaj valid se salvează «nou», cu acordul, și pune în coadă un email intern fără conținut", async () => {
    await run(async (c) => {
      expect((await send(c)).outcome).toBe("accepted");
      const [message] = await stored(c);
      expect(message).toMatchObject({
        name: "Ioana Santinelă",
        email: "ioana@exemplu.test",
        status: "new",
        consentTextVersion: "test-1",
        consentAt: NOW,
        createdAt: NOW,
        resolvedBy: null,
      });
      const rows = await queued(c);
      expect(rows).toHaveLength(1);
      // rândul din coadă poartă doar identificatorul: textul nu rămâne în el după ștergerea mesajului
      expect(rows[0]).toMatchObject({
        status: "queued",
        audience: "internal",
        recipient: "echipa@exemplu.test",
        eventKey: `contact:${message?.id}`,
        data: { contactMessageId: message?.id },
      });
      expect(JSON.stringify(rows)).not.toContain("santinelă");
    });
  });

  it("fără destinatari interni mesajul se salvează oricum", async () => {
    await run(async (c) => {
      expect((await send(c)).outcome).toBe("accepted");
      expect(await stored(c)).toHaveLength(1);
      expect(await queued(c)).toHaveLength(0);
    }, []);
  });

  it("câmpurile greșite refuză cu mesaj pe câmp; acordul e obligatoriu; câmpurile în plus refuză", async () => {
    await run(async (c) => {
      expect(
        await fieldsOf(send(c, { name: " ", email: "nu-e-email", message: "", consent: false })),
      ).toEqual(["consent", "email", "message", "name"]);
      expect(await fieldsOf(send(c, { message: "a".repeat(5001) }, "203.0.113.6"))).toEqual([
        "message",
      ]);
      await expect(send(c, { status: "resolved" }, "203.0.113.7")).rejects.toThrow(ValidationError);
      expect(await stored(c)).toHaveLength(0);
    });
  });

  it("capcana completată: pare reușită, nu salvează nimic și nu trimite email", async () => {
    await run(async (c) => {
      expect((await send(c, { website: "https://bot.test" })).outcome).toBe("trap");
      expect(await stored(c)).toHaveLength(0);
      expect(await queued(c)).toHaveLength(0);
    });
  });

  it.each([
    ["prea repede", () => issueContactToken(KEY, new Date(NOW.getTime() - 1_000))],
    ["jeton prea vechi", () => issueContactToken(KEY, new Date(NOW.getTime() - 61 * 60_000))],
    ["jeton lipsă", () => undefined],
    ["jeton nesemnat", () => (NOW.getTime() - 30_000).toString(36)],
  ])("%s: spam, fără email", async (_label, token) => {
    await run(async (c) => {
      expect((await send(c, { token: token() })).outcome).toBe("spam");
      expect((await stored(c)).map((m) => m.status)).toEqual(["spam"]);
      expect(await queued(c)).toHaveLength(0);
    });
  });

  it("prea multe linkuri: spam; la limită trece", async () => {
    await run(async (c) => {
      const links = (n: number) =>
        Array.from({ length: n }, (_, i) => `https://x${i}.test`).join(" ");
      expect((await send(c, { message: links(2) })).outcome).toBe("accepted");
      expect((await send(c, { message: links(3) })).outcome).toBe("spam");
      expect(await queued(c)).toHaveLength(1);
    });
  });

  it("limita pe IP refuză; fără IP de încredere e o limită comună, mai largă", async () => {
    await run(async (c) => {
      for (let i = 0; i < LIMITS.perIpPerHour; i += 1) {
        await send(c, { email: `a${i}@exemplu.test` });
      }
      const refused = await send(c, { email: "b@exemplu.test" });
      expect(refused.outcome).toBe("limited");
      expect(refused.retryAfterSeconds).toBeGreaterThan(0);
      expect(await stored(c)).toHaveLength(LIMITS.perIpPerHour);
      expect((await send(c, { email: "c@exemplu.test" }, null)).outcome).toBe("accepted");
    });
  });

  it("limita pe email: peste ea mesajul merge la spam, fără email, oricare ar fi IP-ul", async () => {
    await run(async (c) => {
      const outcomes: string[] = [];
      for (let i = 0; i <= LIMITS.perEmailPerHour; i += 1) {
        outcomes.push((await send(c, {}, `198.51.100.${i}`)).outcome);
      }
      expect(outcomes).toEqual(["accepted", "accepted", "accepted", "spam"]);
      expect(await queued(c)).toHaveLength(LIMITS.perEmailPerHour);
    });
  });

  it("nimic din mesaj nu ajunge în loguri sau în jurnal", async () => {
    const logger = getLogger();
    const spies = (["info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(logger, level),
    );
    try {
      await run(async (c) => {
        await send(c);
        await send(c, { website: "x" });
        await send(c, { token: undefined });
        const [message] = await stored(c);
        await c.service.open(c.support, message!.id);
        await c.service.setStatus(c.support, message!.id, "resolved");
        await c.service.deleteAllFromEmail(c.support, message!.id);
        const traces = JSON.stringify([c.audit.rows, spies.map((spy) => spy.mock.calls)]);
        for (const secret of ["santinelă", "Santinelă", "ioana@", "Ioana@", "0722", "Pompă"]) {
          expect(traces, secret).not.toContain(secret);
        }
      });
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe("căsuța din admin", () => {
  it("drepturi: Suport și Manager văd și modifică; Editorul de conținut și Depozitul nu văd nimic", async () => {
    await run(async (c) => {
      await send(c);
      const [message] = await stored(c);
      const id = message!.id;
      for (const subject of [c.editor, c.warehouse, null]) {
        for (const call of [
          () => c.service.list(subject, {}),
          () => c.service.open(subject, id),
          () => c.service.setStatus(subject, id, "read"),
          () => c.service.delete(subject, id),
          () => c.service.deleteAllFromEmail(subject, id),
        ]) {
          expect(["AUTH_FORBIDDEN", "AUTH_UNAUTHENTICATED"]).toContain(await codeOf(call()));
        }
      }
      expect((await c.service.list(c.manager, {})).total).toBe(1);
      await c.service.open(c.reader, id);
      for (const write of [
        () => c.service.setStatus(c.reader, id, "read"),
        () => c.service.delete(c.reader, id),
        () => c.service.deleteAllFromEmail(c.reader, id),
      ]) {
        expect(await codeOf(write())).toBe("AUTH_FORBIDDEN");
      }
      expect(await stored(c)).toHaveLength(1);
    });
  });

  it("lista: spamul stă separat, filtrele și căutarea merg, textul mesajului nu e în rânduri", async () => {
    await run(async (c) => {
      await send(c);
      await send(c, { name: "Andrei Pop", email: "andrei@exemplu.test" });
      await send(c, { name: "Robot", email: "robot@exemplu.test", token: undefined });
      const all = await c.service.list(c.support, {});
      expect(all.rows.map((r) => r.name).sort()).toEqual(["Andrei Pop", "Ioana Santinelă"]);
      expect(all.newCount).toBe(2);
      expect(JSON.stringify(all)).not.toContain("text-santinelă");
      const names = async (query: Record<string, unknown>) =>
        (await c.service.list(c.support, query)).rows.map((r) => r.name);
      expect(await names({ view: "spam" })).toEqual(["Robot"]);
      expect(await names({ q: "andrei@" })).toEqual(["Andrei Pop"]);
      expect(await names({ q: "SANTIN" })).toEqual(["Ioana Santinelă"]);
      expect(await names({ view: "resolved" })).toEqual([]);
    });
  });

  it("stările: rezolvatul poartă cine și când, celelalte nu; deschiderea nu schimbă starea; fiecare lasă urmă doar cu id", async () => {
    await run(async (c) => {
      await send(c);
      const [message] = await stored(c);
      const id = message!.id;
      expect((await c.service.open(c.support, id)).message).toContain("text-santinelă");
      expect((await stored(c))[0]?.status).toBe("new");
      await c.service.setStatus(c.support, id, "resolved");
      expect((await stored(c))[0]).toMatchObject({
        status: "resolved",
        resolvedBy: c.support.email,
        resolvedAt: NOW,
      });
      await c.service.setStatus(c.support, id, "read");
      expect((await stored(c))[0]).toMatchObject({ status: "read", resolvedBy: null });
      await c.service.delete(c.support, id);
      expect(await codeOf(c.service.open(c.support, id))).toBe("CONTACT_MESSAGE_NOT_FOUND");
      expect(c.audit.rows.map((row) => [row.action, row.entityId])).toEqual([
        ["contact.view", id],
        ["contact.status", id],
        ["contact.status", id],
        ["contact.delete", id],
      ]);
    });
  });

  it("«Șterge toate mesajele acestui email» șterge doar acel email și scrie numărul", async () => {
    await run(async (c) => {
      await send(c);
      await send(c, { email: "IOANA@exemplu.test" });
      await send(c, { email: "ioana@exemplu.testx" });
      await send(c, { email: "alt@exemplu.test" });
      const [first] = await stored(c);
      expect(await c.service.deleteAllFromEmail(c.support, first!.id)).toBe(2);
      expect((await stored(c)).map((m) => m.email).sort()).toEqual([
        "alt@exemplu.test",
        "ioana@exemplu.testx",
      ]);
      expect(c.audit.rows.at(-1)).toMatchObject({
        action: "contact.delete_by_email",
        after: { count: 2 },
      });
    });
  });
});

describe("păstrarea", () => {
  it("jobul șterge definitiv exact mesajele mai vechi decât durata și scrie doar numărul", async () => {
    await run(async (c) => {
      const day = 86_400_000;
      const ages = [0, 364, 365, 366, 900];
      for (const [i, age] of ages.entries()) {
        c.clock.now = new Date(NOW.getTime() - age * day);
        await send(
          c,
          {
            email: `v${age}@exemplu.test`,
            token: issueContactToken(KEY, new Date(c.clock.now.getTime() - 30_000)),
          },
          `192.0.2.${i}`,
        );
      }
      c.clock.now = NOW;
      expect(await c.service.purgeExpired()).toBe(2);
      expect((await stored(c)).map((m) => m.email)).toEqual([
        "v365@exemplu.test",
        "v364@exemplu.test",
        "v0@exemplu.test",
      ]);
      expect(c.audit.rows).toEqual([
        expect.objectContaining({
          action: "contact.retention.purge",
          actorId: null,
          after: { count: 2 },
        }),
      ]);
      expect(await c.service.purgeExpired()).toBe(0);
      expect(c.audit.rows).toHaveLength(1);
    });
  });
});

describe("constrângerile tabelului", () => {
  const base = {
    name: "N",
    email: "a@b.test",
    phone: null as string | null,
    subject: null as string | null,
    message: "M",
    version: "v",
    status: "new",
    by: null as string | null,
    at: null as Date | null,
  };
  const insert = (over: Partial<Record<keyof typeof base, string | Date | null>>) => {
    const r = { ...base, ...over };
    return inRolledBackTransaction(
      db,
      (tx) => tx.$executeRaw`INSERT INTO contact_message
        (id, name, email, phone, subject, message, "consentAt", "consentTextVersion", status, "resolvedBy", "resolvedAt")
        VALUES (${randomBytes(8).toString("hex")}, ${r.name}, ${r.email}, ${r.phone}, ${r.subject}, ${r.message},
        now(), ${r.version}, ${r.status}, ${r.by}, ${r.at})`,
    );
  };

  it("acceptă un rând valid, nou sau rezolvat", async () => {
    await expect(insert({})).resolves.toBe(1);
    await expect(insert({ status: "resolved", by: "cineva", at: new Date() })).resolves.toBe(1);
  });

  it("starea e din listă, iar «cine» și «când» vin împreună și doar la rezolvat", async () => {
    await expect(insert({ status: "sters" })).rejects.toThrow("contact_message_status_check");
    for (const over of [
      { status: "resolved" },
      { status: "resolved", by: "cineva" },
      { status: "resolved", at: new Date() },
      { by: "cineva" },
      { at: new Date() },
      { by: "cineva", at: new Date() },
    ]) {
      await expect(insert(over), JSON.stringify(over)).rejects.toThrow(
        "contact_message_resolved_check",
      );
    }
  });

  it("lungimile: obligatoriile nu sunt goale, opționalele sunt lipsă sau completate", async () => {
    for (const over of [
      { name: " " },
      { email: "a" },
      { message: "" },
      { message: "a".repeat(5001) },
      { phone: "" },
      { subject: "" },
      { version: "" },
    ]) {
      await expect(insert(over), JSON.stringify(over).slice(0, 40)).rejects.toThrow(
        "contact_message_lengths_check",
      );
    }
  });
});

describe("acordul de lângă bifă și politica de confidențialitate (Faza 16d)", () => {
  it("cu politica publicată, mesajul păstrează versiunea ei; fără, versiunea textului de azi", async () => {
    await run(async (c) => {
      await publishLegalForTest(c.tx, "terms", () => NOW);
      await send(c, { email: "unu@exemplu.test" });
      await publishLegalForTest(c.tx, "privacy", () => NOW);
      await send(c, { email: "doi@exemplu.test" });
      await publishLegalForTest(c.tx, "privacy", () => NOW);
      await send(c, { email: "trei@exemplu.test" });
      const versions = new Map(
        (await stored(c)).map((message) => [message.email, message.consentTextVersion]),
      );
      expect(versions.get("unu@exemplu.test")).toBe("test-1");
      expect(versions.get("doi@exemplu.test")).toBe("privacy=1");
      expect(versions.get("trei@exemplu.test")).toBe("privacy=2");
    });
  });
});
