import type { Metadata } from "next";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import {
  can,
  countOrderViews,
  listAdminOrders,
  listOrderBoard,
  listSavedViews,
  nextOrderAction,
  orderActionAvailability,
  ORDER_VIEWS,
  type AdminOrderCard,
  type OrderStage,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { TEMPLATE_CATALOG } from "@ecom/jobs";
import {
  Button,
  Counter,
  EmptyState,
  Input,
  Label,
  Pagination,
  Select,
  ScrollableTabNav,
  scrollableTabClass,
  filterChipClass,
} from "@ecom/ui";
import { FiltersSheetChrome } from "@/components/admin/orders/filters-sheet";
import { OrdersBoard, type BoardColumnDto } from "@/components/admin/orders/orders-board";
import { LayoutSwitch, OrdersLayoutRoot } from "@/components/admin/orders/orders-layout";
import {
  OrdersPhoneHeader,
  OrdersPhoneList,
  OrdersPhoneProvider,
  type PhoneRowDto,
} from "@/components/admin/orders/orders-phone";
import { OrdersTable, type OrderRowDto } from "@/components/admin/orders/orders-table";
import { SavedViewsManager } from "@/components/admin/orders/saved-views";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime, formatShortWhen } from "@/lib/format-date";
import { formatMoney } from "@/lib/money-input";
import { boardPills, orderHeadline } from "@/lib/order-board-view";
import {
  FILTER_PARAMS,
  INSTALLATION_VALUES,
  METHOD_VALUES,
  ORDER_STATUS_VALUES,
  PAYMENT_STATUS_VALUES,
  FULFILLMENT_STATUS_VALUES,
  SORT_SLUGS,
  filterQueryString,
  parseOrderListParams,
  stageSlug,
  viewSlug,
} from "@/lib/order-list-params";
import { parseOrdersLayout } from "@/lib/orders-layout-choice";
import { getSettings } from "@/lib/services";
import { getFeatureFlags } from "@/lib/services";
import { getMessages } from "@/messages";

const t = getMessages().admin.orders;

export const metadata: Metadata = { title: t.title };
export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * Lista comenzilor (Faza 11; așezarea din mini-faza `admin-panou-comenzi`, docs/17 §4): vederi ca tab-uri-legături (implicite
 * și proprii), căutare, filtre cu etichete eliminabile, sortare, acțiuni în masă. Pe calculator: tablă pe etape sau tabel
 * paginat cu panou lateral; pe telefon: listă de rânduri cu foaia comenzii. Cere `orders.read`. Fiecare interogare are
 * `ORDER BY` determinist, iar numărul lor nu crește cu numărul comenzilor; contactul clientului apare doar cu drept de date
 * personale; exportul CSV trece prin funcția comună.
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const subject = await requireAdmin({ permission: "orders.read" });
  const search = await searchParams;
  const settings = getSettings();
  const regional = await settings.getGroup("regional");
  const labels = {
    statuses: t.statuses,
    paymentStatuses: t.paymentStatuses,
    fulfillmentStatuses: t.fulfillmentStatuses,
    methods: t.methods,
    deliveryKinds: { courier: t.filters.deliveryCourier, pickup: t.filters.deliveryPickup },
    installationStatuses: t.installationStatuses,
    stages: t.stages,
  };
  const parsed = parseOrderListParams(search, { timeZone: regional.timezone, labels });
  const pii = can(subject, "customers.read_pii") || can(subject, "orders.fulfill");
  const db = getDb();
  const installationOn = await getFeatureFlags().isEnabled("installationRequests");
  // tabla arată toate etapele: filtrul pe o etapă (din «încă N») privește doar tabelul și lista
  const boardQuery = { ...parsed.query };
  delete boardQuery.stage;
  const [list, board, counts, saved] = await Promise.all([
    listAdminOrders(db, parsed.query, { pii }),
    listOrderBoard(db, boardQuery, { pii }),
    countOrderViews(db),
    listSavedViews(db, subject.userId),
  ]);
  const layout =
    parseOrdersLayout(first(search["afisare"])) ?? (parsed.query.stage ? "tabel" : null);
  const money = (minor: number) => formatMoney(minor, regional.currency, regional.locale);
  const pageCount = Math.max(1, Math.ceil(list.total / list.pageSize));

  const current = new URLSearchParams();
  for (const name of [...FILTER_PARAMS, "pe-pagina"] as const) {
    const value = first(search[name]).trim();
    if (value !== "") current.set(name, value);
  }
  const currentFilters = filterQueryString(current);
  const href = (params: URLSearchParams) => {
    const query = params.toString();
    return query ? `/admin/comenzi?${query}` : "/admin/comenzi";
  };
  const withoutParam = (param: string, value?: string): string => {
    const next = new URLSearchParams(current);
    if (value !== undefined && next.get(param)?.includes(",")) {
      const rest = (next.get(param) ?? "").split(",").filter((part) => part !== value);
      if (rest.length > 0) next.set(param, rest.join(","));
      else next.delete(param);
    } else next.delete(param);
    return href(next);
  };
  const pageHref = (page: number) => {
    const next = new URLSearchParams(current);
    if (page > 1) next.set("pagina", String(page));
    return href(next);
  };

  const noExtraFilters = (view: string) =>
    currentFilters === (view === "toate" ? "" : `vedere=${view}`);
  const defaultViews = ORDER_VIEWS.map((view) => ({
    view,
    slug: viewSlug(view),
    label: view === "all" ? t.views.all : t.views[view](counts[view]),
  }));
  const rows: OrderRowDto[] = list.rows.map((row) => ({
    id: row.id,
    number: row.number,
    dateText: formatDateTime(row.placedAt, regional.locale, regional.timezone),
    customer: row.customerName,
    email: row.email,
    totalText: money(row.totalMinor),
    status: row.status,
    paymentStatus: row.paymentStatus,
    fulfillmentStatus: row.fulfillmentStatus,
    paymentMethod: row.paymentMethod,
    delivery: row.delivery,
    supplier: row.supplier,
    installationStatus: row.installationStatus,
    attention: row.attention,
    needsRefund: row.needsRefund,
  }));
  const filterCount = parsed.applied.filter((a) => a.param !== "q").length;
  const customerTemplates = TEMPLATE_CATALOG.filter(
    (x) => x.wired && x.audience === "customer",
  ).map((x) => ({
    key: x.key,
    label: x.label,
  }));
  const canWrite = can(subject, "orders.write");
  const bulkCaps = {
    process: canWrite,
    cancel: can(subject, "orders.cancel"),
    supplier: canWrite,
    resend: canWrite,
  };
  const actionCaps = {
    write: canWrite,
    cancel: bulkCaps.cancel,
    refund: can(subject, "orders.refund"),
    markPaid: can(subject, "orders.mark_paid"),
    fulfill: can(subject, "orders.fulfill"),
  };

  const now = new Date();
  const when = (date: Date) =>
    formatShortWhen(date, now, {
      locale: regional.locale,
      timeZone: regional.timezone,
      today: t.phone.today,
      yesterday: t.phone.yesterday,
    });
  const pillLabel = (key: string): string => {
    const [group = "", value = ""] = key.split(".");
    const texts: Record<string, Record<string, string>> = {
      status: t.statuses,
      payment: t.paymentStatuses,
      fulfillment: t.fulfillmentStatuses,
      method: t.methods,
    };
    const found = texts[group];
    if (found) return found[value] ?? value;
    if (group === "attention") return t.badges.attention;
    if (group === "needsRefund") return t.badges.needsRefund;
    if (group === "supplier") return t.badges.supplier;
    return t.badges.installation;
  };
  const stageHref = (stage: OrderStage | "other"): string => {
    const next = new URLSearchParams(current);
    next.set("etapa", stageSlug(stage));
    next.set("afisare", "tabel");
    return href(next);
  };
  const boardCard = (card: AdminOrderCard, stage: OrderStage) => {
    const actions = orderActionAvailability(
      {
        status: card.status,
        paymentStatus: card.paymentStatus,
        paymentMethod: card.paymentMethod,
        fulfillmentStatus: card.fulfillmentStatus,
        shippingKind: card.shippingCode,
      },
      actionCaps,
    );
    return {
      id: card.id,
      number: card.number,
      customer: card.customerName,
      summary:
        card.firstLine && card.moreLines > 0
          ? t.board.moreProducts(card.firstLine, card.moreLines)
          : card.firstLine,
      totalText: money(card.totalMinor),
      pills: boardPills(card, stage).map((pill) => ({
        label: pillLabel(pill.key),
        tone: pill.tone,
      })),
      metaText: `${when(card.placedAt)} · ${t.deliveryKinds[card.delivery] ?? card.delivery}`,
      action: nextOrderAction(actions),
      pickupAndCollect: actions.pickup === "pickup_and_collect",
      payableMinor: card.totalMinor - card.voucherMinor,
    };
  };
  const columns: BoardColumnDto[] = board.columns.map((column) => ({
    stage: column.stage,
    total: column.total,
    cards: column.cards.map((card) => boardCard(card, column.stage)),
    moreHref: stageHref(column.stage),
  }));
  const phoneRows: PhoneRowDto[] = list.rows.map((row) => {
    const pill = orderHeadline(row);
    return {
      id: row.id,
      number: row.number,
      customer: row.customerName,
      totalText: money(row.totalMinor),
      detail: [row.number, when(row.placedAt), t.phone.methods[row.paymentMethod] ?? ""]
        .filter(Boolean)
        .join(" · "),
      pill: { label: pillLabel(pill.key), tone: pill.tone },
    };
  });
  const sortHref = (slug: string): string => {
    const next = new URLSearchParams(current);
    next.set("sortare", slug);
    return href(next);
  };

  const exportForm = (
    <form method="post" action="/api/admin/order-exports" noValidate>
      <input type="hidden" name="query" value={currentFilters} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        className="max-md:min-h-11 max-md:w-full"
        title={t.export.help}
      >
        {t.export.button}
      </Button>
    </form>
  );
  const moreSheet = (
    <>
      <nav aria-label={t.phone.sort} className="flex flex-col">
        <h3 className="text-label text-ink-secondary">{t.phone.sort}</h3>
        {SORT_SLUGS.map(({ id, slug }) => (
          <Link
            key={slug}
            href={sortHref(slug)}
            aria-current={(parsed.query.sort ?? "placed_desc") === id ? "true" : undefined}
            className="flex min-h-11 items-center text-body aria-[current]:font-semibold"
          >
            {t.sorts[id] ?? id}
          </Link>
        ))}
      </nav>
      {exportForm}
      <SavedViewsManager views={saved} currentQuery={currentFilters} />
    </>
  );

  const errorText = (key: string): string | undefined => {
    const code = parsed.errors[key];
    if (!code) return undefined;
    return code === "date"
      ? t.filters.invalidDate
      : code === "range"
        ? t.filters.invalidRange
        : code === "amount"
          ? t.filters.invalidAmount
          : t.filters.invalidAmountRange;
  };

  const current25 = parsed.query.pageSize ?? 25;
  return (
    <OrdersPhoneProvider>
      <OrdersLayoutRoot forced={layout}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 max-md:[&_p:not([role=note])]:hidden">
            <PageHeader
              title={t.title}
              count={list.total}
              description={
                <>
                  <span data-orders-view="board">{t.board.description}</span>
                  <span data-orders-view="table">{t.description}</span>
                </>
              }
              notes={canWrite ? [] : [t.readOnly]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LayoutSwitch />
            <div className="flex flex-wrap items-center gap-2 max-md:hidden">
              <SavedViewsManager views={saved} currentQuery={currentFilters} />
              {exportForm}
            </div>
            <OrdersPhoneHeader canSelect={canWrite || bulkCaps.cancel} more={moreSheet} />
          </div>
        </div>

        {/* pe telefon căutarea stă deasupra filtrelor rapide */}
        <div className="flex flex-col gap-3 max-md:flex-col-reverse">
          <ScrollableTabNav label={t.views.nav}>
            {defaultViews.map((item) => {
              const active =
                noExtraFilters(item.slug) && (item.view === "all" ? currentFilters === "" : true);
              return (
                <Link
                  key={item.view}
                  href={
                    item.view === "all" ? "/admin/comenzi" : `/admin/comenzi?vedere=${item.slug}`
                  }
                  aria-current={active ? "page" : undefined}
                  className={scrollableTabClass(active)}
                >
                  {item.label}
                </Link>
              );
            })}
            {saved.map((view) => {
              const active = currentFilters === view.query && view.query !== "";
              return (
                <Link
                  key={view.id}
                  href={view.query ? `/admin/comenzi?${view.query}` : "/admin/comenzi"}
                  aria-current={active ? "page" : undefined}
                  className={scrollableTabClass(active)}
                  data-saved-view={view.name}
                >
                  {view.name}
                </Link>
              );
            })}
          </ScrollableTabNav>

          <form
            method="get"
            action="/admin/comenzi"
            noValidate
            className="flex flex-wrap items-end gap-2"
            data-order-filters
          >
            {first(search["vedere"]) !== "" && (
              <input type="hidden" name="vedere" value={first(search["vedere"])} />
            )}
            <div className="flex min-w-0 flex-1 items-end gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Label htmlFor="orders-q" className="max-md:sr-only">
                  {t.search.label}
                </Label>
                <Input
                  id="orders-q"
                  name="q"
                  type="text"
                  autoComplete="off"
                  placeholder={t.search.placeholder}
                  defaultValue={parsed.query.q ?? ""}
                  className="max-md:min-h-11"
                />
              </div>
              <Button type="submit" className="max-md:hidden">
                {t.search.submit}
              </Button>
            </div>
            <details
              className="md:basis-full md:open:rounded-lg md:open:bg-surface-subtle md:open:p-3"
              open={Object.keys(parsed.errors).length > 0}
            >
              <summary className="cursor-pointer text-body font-medium md:inline-flex md:h-(--control-h) md:list-none md:items-center md:gap-2 md:rounded-button md:border md:border-line-control md:px-4 md:hover:bg-surface-hover max-md:relative max-md:flex max-md:size-11 max-md:list-none max-md:items-center max-md:justify-center max-md:rounded-button max-md:border max-md:border-line-control">
                <SlidersHorizontal aria-hidden="true" className="size-5 md:size-4" />
                <span className="max-md:sr-only">{t.filters.toggle(filterCount)}</span>
                {filterCount > 0 && (
                  <Counter aria-hidden="true" className="absolute -right-1 -top-1 md:hidden">
                    {filterCount}
                  </Counter>
                )}
              </summary>
              <FiltersSheetChrome title={t.phone.filters} closeLabel={t.phone.closeFilters} />
              <div className="mt-3 flex flex-col gap-3 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:mt-0 max-md:h-[75dvh] max-md:overflow-y-auto max-md:bg-surface-page max-md:p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <FilterSelect
                    id="f-stare"
                    name="stare"
                    label={t.filters.status}
                    value={first(search["stare"])}
                    options={ORDER_STATUS_VALUES.map((v) => [v, t.statuses[v] ?? v])}
                    any={t.filters.deliveryAny}
                  />
                  <FilterSelect
                    id="f-plata"
                    name="plata"
                    label={t.filters.payment}
                    value={first(search["plata"])}
                    options={PAYMENT_STATUS_VALUES.map((v) => [v, t.paymentStatuses[v] ?? v])}
                    any={t.filters.deliveryAny}
                  />
                  <FilterSelect
                    id="f-expediere"
                    name="expediere"
                    label={t.filters.fulfillment}
                    value={first(search["expediere"])}
                    options={FULFILLMENT_STATUS_VALUES.map((v) => [
                      v,
                      t.fulfillmentStatuses[v] ?? v,
                    ])}
                    any={t.filters.deliveryAny}
                  />
                  <FilterSelect
                    id="f-metoda"
                    name="metoda"
                    label={t.filters.method}
                    value={first(search["metoda"])}
                    options={METHOD_VALUES.map((v) => [v, t.methods[v] ?? v])}
                    any={t.filters.deliveryAny}
                  />
                  <FilterSelect
                    id="f-livrare"
                    name="livrare"
                    label={t.filters.delivery}
                    value={first(search["livrare"])}
                    options={[
                      ["curier", t.filters.deliveryCourier],
                      ["ridicare", t.filters.deliveryPickup],
                    ]}
                    any={t.filters.deliveryAny}
                  />
                  {installationOn && (
                    <FilterSelect
                      id="f-instalare"
                      name="instalare"
                      label={t.filters.installation}
                      value={first(search["instalare"])}
                      options={INSTALLATION_VALUES.map((v) => [v, t.installationStatuses[v] ?? v])}
                      any={t.filters.deliveryAny}
                    />
                  )}
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="f-de-la">{t.filters.from}</Label>
                    <Input
                      id="f-de-la"
                      name="de-la"
                      type="date"
                      defaultValue={first(search["de-la"])}
                      aria-invalid={errorText("de-la") ? true : undefined}
                    />
                    {errorText("de-la") && (
                      <p className="text-label text-tone-problem-fg">{errorText("de-la")}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="f-pana-la">{t.filters.to}</Label>
                    <Input
                      id="f-pana-la"
                      name="pana-la"
                      type="date"
                      defaultValue={first(search["pana-la"])}
                      aria-invalid={errorText("pana-la") ? true : undefined}
                    />
                    {errorText("pana-la") && (
                      <p className="text-label text-tone-problem-fg">{errorText("pana-la")}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="f-suma-min">{t.filters.minTotal}</Label>
                    <Input
                      id="f-suma-min"
                      name="suma-min"
                      inputMode="decimal"
                      autoComplete="off"
                      defaultValue={first(search["suma-min"])}
                      aria-invalid={errorText("suma-min") ? true : undefined}
                    />
                    {errorText("suma-min") && (
                      <p className="text-label text-tone-problem-fg">{errorText("suma-min")}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="f-suma-max">{t.filters.maxTotal}</Label>
                    <Input
                      id="f-suma-max"
                      name="suma-max"
                      inputMode="decimal"
                      autoComplete="off"
                      defaultValue={first(search["suma-max"])}
                      aria-invalid={errorText("suma-max") ? true : undefined}
                    />
                    {errorText("suma-max") && (
                      <p className="text-label text-tone-problem-fg">{errorText("suma-max")}</p>
                    )}
                  </div>
                  <FilterSelect
                    id="f-sortare"
                    name="sortare"
                    label={t.filters.sort}
                    value={first(search["sortare"])}
                    options={SORT_SLUGS.map(({ id, slug }) => [slug, t.sorts[id] ?? id])}
                    any={t.sorts["placed_desc"] ?? ""}
                  />
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="f-pe-pagina">{t.filters.pageSize}</Label>
                    <Select id="f-pe-pagina" name="pe-pagina" defaultValue={String(current25)}>
                      {[10, 25, 50, 100].map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <label className="flex items-center gap-2 text-body max-md:min-h-11">
                    <input
                      type="checkbox"
                      name="furnizor"
                      value="1"
                      defaultChecked={first(search["furnizor"]) === "1"}
                      className="size-4 accent-brand"
                    />
                    {t.filters.supplier}
                  </label>
                  <label className="flex items-center gap-2 text-body max-md:min-h-11">
                    <input
                      type="checkbox"
                      name="atentie"
                      value="1"
                      defaultChecked={first(search["atentie"]) === "1"}
                      className="size-4 accent-brand"
                    />
                    {t.filters.attention}
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" className="max-md:min-h-11 max-md:flex-1">
                    {t.filters.apply}
                  </Button>
                  <Link
                    href="/admin/comenzi"
                    className="inline-flex h-(--control-h) items-center justify-center rounded-md border border-line-control px-3 text-body hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand max-md:min-h-11 max-md:flex-1"
                  >
                    {t.filters.reset}
                  </Link>
                </div>
              </div>
            </details>
          </form>
        </div>

        {parsed.applied.length > 0 && (
          <ul
            className="flex flex-wrap gap-2"
            aria-label={t.filters.toggle(filterCount)}
            data-filter-chips
          >
            {parsed.applied.map((chip) => (
              <li key={`${chip.param}:${chip.value ?? ""}`}>
                <Link
                  href={withoutParam(chip.param, chip.value)}
                  className={`${filterChipClass} max-md:min-h-11`}
                  aria-label={t.filters.removeChip(chip.label)}
                >
                  {chip.label} <span aria-hidden="true">×</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {list.total === 0 ? (
          <EmptyState title={t.empty.title} description={t.empty.hint} />
        ) : (
          <>
            <div data-orders-view="board" className="max-md:hidden">
              <OrdersBoard
                columns={columns}
                other={board.other}
                otherHref={stageHref("other")}
                caps={bulkCaps}
                resendTemplates={customerTemplates}
                locale={regional.locale}
                currency={regional.currency}
              />
            </div>
            <div data-orders-view="table" className="max-md:hidden">
              <OrdersTable
                rows={rows}
                caps={bulkCaps}
                resendTemplates={customerTemplates}
                locale={regional.locale}
                currency={regional.currency}
                timeZone={regional.timezone}
              />
            </div>
            <OrdersPhoneList
              rows={phoneRows}
              caps={bulkCaps}
              resendTemplates={customerTemplates}
              locale={regional.locale}
              currency={regional.currency}
              timeZone={regional.timezone}
            />
          </>
        )}

        {list.total > 0 && (
          <div data-orders-view="paged">
            <Pagination
              label={t.pagination.label}
              page={list.page}
              pageCount={pageCount}
              hrefFor={pageHref}
              previousLabel={t.pagination.previous}
              nextLabel={t.pagination.next}
              pageLabel={(page) => `Pagina ${page}`}
              summary={t.pagination.summary}
              renderLink={({ children, ...props }) => (
                <Link {...props} href={props.href}>
                  {children}
                </Link>
              )}
            />
          </div>
        )}
      </OrdersLayoutRoot>
    </OrdersPhoneProvider>
  );
}

function FilterSelect({
  id,
  name,
  label,
  value,
  options,
  any,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  options: ReadonlyArray<readonly [string, string]>;
  any: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} name={name} defaultValue={value.split(",")[0] ?? ""}>
        <option value="">{any}</option>
        {options.map(([optionValue, text]) => (
          <option key={optionValue} value={optionValue}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  );
}
