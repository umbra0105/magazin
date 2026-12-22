import { describe, expect, it } from "vitest";
import { AuditService, type AuditRow } from "../audit/audit-service";
import type { TwoFactorEvent } from "./two-factor";
import { recordTwoFactorEvent } from "./two-factor-audit";

type Stored = Omit<AuditRow, "id" | "createdAt">;

async function recorded(event: TwoFactorEvent): Promise<Stored[]> {
  const rows: Stored[] = [];
  const audit = new AuditService({
    append: async (row) => {
      rows.push(row);
    },
    list: async () => [],
  });
  await recordTwoFactorEvent(audit, async (id) => `${id}@magazin.test`, event);
  return rows;
}

describe("evenimentele 2FA în jurnal", () => {
  it.each(["enabled", "disabled", "backup_codes_regenerated", "backup_code_used"] as const)(
    "%s: actorul e contul însuși, fără alte date",
    async (type) => {
      expect(await recorded({ type, userId: "u1" })).toEqual([
        expect.objectContaining({
          actorId: "u1",
          actorLabel: "u1@magazin.test",
          action: `auth.two_factor.${type}`,
          entity: "user",
          entityId: "u1",
          before: null,
          after: null,
        }),
      ]);
    },
  );

  it("blocarea contului e scrisă de sistem, cu durata (lizibilă, nu mascată)", async () => {
    expect(await recorded({ type: "locked", userId: "u1", lockoutMinutes: 15 })).toEqual([
      expect.objectContaining({
        actorId: "system",
        action: "auth.two_factor.locked",
        entityId: "u1",
        after: { lockoutMinutes: 15 },
      }),
    ]);
  });

  it("blocarea unei adrese nu numește niciun cont și nu scrie adresa", async () => {
    expect(await recorded({ type: "ip_locked", lockoutMinutes: 30 })).toEqual([
      expect.objectContaining({
        action: "auth.two_factor.ip_locked",
        entity: "auth",
        entityId: null,
        after: { lockoutMinutes: 30 },
      }),
    ]);
  });
});
