"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { Badge, Button, Input, Label, SaveBar, Section, buttonVariants } from "@ecom/ui";
import type { DiscountFormOptions, DiscountStatus, DiscountType } from "@ecom/core";
import {
  createDiscount,
  deleteDiscount,
  describeDiscountProducts,
  duplicateDiscount,
  generateDiscounts,
  saveDiscount,
  searchDiscountProducts,
  setDiscountActive,
} from "@/app/(admin)/admin/marketing/reduceri/actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { ProductPicker, type ProductPickerResult } from "@/components/admin/product-picker";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { toDiscountPayload, type DiscountValues } from "@/lib/discount-form";
import { getMessages } from "@/messages";
import { DISCOUNT_STATUS_VARIANT } from "./discount-list";

const m = getMessages().admin.discounts;
const common = getMessages().admin.content.editor;
const LIST = "/admin/marketing/reduceri";
const CHECK = "flex min-h-(--control-h) items-center gap-2 text-body";
const TYPES: readonly DiscountType[] = ["percent", "fixed", "free_shipping"];
const CLASSES = ["standard", "oversized", "pallet"] as const;

export interface DiscountFormProps {
  mode: "create" | "edit" | "generate";
  /** Doar la editare. */
  discount?: {
    id: string;
    name: string;
    status: DiscountStatus;
    isActive: boolean;
    used: boolean;
    batchId: string | null;
  };
  initial: DiscountValues;
  options: DiscountFormOptions;
  timeZone: string;
  maxBatch: number;
  canWrite: boolean;
}

export function DiscountForm(props: DiscountFormProps) {
  return (
    <UnsavedChangesProvider message={m.form.leaveWarning}>
      <Form {...props} />
    </UnsavedChangesProvider>
  );
}

const toPicker = async (
  result: Promise<
    | { ok: true; products: { id: string; title: string; sku: string; visible: boolean }[] }
    | { ok: false; message?: string }
  >,
): Promise<ProductPickerResult> => result;

function Form({
  mode,
  discount,
  initial,
  options,
  timeZone,
  maxBatch,
  canWrite,
}: DiscountFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [prefix, setPrefix] = useState("");
  const [count, setCount] = useState("");
  const [batch, setBatch] = useState<{ batchId: string; count: number } | null>(null);
  const [isActive, setIsActive] = useState(discount?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const current = JSON.stringify(values);
  const dirty = current !== saved;
  useDirtyFlag("discount", dirty && mode !== "generate");

  const patch = (change: Partial<DiscountValues>) =>
    setValues((before) => ({ ...before, ...change }));

  const fail = (fields: Record<string, string>, message: string) => {
    setErrors(fields);
    setProblem(message);
    // focusul pe primul câmp greșit, după ce erorile ajung în pagină
    requestAnimationFrame(() => focusFirstError(formRef.current));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    setStatus(null);
    setBatch(null);
    const { payload, errors: found } = toDiscountPayload({ ...values, isActive });
    if (mode === "generate" && !/^\d{1,5}$/.test(count.trim())) {
      found["count"] = m.form.invalidNumber;
    }
    if (Object.keys(found).length > 0) return fail(found, m.errors.generic);
    startTransition(async () => {
      try {
        const result =
          mode === "edit" && discount
            ? await saveDiscount({ id: discount.id, ...payload })
            : mode === "generate"
              ? await generateDiscounts({ ...payload, prefix, count: Number(count.trim()) })
              : await createDiscount(payload);
        if (!result.ok) {
          return fail(
            ("fields" in result ? result.fields : undefined) ?? {},
            ("message" in result ? result.message : undefined) ?? m.errors.generic,
          );
        }
        setErrors({});
        setSaved(current);
        if (mode === "create" && "id" in result) {
          router.push(`${LIST}/${result.id}`);
          return;
        }
        if (mode === "generate" && "batchId" in result) {
          const made = result as unknown as { batchId: string; count: number };
          setBatch({ batchId: made.batchId, count: made.count });
          return;
        }
        setStatus(m.form.saved);
        router.refresh();
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  const act = <T extends { ok: boolean }>(action: () => Promise<T>, done: (result: T) => void) => {
    setProblem(null);
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          const message = (result as { message?: string }).message;
          return setProblem(message ?? m.errors.generic);
        }
        done(result);
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  type TextKey =
    | "name"
    | "code"
    | "percent"
    | "amount"
    | "maxDiscount"
    | "maxShipping"
    | "minSubtotal"
    | "startsAt"
    | "endsAt"
    | "usageLimit"
    | "usageLimitPerCustomer";

  const text = (
    name: TextKey,
    label: string,
    extra: { path?: string; help?: string; max: number; placeholder?: string; decimal?: boolean },
  ) => {
    const path = extra.path ?? name;
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <Label htmlFor={`discount-${name}`}>{label}</Label>
        <Input
          id={`discount-${name}`}
          value={values[name]}
          maxLength={extra.max}
          autoComplete="off"
          {...(extra.placeholder && { placeholder: extra.placeholder })}
          {...(extra.decimal && { inputMode: "decimal" as const })}
          onChange={(event) => patch({ [name]: event.target.value })}
          {...errorProps(errors, path, extra.help ? `discount-${name}-help` : undefined)}
        />
        {extra.help ? (
          <p id={`discount-${name}-help`} className="text-label text-ink-secondary">
            {extra.help}
          </p>
        ) : null}
        <FieldError errors={errors} path={path} />
      </div>
    );
  };

  type ListKey = "customerGroupIds" | "excludedCategoryIds" | "freeShippingClasses";
  const toggleIn = (key: ListKey, id: string, on: boolean) =>
    setValues((before) => ({
      ...before,
      [key]: on ? [...before[key], id] : before[key].filter((one) => one !== id),
    }));
  const box = (key: ListKey, id: string, label: string, depth = 0) => (
    <label key={id} className={CHECK} style={{ paddingInlineStart: `${depth}rem` }}>
      <input
        type="checkbox"
        className="size-4 shrink-0 accent-brand"
        checked={values[key].includes(id)}
        onChange={(event) => toggleIn(key, id, event.target.checked)}
      />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  );
  const flag = (key: "notForDiscountedGroups" | "firstOrderOnly", label: string) => (
    <label className={CHECK}>
      <input
        type="checkbox"
        className="size-4 shrink-0 accent-brand"
        checked={values[key]}
        onChange={(event) => patch({ [key]: event.target.checked })}
      />
      {label}
    </label>
  );

  const title = discount?.name ?? (mode === "generate" ? m.form.generateTitle : m.form.createTitle);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          href={LIST}
          className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {m.form.back}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words text-title">{title}</h1>
          {discount ? (
            <Badge variant={DISCOUNT_STATUS_VARIANT[discount.status]} data-discount-status>
              {m.status[discount.status]}
            </Badge>
          ) : null}
        </div>
        {mode === "generate" ? (
          <p className="text-body text-ink-secondary">{m.form.generateLede}</p>
        ) : null}
        {!canWrite ? (
          <p className="rounded-lg bg-surface-subtle p-3 text-body">{m.readOnly}</p>
        ) : null}
        {discount && canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                const next = !isActive;
                act(
                  () => setDiscountActive({ id: discount.id, isActive: next }),
                  () => {
                    setIsActive(next);
                    setStatus(next ? m.actions.activated : m.actions.deactivated);
                    router.refresh();
                  },
                );
              }}
            >
              {isActive ? m.actions.deactivate : m.actions.activate}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() =>
                act(
                  () => duplicateDiscount({ id: discount.id }),
                  (result) => {
                    if ("id" in result) router.push(`${LIST}/${String(result.id)}`);
                  },
                )
              }
            >
              {m.actions.duplicate}
            </Button>
            {discount.batchId ? (
              <a
                href={`/api/admin/discounts/export?lot=${encodeURIComponent(discount.batchId)}`}
                className={buttonVariants({ variant: "outline" })}
              >
                {m.actions.export}
              </a>
            ) : null}
            {discount.used ? null : (
              <Button
                type="button"
                variant="destructive"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                {m.actions.delete}
              </Button>
            )}
          </div>
        ) : null}
        {discount?.used && canWrite ? (
          <p className="text-label text-ink-secondary" data-discount-used>
            {m.actions.usedNote}
          </p>
        ) : null}
      </header>

      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
        <UntilActive>
          <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-6">
            <Section collapsible id="discount-reward" title={m.form.sections.reward}>
              <div className="flex flex-col gap-4">
                {text("name", m.form.name, { max: 120, help: m.form.nameHelp })}
                {mode === "generate" ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-1">
                      <Label htmlFor="discount-prefix">{m.form.prefix}</Label>
                      <Input
                        id="discount-prefix"
                        value={prefix}
                        maxLength={20}
                        autoComplete="off"
                        onChange={(event) => setPrefix(event.target.value)}
                        {...errorProps(errors, "prefix", "discount-prefix-help")}
                      />
                      <p id="discount-prefix-help" className="text-label text-ink-secondary">
                        {m.form.prefixHelp}
                      </p>
                      <FieldError errors={errors} path="prefix" />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <Label htmlFor="discount-count">{m.form.count}</Label>
                      <Input
                        id="discount-count"
                        value={count}
                        maxLength={5}
                        inputMode="numeric"
                        autoComplete="off"
                        onChange={(event) => setCount(event.target.value)}
                        {...errorProps(errors, "count", "discount-count-help")}
                      />
                      <p id="discount-count-help" className="text-label text-ink-secondary">
                        {m.form.countHelp(maxBatch)}
                      </p>
                      <FieldError errors={errors} path="count" />
                    </div>
                  </div>
                ) : (
                  text("code", m.form.code, { max: 40, help: m.form.codeHelp })
                )}
                <fieldset className="flex flex-col gap-1">
                  <legend className="text-label text-ink-secondary">{m.form.type}</legend>
                  {TYPES.map((type) => (
                    <label key={type} className={CHECK}>
                      <input
                        type="radio"
                        name="discount-type"
                        className="size-4 shrink-0 accent-brand"
                        checked={values.type === type}
                        onChange={() => patch({ type })}
                      />
                      {m.form.types[type]}
                    </label>
                  ))}
                </fieldset>
                {values.type === "percent" ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {text("percent", m.form.percent, {
                      path: "percentBps",
                      max: 6,
                      decimal: true,
                    })}
                    {text("maxDiscount", m.form.maxDiscount, {
                      path: "maxDiscountMinor",
                      max: 12,
                      decimal: true,
                      help: m.form.maxDiscountHelp,
                    })}
                  </div>
                ) : null}
                {values.type === "fixed" ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {text("amount", m.form.amount, {
                      path: "amountMinor",
                      max: 12,
                      decimal: true,
                    })}
                  </div>
                ) : null}
                {values.type === "free_shipping" ? (
                  <>
                    <div className="grid gap-4 md:grid-cols-2">
                      {text("maxShipping", m.form.maxShipping, {
                        path: "maxShippingMinor",
                        max: 12,
                        decimal: true,
                        help: m.form.maxShippingHelp,
                      })}
                    </div>
                    <fieldset className="flex flex-col gap-1">
                      <legend className="text-label text-ink-secondary">
                        {m.form.shippingClasses}
                      </legend>
                      {CLASSES.map((one) => box("freeShippingClasses", one, m.form.classes[one]))}
                      <p className="text-label text-ink-secondary">{m.form.shippingClassesHelp}</p>
                    </fieldset>
                  </>
                ) : null}
              </div>
            </Section>

            <Section collapsible id="discount-conditions" title={m.form.sections.conditions}>
              <div className="flex flex-col gap-4">
                <div className="grid gap-4 md:grid-cols-2">
                  {text("minSubtotal", m.form.minSubtotal, {
                    path: "minSubtotalMinor",
                    max: 12,
                    decimal: true,
                    help: m.form.minSubtotalHelp,
                  })}
                </div>
                <div className="flex flex-col">
                  {flag("firstOrderOnly", m.form.firstOrderOnly)}
                  {flag("notForDiscountedGroups", m.form.notForDiscountedGroups)}
                </div>
                {options.groups.length > 0 ? (
                  <fieldset className="flex flex-col">
                    <legend className="text-label text-ink-secondary">{m.form.groups}</legend>
                    {options.groups.map((group) => box("customerGroupIds", group.id, group.name))}
                    <p className="text-label text-ink-secondary">{m.form.groupsHelp}</p>
                  </fieldset>
                ) : null}
                {options.categories.length > 0 ? (
                  <fieldset className="flex flex-col">
                    <legend className="text-label text-ink-secondary">{m.form.categories}</legend>
                    <div
                      className="max-h-64 overflow-y-auto rounded-lg bg-surface-subtle p-3"
                      tabIndex={0}
                      role="group"
                      aria-label={m.form.categories}
                    >
                      {options.categories.map((category) =>
                        box("excludedCategoryIds", category.id, category.name, category.depth),
                      )}
                    </div>
                    <p className="text-label text-ink-secondary">{m.form.categoriesHelp}</p>
                  </fieldset>
                ) : null}
                <ProductPicker
                  id="discount-products"
                  label={m.form.products}
                  hint={m.form.productsHint}
                  selected={values.excludedProductIds}
                  max={500}
                  canWrite={canWrite}
                  onChange={(excludedProductIds) => patch({ excludedProductIds })}
                  search={(query) => toPicker(searchDiscountProducts(query))}
                  describe={(ids) => toPicker(describeDiscountProducts(ids))}
                />
              </div>
            </Section>

            <Section collapsible id="discount-limits" title={m.form.sections.limits}>
              <div className="flex flex-col gap-4">
                <div className="grid gap-4 md:grid-cols-2">
                  {text("startsAt", m.form.startsAt, {
                    max: 40,
                    placeholder: m.form.datePlaceholder,
                    help: m.form.startsHelp(timeZone),
                  })}
                  {text("endsAt", m.form.endsAt, {
                    max: 40,
                    placeholder: m.form.datePlaceholder,
                    help: m.form.endsHelp,
                  })}
                  {text("usageLimit", m.form.usageLimit, {
                    max: 7,
                    decimal: true,
                    help: mode === "generate" ? m.form.usageLimitBatchHelp : m.form.usageLimitHelp,
                  })}
                  {text("usageLimitPerCustomer", m.form.usageLimitPerCustomer, {
                    max: 7,
                    decimal: true,
                    help: m.form.usageLimitPerCustomerHelp,
                  })}
                </div>
                {mode === "edit" ? null : (
                  <label className={CHECK}>
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      checked={isActive}
                      onChange={(event) => setIsActive(event.target.checked)}
                    />
                    {m.form.active}
                  </label>
                )}
              </div>
            </Section>
          </fieldset>

          {batch ? (
            <div
              role="status"
              data-batch-done
              className="flex flex-col items-start gap-2 rounded-lg bg-tone-success-bg p-3 text-body text-tone-success-fg"
            >
              <p>{m.form.generated(batch.count)}</p>
              <a
                href={`/api/admin/discounts/export?lot=${encodeURIComponent(batch.batchId)}`}
                className={buttonVariants({ variant: "outline" })}
              >
                {m.form.download}
              </a>
            </div>
          ) : null}

          {mode === "edit" ? (
            <SaveBar
              pending={pending}
              canSave={canWrite}
              dirty={dirty}
              status={status}
              problem={problem}
              labels={{ save: m.form.save, saving: m.form.saving, unsavedMark: m.form.unsavedMark }}
            />
          ) : (
            <>
              {problem ? (
                <p
                  role="alert"
                  data-problem
                  className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
                >
                  {problem}
                </p>
              ) : null}
              <div className="flex flex-wrap justify-end gap-2">
                <Link href={LIST} className={buttonVariants({ variant: "outline" })}>
                  {m.form.cancel}
                </Link>
                <Button type="submit" disabled={pending || !canWrite}>
                  {mode === "generate"
                    ? pending
                      ? m.form.generating
                      : m.form.generateButton
                    : pending
                      ? m.form.creating
                      : m.form.createButton}
                </Button>
              </div>
            </>
          )}
        </UntilActive>
      </form>

      <ConfirmDialog
        open={confirming}
        title={m.actions.deleteTitle}
        text={discount ? m.actions.deleteText(discount.name) : ""}
        confirmLabel={m.actions.deleteConfirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          if (!discount) return;
          act(
            () => deleteDiscount({ id: discount.id }),
            () => {
              setSaved(current);
              router.push(LIST);
            },
          );
        }}
      />
    </div>
  );
}
