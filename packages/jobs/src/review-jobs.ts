import { readReviewSettings, reconcileReviewRequests, sendReviewRequests } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { startPeriodicJob, type PeriodicJobHandle, type PeriodicJobLogger } from "./periodic-job";

/**
 * Jobul cererilor de recenzie (Faza 17b). Rulează la pornirea lucrătorului (după o scurtă pauză) și apoi din oră în oră; ceasul e
 * injectat în logică (`now`). Idempotent și sigur la mai multe instanțe: unicitatea `ReviewRequest` pe comandă și cea a outbox-ului
 * `(eventKey, template, recipient)` garantează o singură cerere pe comandă. Funcția (flag-ul `reviews`) și setările se citesc din
 * baza de date la fiecare rulare, deci oprirea lor se aplică imediat. Emailul nu se trimite aici: se pune în outbox, iar
 * trimiterea o face coada de emailuri.
 */
export const REVIEW_JOB_SCHEDULE = { everyMs: 3_600_000, initialDelayMs: 30_000 } as const;

export interface ReviewJobsHandle {
  jobs: PeriodicJobHandle[];
  close(): void;
}

export function startReviewJobsFromEnv(): ReviewJobsHandle {
  const db = getDb();
  const logger: PeriodicJobLogger = getLogger();
  const jobs = [
    startPeriodicJob({
      name: "review-requests",
      schedule: { everyMs: REVIEW_JOB_SCHEDULE.everyMs },
      run: async () => {
        const now = new Date();
        const settings = await readReviewSettings(db);
        const requests = await sendReviewRequests(db, {
          now,
          settings,
          flagEnabled: settings.featureOn,
        });
        const reconciled = await reconcileReviewRequests(db, now);
        return { ...requests, ...reconciled };
      },
      summarize: (result) =>
        result.queued + result.skipped + result.failed + result.sent === 0 ? null : result,
      logger,
      initialDelayMs: REVIEW_JOB_SCHEDULE.initialDelayMs,
    }),
  ];
  logger.info({ jobs: jobs.map((job) => job.name) }, "jobul cererilor de recenzie programat");
  return {
    jobs,
    close() {
      for (const job of jobs) job.close();
    },
  };
}
