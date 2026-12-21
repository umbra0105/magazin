import { Redis } from "ioredis";
import { loadEnv } from "@ecom/config";
import {
  CarrierConfigService,
  CarrierRuntime,
  SettingsService,
  createPrismaSettingsStore,
  notifyLateShipments,
  readDemoGuardEnv,
  syncShipmentStatuses,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { startPeriodicJob, type PeriodicJobHandle, type PeriodicJobLogger } from "./periodic-job";

/**
 * Sincronizarea stării expedierilor (Faza 12): `shipment-status-sync`, la 10 minute DE LA SFÂRȘITUL rulării precedente (două rulări
 * nu se suprapun). Citește urmărirea curierului pentru expedierile prin API încă deschise, scrie evenimentele (idempotent, cu
 * cheie unică) și trece comanda în «expediată» / «livrată» prin state machine; emailurile pleacă din outbox, o singură dată pe
 * eveniment. O urmărire care eșuează (curier picat, întrerupător deschis) nu le oprește pe celelalte și se reîncearcă la rularea
 * următoare (reîncercare = următorul ciclu). Sigur la mai multe instanțe: fiecare comandă se blochează `FOR UPDATE` și starea nu
 * coboară. Același tipar ca celelalte joburi periodice ale proiectului (nu o coadă BullMQ: nu există nimic de distribuit).
 */
export const SHIPPING_JOB_SCHEDULE = { everyMs: 600_000 } as const;

/**
 * Alerta «colet întârziat» (Faza 20a): `shipment-late-notify`, zilnic la o oră fixă din fusul magazinului. Doar CITEȘTE expedierile
 * deja sincronizate și scrie notificarea internă din clopoțel, o singură dată pe expediere și fel (`dedupKey`): două rulări în
 * aceeași zi, un retry sau două instanțe worker nu o dublează. Nu apelează curierii, nu schimbă nicio stare și nu scrie clientului.
 */
export const LATE_SHIPMENTS_JOB_SCHEDULE = { dailyAt: "09:00" } as const;

export interface ShippingJobsHandle {
  jobs: PeriodicJobHandle[];
  close(): void;
}

export function startShippingJobsFromEnv(): ShippingJobsHandle {
  const env = loadEnv();
  const db = getDb();
  const logger: PeriodicJobLogger = getLogger();
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  redis.on("error", () => undefined);
  const settings = new SettingsService(createPrismaSettingsStore(db), redis);
  const config = new CarrierConfigService({
    db,
    appKey: env.APP_KEY,
    env: readDemoGuardEnv(),
    readSelected: async () => (await settings.getGroup("shipping")).carrier,
  });
  const runtime = new CarrierRuntime({
    source: config,
    readCacheSeconds: async () => (await settings.getGroup("shipping")).rateCacheSeconds,
  });
  const job = startPeriodicJob({
    name: "shipment-status-sync",
    schedule: SHIPPING_JOB_SCHEDULE,
    run: () =>
      syncShipmentStatuses(db, (provider) => runtime.carrier(provider), { now: new Date() }),
    summarize: (r) => (r.checked === 0 && r.failed === 0 ? null : r),
    logger,
    initialDelayMs: 90_000,
  });
  const lateJob = startPeriodicJob({
    name: "shipment-late-notify",
    schedule: async () => ({
      dailyAt: LATE_SHIPMENTS_JOB_SCHEDULE.dailyAt,
      timeZone: (await settings.getGroup("regional")).timezone,
    }),
    run: async () => {
      const [regional, shipping] = await Promise.all([
        settings.getGroup("regional"),
        settings.getGroup("shipping"),
      ]);
      return notifyLateShipments(
        db,
        {
          timeZone: regional.timezone,
          nonWorkingDates: regional.nonWorkingDates,
          lateAfterWorkdays: shipping.lateAfterWorkdays,
        },
        new Date(),
      );
    },
    summarize: (r) => (r.late === 0 ? null : r),
    logger,
    initialDelayMs: 120_000,
  });
  logger.info(
    { job: "shipment-status-sync", everyMs: SHIPPING_JOB_SCHEDULE.everyMs },
    "jobul de sincronizare a stării expedierilor programat",
  );
  logger.info(
    { job: "shipment-late-notify", dailyAt: LATE_SHIPMENTS_JOB_SCHEDULE.dailyAt },
    "jobul alertei «colet întârziat» programat",
  );
  return {
    jobs: [job, lateJob],
    close() {
      job.close();
      lateJob.close();
      redis.disconnect();
    },
  };
}
