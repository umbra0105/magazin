import { DomainError, getLogger } from "@ecom/shared";
import type { AuditService } from "../audit/audit-service";
import { assertCan, type PermissionSubject } from "../rbac/can";

/**
 * Panoul de cozi (Faza 20c): câte joburi așteaptă, rulează sau au eșuat și reîncercarea manuală a unuia. Cere
 * `system.update`, verificat aici. Din joburi ies DOAR identificatorul, tipul, momentul, numărul de încercări și un cod
 * de motiv: conținutul jobului și textul erorii nu ies niciodată. Portul către BullMQ e în `@ecom/jobs`.
 */
export const QUEUE_KEYS = [
  "emails",
  "media",
  "product-import",
  "nir-import",
  "product-import-images",
  "payment-events",
  "invoices",
] as const;
export type QueueKey = (typeof QUEUE_KEYS)[number];

/**
 * Doar cozile la care o a doua rulare e dovedit inofensivă (docs/COZI.md): variantele de imagine se regenerează identic,
 * iar imaginile unui import aduc doar ce lipsește. Emailurile, facturile, plățile și importurile de date NU: acolo o
 * rulare în plus poate trimite, emite sau aplica a doua oară.
 */
export const RETRYABLE_QUEUES: ReadonlySet<QueueKey> = new Set<QueueKey>([
  "media",
  "product-import-images",
]);

export const QUEUE_FAILED_LIMIT = 20;
const DEFAULT_TIMEOUT_MS = 3_000;
const JOB_ID = /^[\w.:-]{1,200}$/;

export interface QueueCounts {
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
}

export interface RawFailedJob {
  id: string;
  name: string;
  finishedOn: number | null;
  attemptsMade: number;
  failedReason: string;
}

export interface QueuePortSnapshot {
  counts: QueueCounts;
  /** Lucrătorii conectați la coadă; `null` dacă Redis nu spune. */
  workers: number | null;
  failed: RawFailedJob[];
}

export type RetryOutcome = "retried" | "missing" | "not_failed";

export interface QueuePort {
  snapshot(queue: QueueKey, limit: number): Promise<QueuePortSnapshot>;
  /** Mută UN job eșuat înapoi în așteptare, atomic: a doua cerere pentru același job întoarce `not_failed`. */
  retry(queue: QueueKey, jobId: string): Promise<RetryOutcome>;
}

export interface FailedJob {
  id: string;
  name: string;
  failedAt: Date | null;
  attempts: number;
  reasonCode: string | null;
}

export interface QueueOverview {
  key: QueueKey;
  retryable: boolean;
  /** `false` = Redis nu a răspuns la timp. */
  available: boolean;
  counts: QueueCounts | null;
  workers: number | null;
  failed: FailedJob[];
}

/** Codul de la începutul motivului (`COD` sau `COD: ...`); orice alt text nu se arată. */
export function queueFailureCode(reason: string): string | null {
  return /^([A-Z][A-Z0-9_]{2,59})(?=$|:)/.exec(reason)?.[1] ?? null;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("QUEUE_TIMEOUT")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

const gone = () =>
  new DomainError(
    "QUEUE_JOB_GONE",
    "Jobul nu mai e în lista celor eșuate (a fost deja reluat sau a expirat). Reîncarcă pagina.",
  );

export class QueueMonitorService {
  constructor(
    private readonly deps: { port: QueuePort; audit: AuditService; timeoutMs?: number },
  ) {}

  async overview(subject: PermissionSubject | null): Promise<QueueOverview[]> {
    assertCan(subject, "system.update");
    const timeout = this.deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    return Promise.all(
      QUEUE_KEYS.map(async (key): Promise<QueueOverview> => {
        const retryable = RETRYABLE_QUEUES.has(key);
        try {
          const snapshot = await withTimeout(
            this.deps.port.snapshot(key, QUEUE_FAILED_LIMIT),
            timeout,
          );
          return {
            key,
            retryable,
            available: true,
            counts: snapshot.counts,
            workers: snapshot.workers,
            failed: snapshot.failed.map((job) => ({
              id: job.id,
              name: job.name,
              failedAt: job.finishedOn === null ? null : new Date(job.finishedOn),
              attempts: job.attemptsMade,
              reasonCode: queueFailureCode(job.failedReason),
            })),
          };
        } catch (error) {
          // doar numele erorii: mesajul poate conține adresa și parola Redis
          getLogger().warn(
            { queue: key, kind: error instanceof Error ? error.name : "necunoscut" },
            "panoul de cozi: coada nu răspunde",
          );
          return { key, retryable, available: false, counts: null, workers: null, failed: [] };
        }
      }),
    );
  }

  async retry(
    subject: PermissionSubject | null,
    input: { queue: string; jobId: string },
  ): Promise<void> {
    assertCan(subject, "system.update");
    const queue = [...RETRYABLE_QUEUES].find((key) => key === input.queue);
    if (!queue) {
      throw new DomainError(
        "QUEUE_NOT_RETRYABLE",
        "La această coadă reîncercarea manuală nu e permisă: o a doua rulare ar putea dubla o acțiune.",
      );
    }
    if (!JOB_ID.test(input.jobId)) throw gone();
    const outcome = await withTimeout(
      this.deps.port.retry(queue, input.jobId),
      this.deps.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    ).catch(() => {
      throw new DomainError(
        "QUEUE_UNAVAILABLE",
        "Coada nu răspunde. Verifică serviciul Redis și lucrătorul, apoi reîncearcă.",
      );
    });
    if (outcome !== "retried") throw gone();
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action: "queue.job.retry",
      entity: "queue",
      entityId: `${queue}:${input.jobId}`,
      after: { queue, jobId: input.jobId },
    });
  }
}
