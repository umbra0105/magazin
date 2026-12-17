"use server";

import {
  saveSmtpSettings,
  sendSmtpTest,
  testSmtpConnection,
  type SaveSmtpResult,
  type SmtpEmailResult,
  type SmtpTestResult,
} from "@/lib/smtp-admin";
import { withPermission } from "@/lib/session";

/**
 * Serverul SMTP al magazinului (Faza 11), doar pentru `email.configure` (Owner, ca la cheile de integrare). Logica e în
 * `lib/smtp-admin.ts`, comună cu asistentul de instalare.
 */
export const saveSmtpAction = withPermission(
  "email.configure",
  async (raw: unknown, subject): Promise<SaveSmtpResult> =>
    saveSmtpSettings(raw, { id: subject.userId, label: subject.email }),
  { action: "email.smtp.save", entity: "integration" },
);

export const testSmtpConnectionAction = withPermission(
  "email.configure",
  async (_raw: unknown, subject): Promise<SmtpTestResult> =>
    testSmtpConnection({ id: subject.userId, label: subject.email }),
  { action: "email.smtp.test-connection", entity: "integration" },
);

export const sendSmtpTestEmailAction = withPermission(
  "email.configure",
  async (raw: unknown, subject): Promise<SmtpEmailResult> =>
    sendSmtpTest(raw, { id: subject.userId, label: subject.email }),
  { action: "email.smtp.test-email", entity: "integration" },
);
