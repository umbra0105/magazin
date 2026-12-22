"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Badge, Button, Dialog, TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { retryQueueJob } from "@/app/(admin)/admin/sistem/cozi/actions";
import { getMessages } from "@/messages";

const m = getMessages().admin.queues;

export interface QueueView {
  key: keyof typeof m.queues;
  retryable: boolean;
  available: boolean;
  counts: { waiting: number; active: number; delayed: number; failed: number } | null;
  workers: number | null;
  failed: {
    id: string;
    name: string;
    /** Deja formatat în fusul magazinului. */
    failedAt: string | null;
    attempts: number;
    reasonCode: string | null;
  }[];
}

/** Cozile, fiecare cu numerele ei; butonul de reîncercare există doar unde o a doua rulare e inofensivă. */
export function QueuePanel({ queues }: { queues: QueueView[] }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<{ queue: QueueView; jobId: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  async function confirm() {
    if (!chosen || pending) return;
    setPending(true);
    setProblem(null);
    try {
      const result = await retryQueueJob({ queue: chosen.queue.key, jobId: chosen.jobId });
      if (result.ok) {
        setChosen(null);
        setStatus(m.done);
      } else {
        setProblem(result.message ?? m.failed);
      }
    } catch {
      setProblem(m.failed);
    }
    setPending(false);
    startRefresh(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="text-body empty:hidden">
          {status}
        </p>
        <Button
          variant="outline"
          className="ml-auto"
          disabled={refreshing}
          onClick={() => {
            setStatus("");
            startRefresh(() => router.refresh());
          }}
        >
          {m.refresh}
        </Button>
      </div>
      {queues.map((queue) => (
        <section
          key={queue.key}
          aria-labelledby={`queue-${queue.key}`}
          data-queue={queue.key}
          className="flex flex-col gap-3 border-b border-line pb-6 last:border-b-0"
        >
          <h2 id={`queue-${queue.key}`} className="text-section">
            {m.queues[queue.key]}
          </h2>
          {!queue.available || !queue.counts ? (
            <p role="alert" className="rounded-lg bg-tone-problem-bg p-3 text-tone-problem-fg">
              {m.unavailable}
            </p>
          ) : (
            <>
              <dl className="flex flex-wrap gap-2">
                {(["waiting", "active", "delayed", "failed"] as const).map((key) => (
                  <div key={key} data-count={key}>
                    <Badge variant={key === "failed" && queue.counts![key] ? "danger" : "neutral"}>
                      <dt>{m.counts[key]}:</dt>
                      <dd className="ml-1 tabular-nums">{queue.counts![key]}</dd>
                    </Badge>
                  </div>
                ))}
              </dl>
              {queue.workers === 0 && (
                <p className="rounded-lg bg-tone-warning-bg p-3 text-tone-warning-fg">
                  {m.noWorker}
                </p>
              )}
            </>
          )}
          {!queue.retryable && (
            <p className="text-label text-ink-secondary">
              {m.noRetry[queue.key as keyof typeof m.noRetry]}
            </p>
          )}
          {queue.available && queue.failed.length === 0 && (
            <p className="text-label text-ink-secondary">{m.noFailed}</p>
          )}
          {queue.failed.length > 0 && queue.counts && queue.counts.failed > queue.failed.length && (
            <p className="text-label text-ink-secondary">
              {m.truncated(queue.failed.length, queue.counts.failed)}
            </p>
          )}
          {queue.failed.length > 0 && (
            <Table aria-label={m.failedTitle(m.queues[queue.key])} compact stacked>
              <THead>
                <Tr>
                  <Th>{m.columns.job}</Th>
                  <Th>{m.columns.when}</Th>
                  <Th>{m.columns.attempts}</Th>
                  <Th>{m.columns.reason}</Th>
                  <Th>
                    <span className="sr-only">{m.retry}</span>
                  </Th>
                </Tr>
              </THead>
              <TBody>
                {queue.failed.map((job) => (
                  <Tr key={job.id} data-failed-job={job.id}>
                    <Td stack="title" className="font-mono break-all">
                      {job.id}
                    </Td>
                    <Td className="whitespace-nowrap">{job.failedAt ?? "—"}</Td>
                    <Td>
                      <span className="hidden group-data-[stacked]/table:@max-2xl/table:inline">
                        {m.columns.attempts}:{" "}
                      </span>
                      {job.attempts}
                    </Td>
                    <Td className="break-all">{job.reasonCode ?? m.unknownReason}</Td>
                    <Td stack="end">
                      {queue.retryable ? (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={m.retryOf(job.id)}
                          onClick={() => {
                            setProblem(null);
                            setStatus("");
                            setChosen({ queue, jobId: job.id });
                          }}
                        >
                          {m.retry}
                        </Button>
                      ) : null}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </section>
      ))}
      {chosen ? (
        <Dialog
          open
          onClose={() => setChosen(null)}
          title={m.confirmTitle}
          closeLabel={m.close}
          className="max-w-lg"
        >
          <div className="flex flex-col gap-4">
            <p className="text-body break-words">
              {m.confirmBody(m.queues[chosen.queue.key], chosen.jobId)}
            </p>
            {problem && (
              <p role="alert" className="rounded-lg bg-tone-problem-bg p-3 text-tone-problem-fg">
                {problem}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setChosen(null)}>
                {m.cancel}
              </Button>
              <Button disabled={pending} onClick={confirm} data-confirm>
                {m.confirm}
              </Button>
            </div>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
