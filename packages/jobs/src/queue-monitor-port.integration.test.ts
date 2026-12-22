import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { createMediaQueue } from "./media-queue";
import { startMediaWorker } from "./media-worker";
import { createQueueMonitorPort } from "./queue-monitor-port";

/**
 * Panoul de cozi (Faza 20c) pe Redis REAL: numerele, jobul eșuat fără conținut, reîncercarea (și concurentă: dublu clic
 * sau două instanțe ale aplicației) și lucrătorii conectați.
 */
const REDIS_URL = process.env["REDIS_URL"] ?? "redis://localhost:6379/1";
const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: 1 });
const closers: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  while (closers.length) await closers.pop()?.();
});
afterAll(() => redis.disconnect());

async function until(condition: () => Promise<boolean> | boolean): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error("condiția nu s-a îndeplinit în timp util");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function setup() {
  const queueName = `test-panou-${randomUUID().slice(0, 8)}`;
  const queue = createMediaQueue(REDIS_URL, { queueName, attempts: 1 });
  closers.push(async () => {
    await queue.obliterate({ force: true });
    await queue.close();
  });
  const port = createQueueMonitorPort(REDIS_URL, { media: queueName });
  closers.push(() => port.close());
  return { queueName, queue, port };
}

function worker(queueName: string, process: (mediaId: string) => void) {
  const instance = startMediaWorker({
    redisUrl: REDIS_URL,
    queueName,
    processor: {
      process: async (mediaId) => {
        process(mediaId);
        return { status: "ready" };
      },
    },
    logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
  });
  closers.push(() => instance.close());
  return instance;
}

describe("portul panoului de cozi", () => {
  it("numără, arată jobul eșuat fără conținut și îl reia o singură dată", async () => {
    const { queueName, queue, port } = setup();
    await queue.add("process", { mediaId: "med-SECRET-1" }, { jobId: "media-unu" });
    expect((await port.snapshot("media", 10)).counts).toEqual({
      waiting: 1,
      active: 0,
      delayed: 0,
      failed: 0,
    });

    let calls = 0;
    const first = worker(queueName, () => {
      calls += 1;
      if (calls === 1) throw new Error("eșec cu date: ana@exemplu.ro");
    });
    await until(async () => (await port.snapshot("media", 10)).counts.failed === 1);

    const snapshot = await port.snapshot("media", 10);
    expect(snapshot.failed).toEqual([
      {
        id: "media-unu",
        name: "process",
        finishedOn: expect.any(Number) as number,
        attemptsMade: 1,
        failedReason: "UNEXPECTED",
      },
    ]);
    // nici conținutul jobului, nici textul erorii
    expect(JSON.stringify(snapshot)).not.toMatch(/SECRET|exemplu\.ro/);
    expect(snapshot.workers).toBeGreaterThanOrEqual(1);

    // dublu clic / două instanțe: exact o reluare (fără lucrător, ca jobul să nu fie consumat între cele două cereri)
    await first.close();
    const second = createQueueMonitorPort(REDIS_URL, { media: queueName });
    closers.push(() => second.close());
    const outcomes = await Promise.all([
      port.retry("media", "media-unu"),
      second.retry("media", "media-unu"),
    ]);
    expect(outcomes.sort()).toEqual(["not_failed", "retried"]);

    worker(queueName, () => {
      calls += 1;
    });
    await until(async () => (await queue.getJob("media-unu")) === undefined);
    expect(calls).toBe(2);
    expect((await port.snapshot("media", 10)).counts.failed).toBe(0);
  });

  it("un job care nu există: `missing`; unul în așteptare nu se atinge: `not_failed`", async () => {
    const { queue, port } = setup();
    expect(await port.retry("media", "media-nu-exista")).toBe("missing");
    await queue.add("process", { mediaId: "m" }, { jobId: "media-asteapta" });
    expect(await port.retry("media", "media-asteapta")).toBe("not_failed");
    expect(await (await queue.getJob("media-asteapta"))?.getState()).toBe("waiting");
  });
});
