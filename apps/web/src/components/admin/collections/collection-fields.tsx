"use client";

import { Input, Label, Section, Textarea } from "@ecom/ui";
import { FieldError, errorProps, type FieldErrors } from "@/components/admin/content/field-error";
import { getMessages } from "@/messages";

const m = getMessages().admin.collections.form;

export interface CollectionValues {
  name: string;
  slug: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
}

/** Câmpurile unei colecții, comune creării și editării. Descrierea e text simplu. */
export function CollectionFields({
  values,
  onChange,
  errors,
  slugHelp,
}: {
  values: CollectionValues;
  onChange: (patch: Partial<CollectionValues>) => void;
  errors: FieldErrors;
  slugHelp: string;
}) {
  return (
    <>
      <Section collapsible id="collection-details" title={m.details}>
        <div className="flex flex-col gap-1">
          <Label htmlFor="collection-name">{m.name}</Label>
          <Input
            id="collection-name"
            value={values.name}
            maxLength={150}
            onChange={(event) => onChange({ name: event.target.value })}
            {...errorProps(errors, "name")}
          />
          <FieldError errors={errors} path="name" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="collection-slug">{m.slug}</Label>
          <Input
            id="collection-slug"
            value={values.slug}
            maxLength={80}
            onChange={(event) => onChange({ slug: event.target.value })}
            {...errorProps(errors, "slug", "collection-slug-help")}
          />
          <p id="collection-slug-help" className="text-label text-ink-secondary">
            {slugHelp}
          </p>
          <FieldError errors={errors} path="slug" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="collection-description">{m.text}</Label>
          <Textarea
            id="collection-description"
            rows={4}
            value={values.description}
            maxLength={5000}
            onChange={(event) => onChange({ description: event.target.value })}
            {...errorProps(errors, "description", "collection-description-help")}
          />
          <p id="collection-description-help" className="text-label text-ink-secondary">
            {m.textHelp}
          </p>
          <FieldError errors={errors} path="description" />
        </div>
      </Section>
      <Section collapsible id="collection-seo" title={m.seo} description={m.seoHelp}>
        <div className="flex flex-col gap-1">
          <Label htmlFor="collection-seo-title">{m.seoTitle}</Label>
          <Input
            id="collection-seo-title"
            value={values.seoTitle}
            maxLength={255}
            onChange={(event) => onChange({ seoTitle: event.target.value })}
            {...errorProps(errors, "seoTitle")}
          />
          <FieldError errors={errors} path="seoTitle" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="collection-seo-description">{m.seoDescription}</Label>
          <Textarea
            id="collection-seo-description"
            rows={3}
            value={values.seoDescription}
            maxLength={500}
            onChange={(event) => onChange({ seoDescription: event.target.value })}
            {...errorProps(errors, "seoDescription")}
          />
          <FieldError errors={errors} path="seoDescription" />
        </div>
      </Section>
    </>
  );
}
