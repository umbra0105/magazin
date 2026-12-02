"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@ecom/ui";
import { FieldError, errorProps } from "./field-error";
import type { FieldControlProps } from "./field-types";

// editorul se încarcă doar când o pagină are un bloc «Text liber», nu la fiecare formular
const TextBlockEditor = dynamic(
  () => import("./text-block-editor").then((module) => module.TextBlockEditor),
  { ssr: false, loading: () => <Skeleton className="h-40 w-full" /> },
);

/** Câmpul «Text liber»: editorul minimal, cu eticheta, ajutorul și eroarea câmpului. */
export function RichTextField({
  id,
  path,
  label,
  hint,
  value,
  onChange,
  errors,
  env,
}: FieldControlProps) {
  const described = errorProps(errors, path, hint ? `${id}-help` : undefined);
  return (
    <div className="flex flex-col gap-1" data-rich-text-field={path}>
      <span className="text-label text-ink-secondary">{label}</span>
      <TextBlockEditor
        id={id}
        label={label}
        initialHtml={typeof value === "string" ? value : ""}
        editable={env.canWrite}
        invalid={errors[path] !== undefined}
        describedBy={described["aria-describedby"]}
        onChange={onChange}
      />
      {hint ? (
        <p id={`${id}-help`} className="text-label text-ink-secondary">
          {hint}
        </p>
      ) : null}
      <FieldError errors={errors} path={path} />
    </div>
  );
}
