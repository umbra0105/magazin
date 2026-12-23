import type { Metadata } from "next";
import Link from "next/link";
import {
  can,
  listSnapshotHistory,
  readDemoGuardEnv,
  readOblioDemoStockMode,
  readOblioStockSettings,
  readOblioStockState,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { isDemoPaymentAllowed } from "@ecom/integrations";
import { buttonVariants } from "@ecom/ui";
import {
  OblioDemoControls,
  OblioManagements,
  OblioSyncNow,
} from "@/components/admin/inventory/oblio-stock-panel";
import {
  OblioMissingList,
  OblioStockHistory,
} from "@/components/admin/inventory/oblio-stock-lists";
import { Pager } from "@/components/admin/inventory/stock-parts";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.inventory.oblioStock;

export const metadata: Metadata = { title: m.title };

const PATH = "/admin/produse/stoc/sincronizare";

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Stocul citit din Oblio. Cere `inventory.read`; butoanele și gestiunile apar doar cu `inventory.write` (acțiunile le verifică
 * din nou). Ecranul face parte din «Stoc»: nu are element propriu în meniu.
 */
export default async function OblioStockPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "inventory.read" });
  const canWrite = can(subject, "inventory.write");
  const raw = (await searchParams)["pagina"];
  const requested = Number.parseInt(Array.isArray(raw) ? (raw[0] ?? "1") : (raw ?? "1"), 10);
  const db = getDb();
  const env = readDemoGuardEnv();
  const [history, state, stock, demoMode, regional, inventory] = await Promise.all([
    listSnapshotHistory(db, subject, { page: Number.isFinite(requested) ? requested : 1 }),
    readOblioStockState(db),
    readOblioStockSettings(db),
    readOblioDemoStockMode(db, env),
    getSettings().getGroup("regional"),
    getSettings().getGroup("inventory"),
  ]);
  const when = (iso: string): string => formatDateTime(iso, regional.locale, regional.timezone);
  const success = state?.success ?? null;
  const pageCount = Math.max(1, Math.ceil(history.total / history.pageSize));
  const page = Math.min(Number.isFinite(requested) && requested >= 1 ? requested : 1, pageCount);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-title">{m.title}</h1>
          <Link href="/admin/produse/stoc" className={buttonVariants({ variant: "outline" })}>
            {m.back}
          </Link>
        </div>
        <p className="text-body text-ink-secondary">
          {m.description(inventory.oblioSyncMinutes, inventory.snapshotStaleHours)}
        </p>
        {!canWrite && (
          <p role="note" className="rounded-lg bg-surface-subtle p-3 text-body">
            {m.readOnly}
          </p>
        )}
      </header>

      {demoMode !== "off" && (
        <p
          role="alert"
          data-oblio-demo-banner
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {m.demo.banner}
        </p>
      )}

      <section aria-labelledby="oblio-last" className="flex flex-col gap-3">
        <h2 id="oblio-last" className="text-section">
          {m.last.heading}
        </h2>
        {state?.error && (
          <p
            role="alert"
            data-oblio-error
            className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
          >
            {m.last.failed(when(state.attemptAt), state.error)}
          </p>
        )}
        {success ? (
          <>
            <p className="text-body" data-oblio-success>
              {m.last.success(when(success.takenAt), success.simulated)}
            </p>
            <p className="text-body" data-oblio-counters>
              {m.last.counters(success.counters)}
            </p>
          </>
        ) : (
          <p className="text-body" data-oblio-never>
            {m.last.never}
          </p>
        )}
        {canWrite && <OblioSyncNow />}
      </section>

      <section aria-labelledby="oblio-managements" className="flex flex-col gap-3">
        <h2 id="oblio-managements" className="text-section">
          {m.managements.heading}
        </h2>
        <p className="text-body text-ink-secondary">{m.managements.help}</p>
        <p className="text-body" data-oblio-chosen>
          {stock.managements.length > 0
            ? m.managements.chosen(stock.managements.map((item) => item.management).join(", "))
            : m.managements.none}
        </p>
        {canWrite && <OblioManagements saved={stock.managements} />}
        <p className="text-body text-ink-secondary">
          <Link href="/admin/setari/facturare" className="text-brand underline">
            {m.managements.discharge}
          </Link>
        </p>
      </section>

      {success && <OblioMissingList missing={success.missing} total={success.counters.missing} />}

      <OblioStockHistory
        rows={history.rows.map((row) => ({
          id: row.id,
          when: when(row.takenAt.toISOString()),
          who: row.actorLabel,
          source: row.source,
          simulated: row.simulated,
          changed: row.changed,
          unchanged: row.unchanged,
        }))}
      />
      <Pager
        page={page}
        pageCount={pageCount}
        hrefFor={(target) => (target <= 1 ? PATH : `${PATH}?pagina=${target}`)}
      />

      {canWrite && isDemoPaymentAllowed(env) && <OblioDemoControls mode={demoMode} />}
    </div>
  );
}
