"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getQueueMonitor } from "@/lib/queues";
import { withPermission } from "@/lib/session";
import { staffFailure } from "@/lib/staff-action";

/**
 * Reîncercarea UNUI job eșuat. `withPermission` cere `system.update` și înregistrează refuzul; serviciul din
 * `@ecom/core` verifică din nou permisiunea, refuză cozile fără reîncercare și scrie în audit.
 */
export const retryQueueJob = withPermission(
  "system.update",
  async (input: unknown, subject) => {
    try {
      const parsed = z
        .object({ queue: z.string().max(64), jobId: z.string().max(200) })
        .parse(input);
      await getQueueMonitor().retry(subject, parsed);
      revalidatePath("/admin/sistem/cozi");
      return { ok: true as const };
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "queue.job.retry", entity: "queue" },
);
