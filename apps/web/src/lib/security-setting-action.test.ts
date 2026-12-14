import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ROLES,
  createWithPermission,
  type PermissionSubject,
  type SettingActor,
} from "@ecom/core";

/**
 * Acțiunea generică de setări (`updateSetting`): pentru cheile de securitate cere `settings.security.write`, nu doar
 * `settings.write` (Faza 18a, C-41). Verificarea din serviciul de scrieri e testată separat, pe baza reală.
 */
const { state, denied, written } = vi.hoisted(() => ({
  state: { subject: null as PermissionSubject | null },
  denied: [] as string[],
  written: [] as Array<{ key: string; mayWriteSecurity: boolean }>,
}));

vi.mock("@/lib/session", () => ({
  withPermission: createWithPermission({
    getSubject: async () => state.subject,
    onDenied: async (attempt) => {
      denied.push(attempt.permission);
    },
  }),
}));
vi.mock("@/lib/admin-writes", () => ({
  getAdminWrites: () => ({
    updateSetting: async (input: { key: string }, actor: SettingActor) => {
      written.push({
        key: input.key,
        mayWriteSecurity: actor.can?.("settings.security.write") ?? false,
      });
    },
  }),
}));

const subject = (role: string, permissions: readonly string[]): PermissionSubject => ({
  userId: `u-${role}`,
  email: `${role}@magazin.test`,
  roles: [role],
  permissions: new Set(permissions),
});
const system = (key: string) => subject(key, DEFAULT_ROLES.find((r) => r.key === key)!.permissions);

describe("updateSetting (acțiunea generică)", () => {
  beforeEach(() => {
    denied.length = 0;
    written.length = 0;
  });

  it("Admin, cu settings.write dar fără permisiunea nouă, e refuzat la fiecare cheie de securitate", async () => {
    const { updateSetting } = await import("@/app/(admin)/admin/setari/actions");
    state.subject = system("admin");
    for (const key of [
      "auth.trustedProxyHops",
      "imageImport.allowedHosts",
      "monitoring.sentryDsn",
      "import.stepMaxAttempts",
    ]) {
      await expect(updateSetting({ key, value: 1 }), key).rejects.toMatchObject({
        code: "AUTH_FORBIDDEN",
      });
    }
    expect(written).toEqual([]);
    expect(denied).toEqual(Array(4).fill("settings.security.write"));
  });

  it("Owner și un rol cu ambele permisiuni scriu; o cheie obișnuită nu cere permisiunea nouă", async () => {
    const { updateSetting } = await import("@/app/(admin)/admin/setari/actions");
    state.subject = system("owner");
    await updateSetting({ key: "auth.trustedProxyHops", value: 1 });
    state.subject = subject("custom-x", [
      "admin.access",
      "settings.write",
      "settings.security.write",
    ]);
    await updateSetting({ key: "monitoring.sentryDsn", value: "" });
    state.subject = system("admin");
    await updateSetting({ key: "general.storeName", value: "Nume" });
    expect(written).toEqual([
      { key: "auth.trustedProxyHops", mayWriteSecurity: true },
      { key: "monitoring.sentryDsn", mayWriteSecurity: true },
      { key: "general.storeName", mayWriteSecurity: false },
    ]);
    expect(denied).toEqual([]);
  });
});
