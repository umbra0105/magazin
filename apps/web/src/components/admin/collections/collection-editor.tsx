"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { Badge, Button, SaveBar, Section, buttonVariants } from "@ecom/ui";
import {
  deleteCollection,
  saveCollection,
  searchCollectionProducts,
} from "@/app/(admin)/admin/produse/colectii/actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { ProductPicker } from "@/components/admin/product-picker";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import type { ChosenProductView } from "@/lib/cms-products";
import { getMessages } from "@/messages";
import { CollectionFields, type CollectionValues } from "./collection-fields";

const m = getMessages().admin.collections;
const common = getMessages().admin.content.editor;

const LIST = "/admin/produse/colectii";

export interface CollectionEditorProps {
  id: string;
  type: "manual" | "automated";
  /** Adresa salvată (pentru «Vezi în magazin»). */
  savedSlug: string;
  initial: CollectionValues;
  products: readonly ChosenProductView[];
  maxProducts: number;
  canWrite: boolean;
}

export function CollectionEditor(props: CollectionEditorProps) {
  return (
    <UnsavedChangesProvider message={m.form.leaveWarning}>
      <Editor {...props} />
    </UnsavedChangesProvider>
  );
}

function Editor({
  id,
  type,
  savedSlug,
  initial,
  products,
  maxProducts,
  canWrite,
}: CollectionEditorProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(initial);
  const [ids, setIds] = useState<string[]>(() => products.map((product) => product.id));
  const [saved, setSaved] = useState(() =>
    JSON.stringify([initial, products.map((product) => product.id)]),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const current = JSON.stringify([values, ids]);
  const dirty = current !== saved;
  useDirtyFlag("collection", dirty);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await saveCollection({ id, ...values, productIds: ids });
        if (result.ok) {
          setErrors({});
          setSaved(current);
          setStatus(m.form.saved);
          router.refresh();
          return;
        }
        const fields =
          result.fields ??
          (result.code === "COLLECTION_SLUG_CONFLICT" ? { slug: result.message ?? "" } : {});
        setErrors(fields);
        setProblem(result.message ?? m.errors.generic);
        focusFirstError(formRef.current);
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  const remove = () => {
    setConfirming(false);
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await deleteCollection({ id });
        if (!result.ok) return setProblem(result.message ?? m.errors.generic);
        setSaved(current);
        router.push(LIST);
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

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
          <h1 className="min-w-0 break-words text-title">{initial.name}</h1>
          <Badge>{m.types[type]}</Badge>
        </div>
        {type === "automated" ? (
          <p className="rounded-lg bg-surface-subtle p-3 text-body">{m.automatedNote}</p>
        ) : null}
        {!canWrite ? (
          <p className="rounded-lg bg-surface-subtle p-3 text-body">{m.readOnly}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <a
            href={`/colectie/${savedSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline" })}
          >
            {m.form.view}
          </a>
          {canWrite ? (
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => setConfirming(true)}
            >
              {m.delete.button}
            </Button>
          ) : null}
        </div>
      </header>

      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
        <UntilActive>
          <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-6">
            <CollectionFields
              values={values}
              onChange={(patch) => setValues((before) => ({ ...before, ...patch }))}
              errors={errors}
              slugHelp={m.form.slugHelpEdit}
            />
            <Section
              collapsible
              id="collection-products"
              title={m.form.products}
              description={m.form.productsHelp}
            >
              <ProductPicker
                id="collection-picker"
                label={m.form.products}
                selected={ids}
                max={maxProducts}
                canWrite={canWrite}
                onChange={setIds}
                initial={products}
                search={(q) => searchCollectionProducts({ q })}
                removedText={m.form.removed}
                error={<FieldError errors={errors} path="productIds" />}
                groupProps={errorProps(errors, "productIds")}
              />
            </Section>
          </fieldset>
          <SaveBar
            pending={pending}
            canSave={canWrite}
            dirty={dirty}
            status={status}
            problem={problem}
            labels={{
              save: m.form.save,
              saving: m.form.saving,
              unsavedMark: m.form.unsavedMark,
            }}
          />
        </UntilActive>
      </form>

      <ConfirmDialog
        open={confirming}
        title={m.delete.title}
        text={m.delete.text(initial.name)}
        confirmLabel={m.delete.confirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setConfirming(false)}
        onConfirm={remove}
      />
    </div>
  );
}
