"use server";

import { z } from "zod";
import { getContactService } from "@/lib/contact";
import { productFailure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile căsuței de mesaje (Faza 16c). Toate cer `contact.write`, verificat aici ȘI în serviciu; jurnalul primește doar
 * identificatori, stări și numere. Nimic din conținutul mesajului nu trece prin aceste acțiuni.
 */
const id = z.string().min(1).max(40);
const MESSAGE = { entity: "contact_message" } as const;

async function outcome<T extends object>(
  run: () => Promise<T>,
): Promise<(T & { ok: true }) | ReturnType<typeof productFailure>> {
  try {
    return { ...(await run()), ok: true as const };
  } catch (error) {
    return productFailure(error);
  }
}

export const setContactStatus = withPermission(
  "contact.write",
  async (input: unknown, subject) =>
    outcome(async () => {
      const data = z.object({ id, status: z.enum(["read", "resolved", "spam"]) }).parse(input);
      await getContactService().setStatus(subject, data.id, data.status);
      return {};
    }),
  { action: "contact.status", ...MESSAGE },
);

export const deleteContactMessage = withPermission(
  "contact.write",
  async (input: unknown, subject) =>
    outcome(async () => {
      await getContactService().delete(subject, z.object({ id }).parse(input).id);
      return {};
    }),
  { action: "contact.delete", ...MESSAGE },
);

export const deleteContactMessagesFromEmail = withPermission(
  "contact.write",
  async (input: unknown, subject) =>
    outcome(async () => ({
      count: await getContactService().deleteAllFromEmail(
        subject,
        z.object({ id }).parse(input).id,
      ),
    })),
  { action: "contact.delete_by_email", ...MESSAGE },
);
