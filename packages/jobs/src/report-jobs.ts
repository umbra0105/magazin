import { loadEnv } from "@ecom/config";
import {
  SettingsService,
  createPrismaSettingsStore,
  enqueueScheduledReports,
  readLateSettings,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { Redis } from "ioredis";
import { startPeriodicJob, type PeriodicJobHandle, type PeriodicJobLogger } from "./periodic-job";

/**
 * Rapoartele programate pe email (Faza 20a): `scheduled-reports`, zilnic la o oră fixă din fusul magazinului. Pune în coadă (outbox) ce e
 * datorat acum: «Vânzări» pentru ultima săptămână sau lună ÎNCHEIATĂ și «Colete întârziate» pentru ziua de azi, doar dacă există. Fiecare
 * rulare calculează aceeași «ultimă perioadă încheiată», iar cheia de deduplicare (raport, destinatar, perioadă) face ca un email
 * plecat să nu se repete și unul rămas pe drum (worker oprit la ora fixă) să plece la rularea următoare. Destinatarii sunt doar conturi
 * de personal eligibile, reverificate la trimitere. Sigur la mai multe instanțe. Nu schimbă nimic în comenzi, plăți, stoc sau facturi.
 */
export const REPORT_JOB_SCHEDULE = { dailyAt: "08:00" } as const;

export interface ReportJobsHandle {
  jobs: PeriodicJobHandle[];
  close(): void;
}

export function startReportJobsFromEnv(): ReportJobsHandle {
  const env = loadEnv();
  const db = getDb();
  const logger: PeriodicJobLogger = getLogger();
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  redis.on("error", () => undefined);
  const settings = new SettingsService(createPrismaSettingsStore(db), redis);
  const job = startPeriodicJob({
    name: "scheduled-reports",
    schedule: async () => ({
      dailyAt: REPORT_JOB_SCHEDULE.dailyAt,
      timeZone: (await settings.getGroup("regional")).timezone,
    }),
    run: async () => {
      const [regional, reports, late] = await Promise.all([
        settings.getGroup("regional"),
        settings.getGroup("reports"),
        readLateSettings(db),
      ]);
      return enqueueScheduledReports(db, reports, {
        now: new Date(),
        timeZone: regional.timezone,
        late,
      });
    },
    summarize: (r) => (r.sales === 0 && r.late === 0 ? null : r),
    logger,
    initialDelayMs: 150_000,
  });
  logger.info(
    { job: "scheduled-reports", dailyAt: REPORT_JOB_SCHEDULE.dailyAt },
    "jobul rapoartelor programate programat",
  );
  return {
    jobs: [job],
    close() {
      job.close();
      redis.disconnect();
    },
  };
}
