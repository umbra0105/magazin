/**
 * DOAR pentru teste E2E și pentru proba din dezvoltare (`dev:queue-fail`): pune în coada de imagini o lucrare pe care lucrătorul real nu o poate face (identificator de
 * fișier cu formă greșită), deci ajunge în «eșuate» fără să atingă nimic. Importă numai BullMQ, ca Playwright să-l poată
 * încărca (lucrătorii trag clientul de bază de date). Nu e exportat din pachet.
 */
import { Queue } from "bullmq";
import { redisConnectionFromUrl } from "../connection";

export interface FailedJobProbe {
  state(): Promise<{ state: string; attempts: number } | null>;
  /** Închide conexiunea, lucrarea rămâne. */
  close(): Promise<void>;
  /** Scoate lucrarea de probă și închide conexiunea. */
  dispose(): Promise<void>;
}

export async function addUnprocessableMediaJob(options: {
  redisUrl: string;
  jobId: string;
  /** Text care nu are voie să apară în ecran. */
  marker: string;
}): Promise<FailedJobProbe> {
  const queue = new Queue("media", { connection: redisConnectionFromUrl(options.redisUrl) });
  await queue.add(
    "process",
    { mediaId: { marker: options.marker } },
    { jobId: options.jobId, attempts: 1, removeOnFail: { age: 24 * 60 * 60 } },
  );
  return {
    async state() {
      const job = await queue.getJob(options.jobId);
      return job ? { state: await job.getState(), attempts: job.attemptsMade } : null;
    },
    close: () => queue.close(),
    async dispose() {
      await queue.remove(options.jobId);
      await queue.close();
    },
  };
}
