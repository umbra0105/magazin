"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button, Input, Label, buttonVariants } from "@ecom/ui";
import { createContentPage } from "@/app/(admin)/admin/continut/pagini/actions";
import type { TemplateView } from "@/lib/cms-templates";
import { suggestPageSlug } from "@/lib/page-slug-suggestion";
import { getMessages } from "@/messages";
import { FieldError, errorProps, focusFirstError } from "./field-error";
import { TemplateChoice } from "./template-choice";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.content.newPage;
const e = getMessages().admin.content.editor.errors;

/**
 * Pagină nouă: titlu, adresă (propusă din titlu până o schimbă administratorul) și «gol» sau un șablon. Pornește ca ciornă.
 */
export function NewPageForm({ templates }: { templates: readonly TemplateView[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await createContentPage({ title, slug, templateId });
        if (result.ok) {
          router.push(`/admin/continut/pagini/${result.id}`);
          return;
        }
        const fields =
          result.fields ??
          (result.code.startsWith("CMS_SLUG") ? { slug: result.message ?? "" } : {});
        setErrors(fields);
        if (Object.keys(fields).length === 0) setProblem(result.message ?? e.generic);
        focusFirstError(form);
      } catch {
        setProblem(e.generic);
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-4">
      <UntilActive>
        <div className="flex flex-col gap-1">
          <Label htmlFor="page-title">{m.name}</Label>
          <Input
            id="page-title"
            value={title}
            maxLength={200}
            onChange={(event) => {
              setTitle(event.target.value);
              if (!slugTouched) setSlug(suggestPageSlug(event.target.value));
            }}
            {...errorProps(errors, "title")}
          />
          <FieldError errors={errors} path="title" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="page-slug">{m.slug}</Label>
          <Input
            id="page-slug"
            value={slug}
            maxLength={80}
            onChange={(event) => {
              setSlugTouched(true);
              setSlug(event.target.value);
            }}
            {...errorProps(errors, "slug", "page-slug-help")}
          />
          <p id="page-slug-help" className="text-label text-ink-secondary">
            {m.slugHelp}
          </p>
          <FieldError errors={errors} path="slug" />
        </div>
        <TemplateChoice
          legend={getMessages().admin.content.templates.legend}
          templates={templates}
          value={templateId}
          onChange={setTemplateId}
          empty
        />
        <FieldError errors={errors} path="templateId" />
        {problem ? (
          <p
            role="alert"
            className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
          >
            {problem}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Link href="/admin/continut/pagini" className={buttonVariants({ variant: "outline" })}>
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
