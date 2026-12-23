import { z } from "zod";
import type { Prisma, PrismaClient } from "@ecom/db";
import { assertCan, type PermissionSubject } from "../rbac/can";

/** Istoricul «pozelor» de stoc aplicate (citirile din Oblio și importurile mai vechi), cele mai noi primele. */
type Db = PrismaClient | Prisma.TransactionClient;

export const SNAPSHOT_HISTORY_PAGE_SIZE = 20;

export interface SnapshotHistoryRow {
  id: string;
  takenAt: Date;
  createdAt: Date;
  fileName: string | null;
  rowCount: number;
  actorLabel: string | null;
  source: string;
  simulated: boolean;
  warehouseName: string;
  /** Din raportul păstrat: câte variante s-au schimbat / au rămas neschimbate. */
  changed: number | null;
  unchanged: number | null;
}

const reportShape = z.object({
  simulated: z.boolean().default(false),
  counters: z.object({ changed: z.number(), unchanged: z.number() }),
});

/** Cere `inventory.read`. */
export async function listSnapshotHistory(
  db: Db,
  subject: PermissionSubject | null,
  options: { page?: number } = {},
): Promise<{ rows: SnapshotHistoryRow[]; total: number; pageSize: number }> {
  assertCan(subject, "inventory.read");
  const page =
    Number.isSafeInteger(options.page) && (options.page ?? 0) >= 1 ? (options.page as number) : 1;
  const [total, rows] = await Promise.all([
    db.stockSnapshot.count(),
    db.stockSnapshot.findMany({
      orderBy: [{ takenAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * SNAPSHOT_HISTORY_PAGE_SIZE,
      take: SNAPSHOT_HISTORY_PAGE_SIZE,
      select: {
        id: true,
        takenAt: true,
        createdAt: true,
        fileName: true,
        rowCount: true,
        actorLabel: true,
        source: true,
        report: true,
        warehouse: { select: { name: true } },
      },
    }),
  ]);
  return {
    total,
    pageSize: SNAPSHOT_HISTORY_PAGE_SIZE,
    rows: rows.map(({ report, warehouse, ...row }) => {
      const parsed = reportShape.safeParse(report);
      return {
        ...row,
        warehouseName: warehouse.name,
        simulated: parsed.success && parsed.data.simulated,
        changed: parsed.success ? parsed.data.counters.changed : null,
        unchanged: parsed.success ? parsed.data.counters.unchanged : null,
      };
    }),
  };
}
