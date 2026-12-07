"use server";

import { z } from "zod";
import { isDomainError } from "@/lib/domain-error";
import { getInvitationService, requestIp } from "@/lib/staff-admin";
import { getMessages } from "@/messages";

/**
 * Acceptarea invitației. Acțiune PUBLICĂ: autorizarea e jetonul din link, verificat în serviciu, cu limită de încercări pe
 * adresă IP. Răspunsul nu spune de ce un link nu mai e bun și nu repetă nimic din ce s-a trimis.
 */
const schema = z.object({
  token: z.string().max(200),
  name: z.string().max(200),
  password: z.string().max(200),
});

export type AcceptInvitationResult = { ok: true } | { ok: false; message: string };

export async function acceptInvitationAction(input: unknown): Promise<AcceptInvitationResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: getMessages().admin.invite.generic };
  const { token, name, password } = parsed.data;
  try {
    await getInvitationService().accept(token, { name, password }, { ip: await requestIp() });
    return { ok: true };
  } catch (error) {
    // mesajele erorilor de domeniu sunt scrise pentru oameni și nu conțin valorile trimise
    if (isDomainError(error)) return { ok: false, message: error.message };
    throw error;
  }
}
