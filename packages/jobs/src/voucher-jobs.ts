import { loadEnv } from "@ecom/config";
import {
  SettingsService,
  createDueVouchers,
  createPrismaSettingsStore,
  expireDueVouchers,
  warnExpiringVouchers,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { Redis } from "ioredis";
import { startPeriodicJob, type PeriodicJobHandle, type PeriodicJobLogger } from "./periodic-job";

/**
 * Joburile voucherelor cadou (Faza 15c). Toate sunt idempotente, sigure la mai multe instanțe și rulează și cu voucherele
 * oprite: ce s-a vândut deja trebuie creat, expirat și anunțat.
 *  - `voucher-issue`, la 30 de secunde: creează voucherele comenzilor cu plata confirmată și pune emailurile în coadă;
 *  - `voucher-expire`, din oră în oră: scoate soldul voucherelor ajunse la termen;
 *  - `voucher-expiry-warning`, zilnic la 09:00 (ora magazinului): pune în coadă avertizarea, o dată pe voucher.
 * În jurnale intră doar numere, niciodată coduri sau adrese. Rezervările de pe comenzile cu cardul: `voucher-card-holds`
 * (joburile plăților).
 */
export const VOUCHER_JOB_SCHEDULE = {
  issueEveryMs: 30_000,
  expireEveryMs: 3_600_000,
  warningDailyAt: "09:00",
} as const;

export interface VoucherJobsHandle {
  jobs: PeriodicJobHandle[];
  close(): void;
}

export function startVoucherJobsFromEnv(): VoucherJobsHandle {
  const env = loadEnv();
  const db = getDb();
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  redis.on("error", () => undefined); // setările cad pe baza de date
  const settings = new SettingsService(createPrismaSettingsStore(db), redis);
  const logger: PeriodicJobLogger = getLogger();
  const quiet = <T extends object>(result: T, count: number): T | null =>
    count === 0 ? null : result;
  const jobs = [
    startPeriodicJob({
      name: "voucher-issue",
      schedule: { everyMs: VOUCHER_JOB_SCHEDULE.issueEveryMs },
      run: () => createDueVouchers(db, { now: new Date() }),
      summarize: (result) => quiet(result, result.created + result.failed),
      logger,
      initialDelayMs: 20_000,
    }),
    startPeriodicJob({
      name: "voucher-expire",
      schedule: { everyMs: VOUCHER_JOB_SCHEDULE.expireEveryMs },
      run: () => expireDueVouchers(db, { now: new Date() }),
      summarize: (result) => quiet(result, result.vouchers),
      logger,
      initialDelayMs: 120_000,
    }),
    startPeriodicJob({
      name: "voucher-expiry-warning",
      schedule: async () => ({
        dailyAt: VOUCHER_JOB_SCHEDULE.warningDailyAt,
        timeZone: (await settings.getGroup("regional")).timezone,
      }),
      run: () => warnExpiringVouchers(db, { now: new Date() }),
      summarize: (result) => quiet(result, result.warned),
      logger,
    }),
  ];
  logger.info({ jobs: jobs.map((job) => job.name) }, "joburile voucherelor cadou programate");
  return {
    jobs,
    close() {
      for (const job of jobs) job.close();
      redis.disconnect();
    },
  };
}
