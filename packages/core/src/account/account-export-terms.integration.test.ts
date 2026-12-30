import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { NOW, harness } from "../test-utils/checkout-fixtures";
import { buildAccountExport } from "./account-export";

const db = getDb();
afterAll(() => db.$disconnect());

/** «Descarcă datele»: acordul dat la crearea contului face parte din datele clientului. */
describe("exportul contului: acordul de la crearea contului", () => {
  it("dă momentul, textul și versiunea; un cont mai vechi are null", async () => {
    await harness(async (h) => {
      const create = (data: Record<string, unknown>) => {
        const id = `u_${randomUUID().slice(0, 8)}`;
        return h.tx.user.create({
          data: { id, name: "Client", email: `${id}@test.invalid`, ...data },
        });
      };
      const accepted = await create({
        termsAcceptedAt: NOW,
        termsConsentText: "Text acceptat",
        termsConsentVersion: "terms=1;privacy=1",
      });
      const old = await create({});
      const read = async (user: { id: string; email: string }) =>
        (await buildAccountExport(h.tx, { ...user, emailVerified: false }, NOW))[
          "account"
        ] as Record<string, unknown>;

      expect((await read(accepted))["termsAcceptance"]).toEqual({
        acceptedAt: NOW.toISOString(),
        text: "Text acceptat",
        version: "terms=1;privacy=1",
      });
      expect((await read(old))["termsAcceptance"]).toBeNull();
    });
  });
});
