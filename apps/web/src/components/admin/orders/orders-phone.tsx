"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ellipsis } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Badge, BottomSheet, Button, buttonVariants, cn, CompactList, CompactRow } from "@ecom/ui";
import { formatQuantity, quantityFromTicks } from "@ecom/shared/quantity";
import { clearSupplierAction, processOrder } from "@/app/(admin)/admin/comenzi/actions";
import { previewOrderAction, type OrderPreview } from "@/app/(admin)/admin/comenzi/lista-actions";
import { BULK_LIMIT } from "@/lib/order-bulk";
import { formatMoney } from "@/lib/money-input";
import type { OrderTone } from "@/lib/order-tones";
import { getMessages } from "@/messages";
import { BulkButtons, BulkDialog, hasBulk, type BulkCaps, type BulkKind } from "./bulk-actions";
import { CancelDialog, MarkPaidDialog, SupplierDialog } from "./order-actions";

const t = getMessages().admin.orders;

export interface PhoneRowDto {
  id: string;
  number: string;
  customer: string | null;
  totalText: string;
  /** «număr · când · metoda». */
  detail: string;
  pill: { label: string; tone: OrderTone };
}

const TOUCH = "min-h-11";

const SelectionContext = createContext<{
  selecting: boolean;
  setSelecting: (value: boolean) => void;
} | null>(null);

/** Ține modul de selecție, comun antetului («Selectează») și listei. */
export function OrdersPhoneProvider({ children }: { children: ReactNode }) {
  const [selecting, setSelecting] = useState(false);
  return (
    <SelectionContext.Provider value={{ selecting, setSelecting }}>
      {children}
    </SelectionContext.Provider>
  );
}

/**
 * Antetul de telefon: «Selectează» și «⋯». În «⋯» stau lucrurile folosite rar (sortare, export, vederile mele), primite gata
 * randate de pe server.
 */
export function OrdersPhoneHeader({ canSelect, more }: { canSelect: boolean; more: ReactNode }) {
  const context = useContext(SelectionContext);
  const [open, setOpen] = useState(false);
  if (!context) return null;
  return (
    <div className="flex items-center gap-1 md:hidden">
      {canSelect && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(TOUCH, "text-link")}
          aria-pressed={context.selecting}
          onClick={() => context.setSelecting(!context.selecting)}
        >
          {context.selecting ? t.phone.done : t.phone.select}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="size-11"
        aria-label={t.phone.more}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Ellipsis aria-hidden="true" className="size-5" />
      </Button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={t.phone.moreTitle}
        closeLabel={t.phone.close}
      >
        <div
          className="flex flex-col gap-3"
          // o legătură de sortare duce la alt ecran: foaia se închide
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setOpen(false);
          }}
        >
          {more}
        </div>
      </BottomSheet>
    </div>
  );
}

/**
 * Lista comenzilor pe telefon: rânduri de două linii; atingerea deschide foaia cu rezumatul și doar acțiunile permise în
 * starea comenzii. Bifele apar după «Selectează», cu banda de jos pentru acțiunile în masă.
 */
export function OrdersPhoneList({
  rows,
  caps,
  resendTemplates,
  locale,
  currency,
  timeZone,
}: {
  rows: PhoneRowDto[];
  caps: BulkCaps;
  resendTemplates: readonly { key: string; label: string }[];
  locale: string;
  currency: string;
  timeZone: string;
}) {
  const router = useRouter();
  const context = useContext(SelectionContext);
  const selecting = context?.selecting ?? false;
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState<BulkKind | null>(null);
  const [otherOpen, setOtherOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const key = rows.map((row) => row.id).join(",");
  useEffect(() => setSelected([]), [key, selecting]);

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length >= BULK_LIMIT
          ? current
          : [...current, id],
    );

  // în bandă rămâne o acțiune la vedere (pregătirea), restul în «Altele»
  const primaryBulk: BulkKind | null = caps.process ? "processing" : null;

  return (
    <div className="md:hidden">
      <CompactList label={t.phone.list} className="-mx-4">
        {rows.map((row) => (
          <CompactRow
            key={row.id}
            data={{ "data-order-item": row.number }}
            title={row.customer ?? row.number}
            value={row.totalText}
            subtitle={row.detail}
            badge={
              <Badge variant={row.pill.tone} dot>
                {row.pill.label}
              </Badge>
            }
            {...(selecting
              ? {
                  selection: {
                    checked: selected.includes(row.id),
                    label: t.bulk.selectRow(row.number),
                    onToggle: () => toggle(row.id),
                  },
                }
              : { onOpen: () => setOpenId(row.id) })}
          />
        ))}
      </CompactList>

      {selecting && hasBulk(caps) && (
        <>
          <div className="h-20" aria-hidden="true" />
          <div
            role="region"
            aria-label={t.phone.selectedCount(selected.length)}
            data-phone-bulk
            className="fixed inset-x-0 bottom-(--bottom-offset) z-20 flex flex-col gap-2 border-t border-line-subtle bg-surface-page px-4 py-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-body font-medium" data-phone-selected>
                {t.phone.selectedCount(selected.length)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(TOUCH, "text-link")}
                onClick={() =>
                  setSelected(
                    selected.length >= Math.min(rows.length, BULK_LIMIT)
                      ? []
                      : rows.slice(0, BULK_LIMIT).map((row) => row.id),
                  )
                }
              >
                {t.phone.all}
              </Button>
            </div>
            <div className="flex gap-2">
              {primaryBulk && (
                <Button
                  type="button"
                  className={cn(TOUCH, "flex-1")}
                  disabled={selected.length === 0}
                  onClick={() => setBulk(primaryBulk)}
                >
                  {t.bulk.processing}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className={cn(TOUCH, "flex-1")}
                disabled={selected.length === 0}
                onClick={() => setOtherOpen(true)}
              >
                {t.phone.other}
              </Button>
            </div>
          </div>
        </>
      )}

      <BottomSheet
        open={otherOpen}
        onClose={() => setOtherOpen(false)}
        title={t.phone.selectedCount(selected.length)}
        closeLabel={t.phone.close}
      >
        <div
          className="flex flex-col gap-2 [&_button]:min-h-11"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("button")) setOtherOpen(false);
          }}
        >
          <BulkButtons caps={{ ...caps, process: false }} onPick={setBulk} />
        </div>
      </BottomSheet>

      {bulk && (
        <BulkDialog
          kind={bulk}
          ids={selected}
          rows={rows}
          templates={resendTemplates}
          onClose={() => setBulk(null)}
          onDone={() => {
            setSelected([]);
            router.refresh();
          }}
        />
      )}

      <OrderSheet
        orderId={openId}
        locale={locale}
        currency={currency}
        timeZone={timeZone}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}

type SheetDialog = "cancel" | "markPaid" | "supplier" | null;

function OrderSheet({
  orderId,
  locale,
  currency,
  timeZone,
  onClose,
}: {
  orderId: string | null;
  locale: string;
  currency: string;
  timeZone: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, setState] = useState<{ id: string; preview: OrderPreview | null } | null>(null);
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState<SheetDialog>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    setMessage(null);
    setProblem(null);
    setDialog(null);
  }, [orderId]);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    void previewOrderAction({ orderId }).then((result) => {
      if (!cancelled) setState({ id: orderId, preview: result.ok ? result.preview : null });
    });
    return () => {
      cancelled = true;
    };
  }, [orderId, version]);

  const current = state && state.id === orderId ? state : null;
  const preview = current?.preview ?? null;
  const money = (minor: number) => formatMoney(minor, currency, locale);

  /** După o acțiune: foaia se recitește (starea nouă, alte butoane), lista la fel. */
  const done = (text: string) => {
    setDialog(null);
    setProblem(null);
    setMessage(text);
    setVersion((value) => value + 1);
    router.refresh();
  };

  const process = (id: string) =>
    start(async () => {
      const result = await processOrder({ orderId: id });
      if (result.ok) done(t.actions.processingDone);
      else
        setProblem(result.code === "notConfirmed" ? t.actions.processingInvalid : t.actions.failed);
    });

  const clearSupplier = (id: string) =>
    start(async () => {
      const result = await clearSupplierAction({ orderId: id });
      if (result.ok) done(t.supplier.cleared);
      else setProblem(t.actions.failed);
    });

  // un singur dialog deschis: foaia se ascunde cât timp e deschis un dialog de acțiune
  const sheetOpen = orderId !== null && dialog === null;

  return (
    <>
      <BottomSheet
        open={sheetOpen}
        onClose={onClose}
        title={
          preview
            ? [preview.number, preview.customer].filter(Boolean).join(" · ")
            : t.drawer.loading
        }
        closeLabel={t.drawer.close}
        footer={
          preview ? (
            <SheetActions
              preview={preview}
              pending={pending}
              onDialog={setDialog}
              onProcess={() => process(preview.id)}
              onClearSupplier={() => clearSupplier(preview.id)}
            />
          ) : undefined
        }
      >
        {!current && (
          <p role="status" className="py-3 text-ink-secondary">
            {t.drawer.loading}
          </p>
        )}
        {current && !preview && (
          <p role="alert" className="py-3 text-tone-problem-fg">
            {t.drawer.failed}
          </p>
        )}
        <p role="status" aria-live="polite" className="text-body text-ink-secondary">
          {message}
        </p>
        {problem && (
          <p role="alert" className="text-body text-tone-problem-fg">
            {problem}
          </p>
        )}
        {preview && (
          <dl className="divide-y divide-line-subtle text-body">
            <Fact label={t.phone.products}>
              {preview.lines.map((line, index) => (
                <span key={`${line.title}-${index}`} className="block">
                  {line.title}
                  {line.variantTitle ? ` (${line.variantTitle})` : ""} ×{" "}
                  {formatQuantity(quantityFromTicks(BigInt(line.quantityTicks)))} {line.unitSymbol}
                </span>
              ))}
            </Fact>
            <Fact label={t.phone.total}>
              <span className="font-semibold tabular-nums">{money(preview.totalMinor)}</span>
            </Fact>
            <Fact label={t.phone.payment}>
              {t.methods[preview.paymentMethod] ?? preview.paymentMethod} ·{" "}
              {t.paymentStatuses[preview.paymentStatus] ?? preview.paymentStatus}
            </Fact>
            <Fact label={t.phone.shipment}>
              {t.fulfillmentStatuses[preview.fulfillmentStatus] ?? preview.fulfillmentStatus} ·{" "}
              {t.deliveryKinds[preview.delivery.kind] ?? preview.delivery.kind}
              {preview.delivery.text ? `: ${preview.delivery.text}` : ""}
            </Fact>
            <Fact label={t.phone.placed}>
              {new Intl.DateTimeFormat(locale, {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone,
              }).format(new Date(preview.placedAt))}
            </Fact>
            {preview.email && (
              <Fact label={t.phone.email}>
                <span className="break-all">{preview.email}</span>
              </Fact>
            )}
            {preview.supplier && (
              <Fact label={t.columns.status}>
                <Badge variant="info">{t.badges.supplier}</Badge>
              </Fact>
            )}
          </dl>
        )}
      </BottomSheet>

      {preview && dialog === "cancel" && (
        <CancelDialog
          orderId={preview.id}
          moneyHeld={preview.moneyHeld}
          voucher={preview.voucher}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {preview && dialog === "markPaid" && (
        <MarkPaidDialog
          orderId={preview.id}
          totalMinor={preview.payableMinor}
          money={money}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {preview && dialog === "supplier" && (
        <SupplierDialog
          orderId={preview.id}
          initial={preview.supplierMark}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-ink-secondary">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

/** Acțiunile foii: pasul următor e butonul principal; celelalte permise, lângă «Deschide comanda». */
function SheetActions({
  preview,
  pending,
  onDialog,
  onProcess,
  onClearSupplier,
}: {
  preview: OrderPreview;
  pending: boolean;
  onDialog: (dialog: SheetDialog) => void;
  onProcess: () => void;
  onClearSupplier: () => void;
}) {
  const { actions, next } = preview;
  const href = `/admin/comenzi/${preview.id}`;
  const grow = cn(TOUCH, "grow basis-2/5");
  const primary =
    next === "markPaid" ? (
      <Button type="button" className={grow} onClick={() => onDialog("markPaid")}>
        {t.actions.markPaid}
      </Button>
    ) : next === "process" ? (
      <Button type="button" className={grow} disabled={pending} onClick={onProcess}>
        {t.actions.processing}
      </Button>
    ) : next !== null ? (
      <Link href={`${href}#shipping`} className={cn(buttonVariants(), grow)}>
        {next === "ship"
          ? t.board.ship
          : actions.pickup === "pickup_and_collect"
            ? t.board.pickupAndCollect
            : t.board.pickup}
      </Link>
    ) : null;
  return (
    <>
      <Link href={href} className={cn(buttonVariants({ variant: "outline" }), grow)}>
        {t.drawer.full}
      </Link>
      {primary}
      {actions.supplier && (
        <Button
          type="button"
          variant="outline"
          className={grow}
          onClick={() => onDialog("supplier")}
        >
          {t.actions.supplierMark}
        </Button>
      )}
      {actions.supplier && preview.supplier && (
        <Button
          type="button"
          variant="outline"
          className={grow}
          disabled={pending}
          onClick={onClearSupplier}
        >
          {t.actions.supplierClear}
        </Button>
      )}
      {actions.cancel && (
        <Button type="button" variant="outline" className={grow} onClick={() => onDialog("cancel")}>
          {t.actions.cancel}
        </Button>
      )}
    </>
  );
}
