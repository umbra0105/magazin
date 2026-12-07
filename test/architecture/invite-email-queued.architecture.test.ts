import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Invitația de administrare pleacă DOAR prin coadă: nimic din calea unei cereri nu trimite email (un server SMTP lent sau
 * picat n-ar bloca cererea și n-ar pune adresa sau jetonul într-o eroare întoarsă). Serviciile conturilor nu scriu în
 * loguri: au în mână emailuri, parole și jetoane.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

const staffSources = readdirSync(join(root, "packages/core/src/staff"))
  .filter((name) => name.endsWith(".ts") && !name.includes(".test."))
  .map((name) => `packages/core/src/staff/${name}`);

const requestPath = [
  ...staffSources,
  "apps/web/src/lib/staff-admin.ts",
  "apps/web/src/app/(admin)/admin/setari/utilizatori/actions.ts",
  "apps/web/src/app/(auth)/admin/invitatie/[token]/actions.ts",
];

const SENDS = /\b(sendViaSmtp|sendMail|nodemailer|createTransport)\b/;
const LOGS = /\b(getLogger|console\.(log|info|warn|error))\b/;

describe("invitația pleacă prin coadă", () => {
  it("scanează sursele reale", () => {
    expect(staffSources.length).toBeGreaterThanOrEqual(6);
  });

  it("nimic din calea cererii nu trimite email direct", () => {
    expect(requestPath.filter((path) => SENDS.test(read(path)))).toEqual([]);
    expect(read("apps/web/src/lib/staff-admin.ts")).toContain("queueAdminInvite(token)");
  });

  it("serviciile conturilor nu scriu în loguri", () => {
    expect(staffSources.filter((path) => LOGS.test(read(path)))).toEqual([]);
  });

  it("detectorul prinde o trimitere directă", () => {
    expect(SENDS.test("await sendViaSmtp(mailer, message)")).toBe(true);
    expect(LOGS.test("getLogger().info({ token })")).toBe(true);
  });
});
