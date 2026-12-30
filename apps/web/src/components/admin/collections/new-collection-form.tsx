"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button, buttonVariants } from "@ecom/ui";
import { createCollection } from "@/app/(admin)/admin/produse/colectii/actions";
import { focusFirstError } from "@/components/admin/content/field-error";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";
import { CollectionFields, type CollectionValues } from "./collection-fields";

const m = getMessages().admin.collections;

/** Colecție nouă: datele; produsele se atașează în editor, după creare. */
export function NewCollectionForm() {
  const router = useRouter();
  const [values, setValues] = useState<CollectionValues>({
    name: "",
    slug: "",
    description: "",
    seoTitle: "",
    seoDescription: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await createCollection(values);
        if (result.ok) {
          router.push(`/admin/produse/colectii/${result.id}`);
          return;
        }
        const fields =
          result.fields ??
          (result.code === "COLLECTION_SLUG_CONFLICT" ? { slug: result.message ?? "" } : {});
        setErrors(fields);
        if (Object.keys(fields).length === 0) setProblem(result.message ?? m.errors.generic);
        focusFirstError(form);
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-6">
      <UntilActive>
        <CollectionFields
          values={values}
          onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
          errors={errors}
          slugHelp={m.form.slugHelpCreate}
        />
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
          <Link href="/admin/produse/colectii" className={buttonVariants({ variant: "outline" })}>
            {m.form.cancel}
          </Link>
          <Button type="submit" disabled={pending}>
            {pending ? m.form.creating : m.form.create}
          </Button>
        </div>
      </UntilActive>
    </form>
  );
}
