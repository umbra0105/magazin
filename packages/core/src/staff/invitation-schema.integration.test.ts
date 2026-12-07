import { randomBytes } from "node:crypto";
import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/** Constrângerile tabelei NOI `admin_invitation`: baza de date refuză stările imposibile, oricine ar scrie în ea. */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const hex = () => randomBytes(32).toString("hex");
const NOW = new Date("2027-01-10T10:00:00.000Z");
const LATER = new Date("2027-01-13T10:00:00.000Z");

interface Base {
  roleId: string;
  invitedById: string;
}

async function inWorld(fn: (tx: TestTx, base: Base) => Promise<void>): Promise<void> {
  await inRolledBackTransaction(db, async (tx) => {
    const id = `inv_${randomBytes(5).toString("hex")}`;
    await tx.user.create({ data: { id, name: "Invitator", email: `${id}@exemplu.test` } });
    const role = await tx.role.create({ data: { key: id, name: id } });
    await fn(tx, { roleId: role.id, invitedById: id });
  });
}

const row = (base: Base, over: Record<string, unknown> = {}) => ({
  ...base,
  emailNormalized: `${randomBytes(4).toString("hex")}@exemplu.test`,
  tokenHash: hex(),
  createdAt: NOW,
  expiresAt: LATER,
  ...over,
});

/** `true` dacă inserarea e acceptată; folosește un punct de salvare, ca tranzacția să rămână bună. */
async function accepted(tx: TestTx, data: ReturnType<typeof row>): Promise<boolean> {
  await tx.$executeRawUnsafe("SAVEPOINT incercare");
  try {
    await tx.adminInvitation.create({ data });
    await tx.$executeRawUnsafe("RELEASE SAVEPOINT incercare");
    return true;
  } catch {
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT incercare");
    return false;
  }
}

describe("admin_invitation", () => {
  it("acceptarea cere și momentul, și contul: una setată cu cealaltă nulă se refuză", async () => {
    await inWorld(async (tx, base) => {
      expect(await accepted(tx, row(base))).toBe(true);
      expect(await accepted(tx, row(base, { acceptedAt: NOW, acceptedUserId: "u1" }))).toBe(true);
      expect(await accepted(tx, row(base, { acceptedAt: NOW }))).toBe(false);
      expect(await accepted(tx, row(base, { acceptedUserId: "u1" }))).toBe(false);
    });
  });

  it("nu poate fi și acceptată, și revocată", async () => {
    await inWorld(async (tx, base) => {
      expect(await accepted(tx, row(base, { revokedAt: NOW }))).toBe(true);
      expect(
        await accepted(tx, row(base, { revokedAt: NOW, acceptedAt: NOW, acceptedUserId: "u1" })),
      ).toBe(false);
    });
  });

  it("hash-ul e SHA-256 în hexazecimal și unic: un token în clar nu încape", async () => {
    await inWorld(async (tx, base) => {
      const hash = hex();
      expect(await accepted(tx, row(base, { tokenHash: hash }))).toBe(true);
      expect(await accepted(tx, row(base, { tokenHash: hash }))).toBe(false);
      expect(
        await accepted(tx, row(base, { tokenHash: randomBytes(32).toString("base64url") })),
      ).toBe(false);
      expect(await accepted(tx, row(base, { tokenHash: "abc" }))).toBe(false);
    });
  });

  it("emailul e normalizat, iar termenul e după creare", async () => {
    await inWorld(async (tx, base) => {
      expect(await accepted(tx, row(base, { emailNormalized: "Ana@exemplu.test" }))).toBe(false);
      expect(await accepted(tx, row(base, { emailNormalized: " ana@exemplu.test" }))).toBe(false);
      expect(await accepted(tx, row(base, { emailNormalized: "" }))).toBe(false);
      expect(await accepted(tx, row(base, { expiresAt: NOW }))).toBe(false);
    });
  });

  it("o singură invitație deschisă pe email; cele revocate sau acceptate nu blochează", async () => {
    await inWorld(async (tx, base) => {
      const email = "unic@exemplu.test";
      const same = (over: Record<string, unknown> = {}) =>
        row(base, { emailNormalized: email, ...over });
      expect(await accepted(tx, same({ revokedAt: NOW }))).toBe(true);
      expect(await accepted(tx, same({ acceptedAt: NOW, acceptedUserId: "u1" }))).toBe(true);
      expect(await accepted(tx, same())).toBe(true);
      expect(await accepted(tx, same())).toBe(false);
    });
  });
});
