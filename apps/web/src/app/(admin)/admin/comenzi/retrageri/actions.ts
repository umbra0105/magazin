"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { WithdrawalError } from "@ecom/core";
import { withPermission } from "@/lib/session";
import { getWithdrawalService } from "@/lib/withdrawal";

const input = z.object({ id: z.string().min(1).max(64), note: z.string().max(1000) });

/** Marchează declarația ca prelucrată (`returns.manage`, verificată și în serviciu; auditul îl scrie serviciul). */
export const markWithdrawalHandledAction = withPermission(
  "returns.manage",
  async (form: FormData, subject): Promise<void> => {
    const parsed = input.safeParse(Object.fromEntries(form));
    if (!parsed.success) return;
    try {
      await getWithdrawalService().markHandled(subject, parsed.data.id, parsed.data.note);
    } catch (error) {
      // prelucrată între timp de altcineva: pagina se reîncarcă și arată cine
      if (!(error instanceof WithdrawalError)) throw error;
    }
    revalidatePath("/admin/comenzi/retrageri");
    revalidatePath(`/admin/comenzi/retrageri/${parsed.data.id}`);
  },
  { action: "withdrawal.handled", entity: "withdrawal_statement" },
);
