import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ROLES, createWithPermission, type PermissionSubject } from "@ecom/core";

/**
 * «Marchează ridicată și încasată» pe server: cere `orders.mark_paid` (aceeași permisiune ca «Marchează încasat» din rambursurile
 * curierului). Un rol fără ea e refuzat ÎNAINTE de orice atingere a bazei; un buton ascuns nu e o protecție.
 */
const { state, denied, touched } = vi.hoisted(() => ({
  state: { subject: null as PermissionSubject | null },
  denied: [] as Array<{ permission: string; action?: string }>,
  touched: vi.fn(() => {
    throw new Error("baza nu trebuia atinsă");
  }),
}));

vi.mock("@/lib/session", () => ({
  withPermission: createWithPermission({
    getSubject: async () => state.subject,
    onDenied: async (attempt) => {
      denied.push({
        permission: attempt.permission,
        ...(attempt.action ? { action: attempt.action } : {}),
      });
    },
  }),
}));
vi.mock("@ecom/db", async (original) => ({ ...(await original()), getDb: touched }));
vi.mock("@/lib/admin-writes", () => ({ getAudit: touched }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const subjectOf = (key: string): PermissionSubject => {
  const role = DEFAULT_ROLES.find((r) => r.key === key)!;
  return {
    userId: `u-${key}`,
    email: `${key}@magazin.test`,
    roles: [key],
    permissions: new Set(role.permissions),
  };
};

const INPUT = { orderId: "o1", amount: "10,00", date: "2026-01-01", acceptDifference: false };

describe("permisiunea acțiunii combinate", () => {
  beforeEach(() => {
    denied.length = 0;
    touched.mockClear();
  });

  it("rolurile fără `orders.mark_paid` sunt refuzate, fără nicio atingere a bazei", async () => {
    const { markPickedUpAndCollectedAction } =
      await import("@/app/(admin)/admin/comenzi/ridicare-actions");
    const without = DEFAULT_ROLES.filter(
      (r) => r.key !== "owner" && !r.permissions.includes("orders.mark_paid"),
    );
    // Depozit pregătește și predă comenzi, dar nu încasează bani
    expect(without.map((r) => r.key)).toContain("warehouse");
    for (const role of without) {
      state.subject = subjectOf(role.key);
      await expect(markPickedUpAndCollectedAction(INPUT), role.key).rejects.toMatchObject({
        code: "AUTH_FORBIDDEN",
      });
    }
    state.subject = null;
    await expect(markPickedUpAndCollectedAction(INPUT)).rejects.toMatchObject({
      code: "AUTH_UNAUTHENTICATED",
    });
    expect(touched).not.toHaveBeenCalled();
    expect(denied.every((d) => d.permission === "orders.mark_paid")).toBe(true);
    expect(denied.every((d) => d.action === "order.cod-pickup-collected")).toBe(true);
  });

  it("cu permisiunea, intrarea se validează înainte de bază", async () => {
    const { markPickedUpAndCollectedAction } =
      await import("@/app/(admin)/admin/comenzi/ridicare-actions");
    state.subject = subjectOf("manager");
    for (const bad of [
      {},
      { ...INPUT, reference: "OP" },
      { ...INPUT, date: "ieri" },
      { ...INPUT, orderId: "" },
    ]) {
      expect(await markPickedUpAndCollectedAction(bad)).toEqual({ ok: false, code: "invalid" });
    }
    expect(await markPickedUpAndCollectedAction({ ...INPUT, amount: "abc" })).toEqual({
      ok: false,
      code: "ORDER_PAYMENT_AMOUNT_INVALID",
    });
    expect(touched).not.toHaveBeenCalled();
  });
});
