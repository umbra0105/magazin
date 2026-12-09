import { runAbandonedCartCycle } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { startPeriodicJob, type PeriodicJobHandle, type PeriodicJobLogger } from "./periodic-job";

/**
 * Jobul coșului abandonat (Faza 17c). Rulează la pornirea lucrătorului (după o scurtă pauză) și apoi la un interval fix; ceasul e
 * injectat în logică (`now`). Funcția (flag-ul `abandonedCart`) și setările se citesc din baza de date la fiecare rulare, deci
 * oprirea lor se aplică imediat; cu funcția oprită nu pune nimic în coadă. Idempotent și sigur la mai multe instanțe: unicitatea
 * `AbandonedCartReminder` pe (coș, pas, episod) și cea a outbox-ului `(eventKey, template, recipient)` garantează un singur email
 * pe pas. Emailul nu se trimite aici: se pune în outbox, iar trimiterea o face coada de emailuri (cu reverificare).
 *
 * Intervalul e scurt (un minut) ca pașii setați în minute să se poată verifica repede; o rulare fără nimic de făcut e o singură
 * citire a flag-ului când funcția e oprită.
 */
export const ABANDONED_CART_JOB_SCHEDULE = { everyMs: 60_000, initialDelayMs: 20_000 } as const;

export interface AbandonedCartJobsHandle {
  jobs: PeriodicJobHandle[];
  close(): void;
}

export function startAbandonedCartJobsFromEnv(): AbandonedCartJobsHandle {
  const db = getDb();
  const logger: PeriodicJobLogger = getLogger();
  const jobs = [
    startPeriodicJob({
      name: "abandoned-cart",
      schedule: { everyMs: ABANDONED_CART_JOB_SCHEDULE.everyMs },
      run: () => runAbandonedCartCycle(db, new Date()),
      summarize: (result) =>
        result.queued + result.skipped + result.failed + result.sent + result.reconciledSkipped ===
        0
          ? null
          : result,
      logger,
      initialDelayMs: ABANDONED_CART_JOB_SCHEDULE.initialDelayMs,
    }),
  ];
  logger.info({ jobs: jobs.map((job) => job.name) }, "jobul coșului abandonat programat");
  return {
    jobs,
    close() {
      for (const job of jobs) job.close();
    },
  };
}
