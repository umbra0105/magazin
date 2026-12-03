import { AuditService, CMS_TAG, createPrismaAuditStore, promoteDueBlogPosts } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { startPeriodicJob, type PeriodicJobHandle } from "./periodic-job";
import { createWorkerRevalidator } from "./revalidate";

/**
 * Jobul articolelor programate (Faza 16c): la fiecare minut trece la «publicat» articolele ajunse la termen și invalidează
 * cache-ul conținutului. Vitrina le arată oricum după ceas (în cel mult 60 de secunde), deci un worker oprit nu întârzie
 * publicarea; jobul ține starea din admin la zi. Idempotent și sigur la mai multe instanțe.
 */
export const BLOG_JOB_SCHEDULE = { everyMs: 60_000 } as const;

export function createBlogPublishRun(
  promote: () => Promise<number>,
  invalidate: (tags: readonly string[]) => Promise<void> | void,
): () => Promise<{ published: number }> {
  return async () => {
    const published = await promote();
    if (published > 0) await invalidate([CMS_TAG]);
    return { published };
  };
}

export interface BlogJobsHandle {
  jobs: PeriodicJobHandle[];
  close(): void;
}

export function startBlogJobsFromEnv(): BlogJobsHandle {
  const db = getDb();
  const audit = new AuditService(createPrismaAuditStore(db));
  const logger = getLogger();
  const job = startPeriodicJob({
    name: "blog-publish-scheduled",
    schedule: BLOG_JOB_SCHEDULE,
    run: createBlogPublishRun(
      () => promoteDueBlogPosts(db, audit, new Date()),
      createWorkerRevalidator(),
    ),
    summarize: (result) => (result.published > 0 ? result : null),
    logger,
    initialDelayMs: 30_000,
  });
  logger.info({ job: "blog-publish-scheduled" }, "jobul articolelor programate pornit");
  return { jobs: [job], close: () => job.close() };
}
