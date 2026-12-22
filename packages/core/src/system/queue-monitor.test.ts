import { describe, expect, it } from "vitest";
import { AuditService, type AuditRow, type AuditStore } from "../audit/audit-service";
import { DEFAULT_ROLES } from "../rbac/catalog";
import type { PermissionSubject } from "../rbac/can";
import {
  QUEUE_KEYS,
  QueueMonitorService,
  RETRYABLE_QUEUES,
  queueFailureCode,
  type QueueKey,
  type QueuePort,
  type RetryOutcome,
} from "./queue-monitor";

const subject = (roleKey: string): PermissionSubject => {
  const role = DEFAULT_ROLES.find((r) => r.key === roleKey)!;
  return {
    userId: `u-${roleKey}`,
    email: `${roleKey}@magazin.test`,
    roles: [roleKey],
    permissions: new Set(role.permissions),
  };
};

function fake(options: { retry?: RetryOutcome; fail?: Set<QueueKey>; hang?: Set<QueueKey> } = {}) {
  const retried: string[] = [];
  const rows: Omit<AuditRow, "id" | "createdAt">[] = [];
  const port: QueuePort = {
    async snapshot(queue) {
      if (options.hang?.has(queue)) return new Promise<never>(() => undefined);
      if (options.fail?.has(queue)) throw new Error("ECONNREFUSED 10.0.0.1:6379 parola=secret");
      return {
        counts: { waiting: 1, active: 2, delayed: 3, failed: 1 },
        workers: 0,
        failed: [
          {
            id: "job-1",
            name: "send",
            finishedOn: 1_000,
            attemptsMade: 5,
            failedReason: "EMAIL_SEND_FAILED: 550 ion.popescu@exemplu.ro respins",
          },
        ],
      };
    },
    async retry(queue, jobId) {
      retried.push(`${queue}:${jobId}`);
      return options.retry ?? "retried";
    },
  };
  const store: AuditStore = {
    append: async (row) => void rows.push(row),
    list: async () => [],
  };
  const service = new QueueMonitorService({ port, audit: new AuditService(store), timeoutMs: 40 });
  return { service, retried, rows };
}

describe("permisiunea `system.update`, în serviciu", () => {
  it("fără ea nu se vede nimic și nu se reîncearcă nimic", async () => {
    const { service, retried, rows } = fake();
    for (const role of DEFAULT_ROLES.filter((r) => !r.permissions.includes("system.update"))) {
      await expect(service.overview(subject(role.key)), role.key).rejects.toMatchObject({
        code: "AUTH_FORBIDDEN",
      });
      await expect(
        service.retry(subject(role.key), { queue: "media", jobId: "job-1" }),
        role.key,
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
    }
    await expect(service.overview(null)).rejects.toMatchObject({ code: "AUTH_UNAUTHENTICATED" });
    await expect(service.retry(null, { queue: "media", jobId: "job-1" })).rejects.toMatchObject({
      code: "AUTH_UNAUTHENTICATED",
    });
    expect(retried).toEqual([]);
    expect(rows).toEqual([]);
  });
});

describe("privirea de ansamblu", () => {
  it("toate cozile, cu numerele, și doar `media` și imaginile importului au buton", async () => {
    const overview = await fake().service.overview(subject("owner"));
    expect(overview.map((q) => q.key)).toEqual([...QUEUE_KEYS]);
    expect(overview.filter((q) => q.retryable).map((q) => q.key)).toEqual([
      "media",
      "product-import-images",
    ]);
    expect([...RETRYABLE_QUEUES].sort()).toEqual(["media", "product-import-images"]);
    expect(overview[0]).toMatchObject({
      available: true,
      counts: { waiting: 1, active: 2, delayed: 3, failed: 1 },
      workers: 0,
    });
  });

  it("jobul eșuat arată doar un cod de motiv, fără textul erorii", async () => {
    const overview = await fake().service.overview(subject("owner"));
    expect(overview[0]?.failed[0]).toEqual({
      id: "job-1",
      name: "send",
      failedAt: new Date(1_000),
      attempts: 5,
      reasonCode: "EMAIL_SEND_FAILED",
    });
    expect(JSON.stringify(overview)).not.toContain("exemplu.ro");
  });

  it("o coadă care nu răspunde sau dă eroare apare «indisponibilă», fără detalii, iar celelalte se văd", async () => {
    const { service } = fake({ fail: new Set(["emails"]), hang: new Set(["media"]) });
    const overview = await service.overview(subject("owner"));
    const of = (key: QueueKey) => overview.find((q) => q.key === key)!;
    for (const key of ["emails", "media"] as const) {
      expect(of(key)).toMatchObject({ available: false, counts: null, failed: [] });
    }
    expect(of("invoices").available).toBe(true);
    expect(JSON.stringify(overview)).not.toContain("secret");
  });

  it("motivul: doar un cod de forma MAJUSCULE, altfel nimic", () => {
    expect(queueFailureCode("IMAGE_CORRUPT")).toBe("IMAGE_CORRUPT");
    expect(queueFailureCode("EMAIL_SEND_FAILED: ceva despre ana@x.ro")).toBe("EMAIL_SEND_FAILED");
    for (const raw of [
      "",
      "connect ECONNREFUSED 127.0.0.1",
      "job stalled more than allowable limit",
      "Parola123 greșită",
      "ana@x.ro",
      "AB",
      "A".repeat(80),
    ]) {
      expect(queueFailureCode(raw), raw).toBeNull();
    }
  });
});

describe("reîncercarea", () => {
  it("pune jobul din nou în lucru și lasă rând de audit", async () => {
    const { service, retried, rows } = fake();
    await service.retry(subject("owner"), { queue: "media", jobId: "media-abc" });
    expect(retried).toEqual(["media:media-abc"]);
    expect(rows).toEqual([
      expect.objectContaining({
        actorId: "u-owner",
        actorLabel: "owner@magazin.test",
        action: "queue.job.retry",
        entity: "queue",
        entityId: "media:media-abc",
        outcome: "success",
      }),
    ]);
  });

  it("cozile care pot dubla ceva nu au reîncercare, nici chemată direct", async () => {
    const { service, retried, rows } = fake();
    for (const queue of QUEUE_KEYS.filter((key) => !RETRYABLE_QUEUES.has(key))) {
      await expect(
        service.retry(subject("owner"), { queue, jobId: "x-1" }),
        queue,
      ).rejects.toMatchObject({ code: "QUEUE_NOT_RETRYABLE" });
    }
    await expect(
      service.retry(subject("owner"), { queue: "altceva", jobId: "x-1" }),
    ).rejects.toMatchObject({ code: "QUEUE_NOT_RETRYABLE" });
    await expect(
      service.retry(subject("owner"), { queue: "media", jobId: "a b\n" }),
    ).rejects.toMatchObject({ code: "QUEUE_JOB_GONE" });
    expect(retried).toEqual([]);
    expect(rows).toEqual([]);
  });

  it("jobul dispărut sau deja reluat: mesaj, fără audit", async () => {
    for (const outcome of ["missing", "not_failed"] as const) {
      const { service, rows } = fake({ retry: outcome });
      await expect(
        service.retry(subject("owner"), { queue: "media", jobId: "media-abc" }),
      ).rejects.toMatchObject({ code: "QUEUE_JOB_GONE" });
      expect(rows).toEqual([]);
    }
  });
});
