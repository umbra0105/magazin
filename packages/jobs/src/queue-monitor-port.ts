import { Queue } from "bullmq";
import type { QueueKey, QueuePort } from "@ecom/core";
import { redisConnectionFromUrl } from "./connection";
import { IMAGE_IMPORT_QUEUE_NAME } from "./image-import-queue";
import { IMPORT_QUEUE_NAME } from "./import-queue";
import { INVOICE_QUEUE_NAME } from "./invoice-queue";
import { MEDIA_QUEUE_NAME } from "./media-queue";
import { NIR_IMPORT_QUEUE_NAME } from "./nir-queue";
import { PAYMENT_QUEUE_NAME } from "./payment-queue";
import { EMAIL_QUEUE_NAME } from "./queues";

const QUEUE_NAMES: Record<QueueKey, string> = {
  emails: EMAIL_QUEUE_NAME,
  media: MEDIA_QUEUE_NAME,
  "product-import": IMPORT_QUEUE_NAME,
  "nir-import": NIR_IMPORT_QUEUE_NAME,
  "product-import-images": IMAGE_IMPORT_QUEUE_NAME,
  "payment-events": PAYMENT_QUEUE_NAME,
  invoices: INVOICE_QUEUE_NAME,
};

/**
 * Portul panoului de cozi peste BullMQ. Citește numerele și jobul eșuat FĂRĂ `data`; singura scriere este mutarea unui
 * job eșuat înapoi în așteptare (`job.retry`, atomică în Redis).
 */
export function createQueueMonitorPort(
  redisUrl: string,
  /** Alte nume de cozi, doar în teste. */
  names: Partial<Record<QueueKey, string>> = {},
): QueuePort & { close(): Promise<void> } {
  const queues = new Map<QueueKey, Queue>();
  const queueOf = (key: QueueKey): Queue => {
    let queue = queues.get(key);
    if (!queue) {
      queue = new Queue(names[key] ?? QUEUE_NAMES[key], {
        connection: redisConnectionFromUrl(redisUrl),
      });
      // erorile de conexiune ajung la apelant prin comenzile care eșuează sau expiră
      queue.on("error", () => undefined);
      queues.set(key, queue);
    }
    return queue;
  };

  return {
    async snapshot(key, limit) {
      const queue = queueOf(key);
      const [counts, jobs, workers] = await Promise.all([
        queue.getJobCounts("waiting", "prioritized", "active", "delayed", "failed"),
        queue.getFailed(0, limit - 1),
        queue.getWorkers().then(
          (list) => list.length,
          () => null,
        ),
      ]);
      return {
        counts: {
          waiting: (counts["waiting"] ?? 0) + (counts["prioritized"] ?? 0),
          active: counts["active"] ?? 0,
          delayed: counts["delayed"] ?? 0,
          failed: counts["failed"] ?? 0,
        },
        workers,
        failed: jobs
          .filter((job) => job !== undefined)
          .map((job) => ({
            id: String(job.id),
            name: job.name,
            finishedOn: job.finishedOn ?? null,
            attemptsMade: job.attemptsMade,
            failedReason: job.failedReason ?? "",
          })),
      };
    },
    async retry(key, jobId) {
      const job = await queueOf(key).getJob(jobId);
      if (!job) return "missing";
      try {
        await job.retry("failed");
        return "retried";
      } catch (error) {
        // altcineva l-a reluat între timp (nu mai e «failed»); orice altă eroare merge la apelant
        if ((await job.getState()) === "failed") throw error;
        return "not_failed";
      }
    },
    async close() {
      await Promise.all([...queues.values()].map((queue) => queue.close()));
      queues.clear();
    },
  };
}
