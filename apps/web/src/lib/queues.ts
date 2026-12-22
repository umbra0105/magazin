import "server-only";
import { loadEnv } from "@ecom/config";
import { QueueMonitorService, type QueuePort } from "@ecom/core";
import { createQueueMonitorPort } from "@ecom/jobs";
import { getAudit } from "./admin-writes";

const globalForQueues = globalThis as unknown as { __ecomQueuePort?: QueuePort };

/** O singură conexiune de citire a cozilor per proces; serviciul (permisiuni, audit) se creează la fiecare cerere. */
export function getQueueMonitor(): QueueMonitorService {
  globalForQueues.__ecomQueuePort ??= createQueueMonitorPort(loadEnv().REDIS_URL);
  return new QueueMonitorService({ port: globalForQueues.__ecomQueuePort, audit: getAudit() });
}
