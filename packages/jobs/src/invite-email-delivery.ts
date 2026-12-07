import { UnrecoverableError } from "bullmq";
import {
  buildAdminInviteLink,
  loadInvitationForEmail,
  redactSecrets,
  type Db,
  type MailerConfig,
} from "@ecom/core";
import { renderTemplateEmail, type EmailTheme } from "@ecom/emails";
import type { JobLogger, OutgoingMessage } from "./email-processor";
import type { DeliveryAttempt } from "./order-email-delivery";
import { formatDateTime, merchantOf, type StoreEmailSettings } from "./order-email-context";

/**
 * Trimiterea invitației de administrare. Jobul poartă DOAR jetonul, sigilat; adresa, rolul și termenul se citesc din baza
 * de date la trimitere. O invitație revocată, acceptată sau expirată nu mai primește email. Textul e fix (șablonul nu se
 * suprascrie). În loguri intră doar `jobId`, tipul și încercarea.
 */
export interface InviteEmailDeliveryDeps {
  db: Db;
  appUrl: string;
  now: () => Date;
  loadMailer(): Promise<MailerConfig | null>;
  loadTheme(): Promise<EmailTheme>;
  loadStore(): Promise<StoreEmailSettings>;
  sendMail(config: MailerConfig, message: OutgoingMessage): Promise<void>;
  logger: JobLogger;
}

export function createInviteEmailDelivery(deps: InviteEmailDeliveryDeps) {
  return async function deliver(job: { token: string }, run: DeliveryAttempt): Promise<void> {
    const kind = "admin-invite";
    let mailer: MailerConfig | null;
    try {
      mailer = await deps.loadMailer();
    } catch {
      mailer = null;
    }
    if (!mailer) {
      deps.logger.warn({ jobId: run.jobId, kind }, "email invitație: SMTP neconfigurat, renunț");
      throw new UnrecoverableError("EMAIL_NOT_CONFIGURED");
    }
    const invitation = await loadInvitationForEmail(deps.db, job.token, deps.now());
    if (!invitation) {
      deps.logger.info(
        { jobId: run.jobId, kind, outcome: "obsolete" },
        "email invitație: nimic de trimis",
      );
      return;
    }
    const link = buildAdminInviteLink(deps.appUrl, job.token);
    const secrets: string[] = [invitation.email, job.token, link];
    try {
      const store = await deps.loadStore();
      const rendered = await renderTemplateEmail(await deps.loadTheme(), "auth.admin_invite", {
        vars: {
          magazin: store.storeName,
          rol: invitation.roleName,
          expira: formatDateTime(invitation.expiresAt, store.locale, store.timeZone),
          link,
        },
        merchant: merchantOf(store),
        legal: store.legal,
        order: null,
      });
      secrets.push(rendered.html, rendered.text);
      await deps.sendMail(mailer, {
        from: { name: mailer.fromName, address: mailer.fromAddress },
        to: invitation.email,
        ...(mailer.replyTo && { replyTo: mailer.replyTo }),
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      const code =
        typeof (error as { code?: unknown }).code === "string"
          ? (error as { code: string }).code
          : "SEND_FAILED";
      // eroare NOUĂ, curățată: stiva și mesajul originale pot conține adresa, jetonul sau corpul
      throw Object.assign(new Error(`${code}: ${redactSecrets(raw, secrets)}`), {
        name: "EmailSendError",
      });
    }
    deps.logger.info({ jobId: run.jobId, kind, attempt: run.attempt }, "email invitație trimis");
  };
}
