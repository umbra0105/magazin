import { loadEnv } from "@ecom/config";
import {
  AuditService,
  ContactService,
  MemoryCounterStore,
  SettingsService,
  createPrismaAuditStore,
  createPrismaSettingsStore,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { Redis } from "ioredis";
import { startPeriodicJob, type PeriodicJobHandle } from "./periodic-job";

/**
 * Păstrarea mesajelor de contact (Faza 16c): șterge definitiv mesajele mai vechi decât `contact.retentionDays` și scrie în
 * jurnal doar numărul lor. Idempotent și sigur la mai multe instanțe.
 */
export const CONTACT_RETENTION_SCHEDULE = { everyMs: 6 * 3_600_000 } as const;

export interface ContactJobsHandle {
  jobs: PeriodicJobHandle[];
  close(): void;
}

export function startContactJobsFromEnv(): ContactJobsHandle {
  const env = loadEnv();
  const db = getDb();
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  redis.on("error", () => undefined); // setările cad pe DB
  const settings = new SettingsService(createPrismaSettingsStore(db), redis);
  const logger = getLogger();
  const service = new ContactService({
    db,
    audit: new AuditService(createPrismaAuditStore(db)),
    // jobul nu primește trimiteri: contorul și versiunea textului nu se folosesc
    counter: new MemoryCounterStore(),
    appKey: env.APP_KEY,
    now: () => new Date(),
    readLimits: () => settings.getGroup("contact"),
    consentVersion: "",
  });
  const job = startPeriodicJob({
    name: "contact-retention",
    schedule: CONTACT_RETENTION_SCHEDULE,
    run: async () => ({ deleted: await service.purgeExpired() }),
    summarize: (result) => (result.deleted > 0 ? result : null),
    logger,
    initialDelayMs: 60_000,
  });
  logger.info({ job: "contact-retention" }, "păstrarea mesajelor de contact programată");
  return {
    jobs: [job],
    close() {
      job.close();
      redis.disconnect();
    },
  };
}
