"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button, Input, Label, buttonVariants } from "@ecom/ui";
import { createPortfolioWork } from "@/app/(admin)/admin/continut/lucrari/actions";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { UntilActive } from "@/components/until-active";
import { suggestPageSlug } from "@/lib/page-slug-suggestion";
import { getMessages } from "@/messages";

const all = getMessages().admin.portfolio;
const m = all.create;

/** Lucrare nouă: titlu și adresă (propusă din titlu până o schimbă administratorul). Pornește ca ciornă. */
export function NewWorkForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setProblem(null);
    startTransition(async () => {
      try {
        // adresa neatinsă o alege serverul, cu sufix dacă e luată
        const result = await createPortfolioWork({ title, slug: slugTouched ? slug : "" });
        if (result.ok) {
          router.push(`/admin/continut/lucrari/${result.id}`);
          return;
        }
        const fields =
          result.fields ??
          (result.code === "CMS_PORTFOLIO_SLUG_TAKEN" ? { slug: result.message ?? "" } : {});
        setErrors(fields);
        if (Object.keys(fields).length === 0) setProblem(result.message ?? all.errors.generic);
        focusFirstError(form);
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-4">
      <UntilActive>
        <div className="flex flex-col gap-1">
          <Label htmlFor="work-new-title">{m.name}</Label>
          <Input
            id="work-new-title"
            value={title}
            maxLength={200}
            autoComplete="off"
            onChange={(event) => {
              setTitle(event.target.value);
              if (!slugTouched) setSlug(suggestPageSlug(event.target.value));
            }}
            {...errorProps(errors, "title")}
          />
          <FieldError errors={errors} path="title" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="work-new-slug">{m.slug}</Label>
          <Input
            id="work-new-slug"
            value={slug}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => {
              setSlugTouched(true);
              setSlug(event.target.value);
            }}
            {...errorProps(errors, "slug", "work-new-slug-help")}
          />
          <p id="work-new-slug-help" className="text-label text-ink-secondary">
            {m.slugHelp}
          </p>
          <FieldError errors={errors} path="slug" />
        </div>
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
          <Link href="/admin/continut/lucrari" className={buttonVariants({ variant: "outline" })}>
            {m.cancel}
          </Link>
          <Button type="submit" disabled={pending}>
            {pending ? m.submitting : m.submit}
          </Button>
        </div>
      </UntilActive>
    </form>
  );
}
