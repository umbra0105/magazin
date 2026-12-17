/**
 * Evenimentele extensiilor (Faza 19): notificări DUPĂ commit, din jurnalul comenzilor. Nu atinge codul comenzilor: fiecare
 * intrare din `OrderEvent` e deja un rând comis, imuabil; un job periodic o citește (cu o fereastră de siguranță de 30 s, ca o
 * tranzacție lungă să nu se piardă), o pune în coada BullMQ `extension-events`, iar worker-ul o predă extensiilor. Jobul poartă
 * doar identificatorul rândului (nicio dată personală în Redis); payload-ul se construiește din bază, cu schema strictă a
 * evenimentului. Livrarea e «cel puțin o dată»: un handler primește `eventId` și poate deduplica.
 *
 * Fără nicio extensie care ascultă un eveniment, nimic nu pornește (nicio coadă, nicio citire din bază): comportament identic.
 */
import { Queue, Worker, type JobsOptions } from "bullmq";
import { APP_VERSION, loadEnv } from "@ecom/config";
import { readSystemValue, writeSystemValue } from "@ecom/core";
import { getDb, type PrismaClient } from "@ecom/db";
import {
  EVENT_NAMES,
  bootExtensions,
  dispatchEvent,
  extensionsState,
  type DispatchResult,
  type ExtensionEventName,
  type ExtensionEventPayload,
} from "@ecom/extensions";
import { getLogger } from "@ecom/shared";
import { redisConnectionFromUrl } from "./connection";
import { startPeriodicJob, type PeriodicJobHandle } from "./periodic-job";

export const EXTENSION_QUEUE_NAME = "extension-events";
/** Un rând mai tânăr de atât nu se predă încă (o tranzacție lungă ar putea să-l comită cu o oră în urmă). */
export const EXTENSION_EVENT_LAG_MS = 30_000;
export const EXTENSION_SWEEP = { everyMs: 10_000 } as const;
const BATCH = 100;

/** Tipul intrării din jurnalul comenzii → numele evenimentului din lista închisă. */
export const EXTENSION_EVENT_SOURCES: Readonly<Record<string, ExtensionEventName>> = {
  "order.placed": "order.placed",
  "payment.confirmed": "order.paid",
  "order.shipped": "order.shipped",
};

const SOURCE_BY_NAME = Object.fromEntries(
  Object.entries(EXTENSION_EVENT_SOURCES).map(([type, name]) => [name, type]),
) as Record<ExtensionEventName, string>;

export interface ExtensionJobData {
  orderEventId: string;
  name: ExtensionEventName;
}

type ReadDb = Pick<PrismaClient, "orderEvent" | "order" | "setting">;
type SweepDb = Pick<PrismaClient, "orderEvent" | "setting">;

export interface SweepInput {
  now: Date;
  lagMs: number;
  limit: number;
  /** Evenimentele pe care le ascultă cel puțin o extensie. */
  wanted: ReadonlySet<ExtensionEventName>;
  enqueue: (job: ExtensionJobData) => Promise<void>;
}

export async function sweepExtensionEvents(
  db: SweepDb,
  input: SweepInput,
): Promise<{ initialized: boolean; enqueued: number }> {
  const horizon = new Date(input.now.getTime() - input.lagMs);
  const cursor = await readSystemValue(db, "extensionsCursor");
  if (!cursor) {
    // prima rulare: de aici înainte, nu și istoricul (o extensie nouă nu primește comenzi vechi)
    await writeSystemValue(db, "extensionsCursor", { at: horizon.toISOString(), id: "" });
    return { initialized: true, enqueued: 0 };
  }
  const types = [...input.wanted].map((name) => SOURCE_BY_NAME[name]);
  const at = new Date(cursor.at);
  const rows =
    types.length === 0 || Number.isNaN(at.getTime())
      ? []
      : await db.orderEvent.findMany({
          where: {
            type: { in: types },
            createdAt: { lte: horizon },
            OR: [{ createdAt: { gt: at } }, { createdAt: at, id: { gt: cursor.id } }],
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: input.limit,
          select: { id: true, type: true, createdAt: true },
        });

  let last: { at: Date; id: string } | null = null;
  let enqueued = 0;
  try {
    for (const row of rows) {
      const name = EXTENSION_EVENT_SOURCES[row.type];
      if (name) {
        await input.enqueue({ orderEventId: row.id, name });
        enqueued += 1;
      }
      last = { at: row.createdAt, id: row.id };
    }
  } finally {
    // și la o eroare, cursorul se oprește la ultimul rând trimis: rândul care a eșuat se reia la rularea următoare
    if (last) {
      await writeSystemValue(db, "extensionsCursor", { at: last.at.toISOString(), id: last.id });
    }
  }
  if (
    rows.length < input.limit &&
    Number.isFinite(at.getTime()) &&
    horizon.getTime() > at.getTime()
  ) {
    // tot ce era de predat până la fereastră s-a predat: cursorul sare la fereastră (nu rescanăm aceleași rânduri)
    const current = last?.at ?? at;
    if (horizon.getTime() > current.getTime()) {
      await writeSystemValue(db, "extensionsCursor", { at: horizon.toISOString(), id: "" });
    }
  }
  return { initialized: false, enqueued };
}

/** Payload-ul unui eveniment, din bază, doar cu câmpurile schemei. `null` dacă rândul nu mai există sau nu se potrivește. */
export async function buildExtensionPayload(
  db: ReadDb,
  job: ExtensionJobData,
): Promise<ExtensionEventPayload<ExtensionEventName> | null> {
  const event = await db.orderEvent.findUnique({
    where: { id: job.orderEventId },
    select: { id: true, type: true, orderId: true, createdAt: true },
  });
  if (!event || EXTENSION_EVENT_SOURCES[event.type] !== job.name) return null;
  const order = await db.order.findUnique({
    where: { id: event.orderId },
    select: { id: true, number: true, email: true, currency: true, totalMinor: true },
  });
  if (!order) return null;
  const base = {
    eventId: event.id,
    orderId: order.id,
    orderNumber: order.number,
    occurredAt: event.createdAt.toISOString(),
  };
  if (job.name === "order.placed") {
    return { ...base, currency: order.currency, totalMinor: order.totalMinor, email: order.email };
  }
  return base;
}

/** Predă un eveniment extensiilor. Nu aruncă niciodată; fără extensii care îl ascultă nu citește nimic din bază. */
export async function processExtensionJob(
  db: ReadDb,
  job: ExtensionJobData,
  options: { timeoutMs?: number } = {},
): Promise<DispatchResult> {
  const none: DispatchResult = { delivered: 0, skipped: null, results: [] };
  try {
    if (!wantedEvents().has(job.name)) return none;
    const payload = await buildExtensionPayload(db, job);
    if (!payload) return none;
    return await dispatchEvent(
      job.name,
      payload as never,
      options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs },
    );
  } catch (error) {
    getLogger().error(
      { event: job.name, error: error instanceof Error ? error.name : "necunoscută" },
      "predarea unui eveniment către extensii a căzut (comanda nu e afectată)",
    );
    return none;
  }
}

/** Evenimentele ascultate de cel puțin o extensie activă. */
export function wantedEvents(): Set<ExtensionEventName> {
  const state = extensionsState();
  const wanted = new Set<ExtensionEventName>();
  for (const entry of state.events) {
    if (!state.health.get(entry.extension)?.disabledReason) wanted.add(entry.name);
  }
  return wanted;
}

export interface ExtensionJobsHandle {
  jobs: PeriodicJobHandle[];
  close(): Promise<void>;
}

const NOOP: ExtensionJobsHandle = { jobs: [], close: async () => undefined };

export const EXTENSION_JOB_OPTIONS: JobsOptions = {
  // nu se reîncearcă: handlerele sunt notificări, iar `dispatchEvent` nu aruncă; o reîncercare ar dubla efectele din afară
  attempts: 1,
  removeOnComplete: { age: 3600 },
  removeOnFail: { age: 24 * 3600 },
};

/**
 * Pornește extensiile în worker: încarcă folderul (o dată), iar dacă o extensie ascultă evenimente, pornește măturătorul și
 * worker-ul cozii. Fără extensii care ascultă: nimic nu pornește.
 */
export async function startExtensionJobsFromEnv(): Promise<ExtensionJobsHandle> {
  const env = loadEnv();
  const db = getDb();
  const logger = getLogger();
  const report = await bootExtensions({
    dir: process.env["EXTENSIONS_DIR"]?.trim() || null,
    coreVersion: APP_VERSION,
    readSafeMode: async () => readSystemValue(db, "extensionsSafeMode"),
  });
  if (report.mode !== "none") {
    logger.info(
      {
        mode: report.mode,
        loaded: report.loaded.map((e) => e.name),
        disabled: report.disabled.length,
      },
      "extensii încărcate în worker",
    );
  }
  if (wantedEvents().size === 0) return NOOP;

  const connection = redisConnectionFromUrl(env.REDIS_URL);
  const queue = new Queue<ExtensionJobData>(EXTENSION_QUEUE_NAME, {
    connection,
    defaultJobOptions: EXTENSION_JOB_OPTIONS,
  });
  queue.on("error", () => undefined);
  const worker = new Worker<ExtensionJobData>(
    EXTENSION_QUEUE_NAME,
    async (job) => {
      if (!EVENT_NAMES.includes(job.data.name)) return;
      await processExtensionJob(db, job.data);
    },
    { connection, concurrency: 4 },
  );
  worker.on("error", () => undefined);

  const sweep = startPeriodicJob({
    name: "extension-events-sweep",
    schedule: EXTENSION_SWEEP,
    run: () =>
      sweepExtensionEvents(db, {
        now: new Date(),
        lagMs: EXTENSION_EVENT_LAG_MS,
        limit: BATCH,
        wanted: wantedEvents(),
        enqueue: async (data) => {
          await queue.add("deliver", data, { jobId: `ext-${data.name}-${data.orderEventId}` });
        },
      }),
    summarize: (result) => (result.enqueued === 0 ? null : result),
    logger,
    initialDelayMs: 5_000,
  });
  return {
    jobs: [sweep],
    close: async () => {
      sweep.close();
      await worker.close();
      await queue.close();
    },
  };
}
