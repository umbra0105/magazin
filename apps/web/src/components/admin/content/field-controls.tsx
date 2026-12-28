"use client";

import { Input, Label, Select, Textarea } from "@ecom/ui";
import { getMessages } from "@/messages";
import { FieldError, errorProps } from "./field-error";
import type { FieldControlProps } from "./field-types";

const m = getMessages().admin.content.fields;

function Hint({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null;
  return (
    <p id={`${id}-help`} className="text-label text-ink-secondary">
      {text}
    </p>
  );
}

const describedBy = (id: string, hint: string | undefined) => (hint ? `${id}-help` : undefined);

/** Câmp de text pe un rând; legăturile folosesc același control (validarea e pe server). */
export function TextField(props: FieldControlProps) {
  const { id, path, label, hint, value, onChange, errors, spec } = props;
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={typeof value === "string" ? value : ""}
        maxLength={spec.kind === "text" ? spec.max : 500}
        inputMode={spec.kind === "link" ? "url" : undefined}
        onChange={(event) => onChange(event.target.value)}
        {...errorProps(errors, path, describedBy(id, hint))}
      />
      <Hint id={id} text={hint} />
      <FieldError errors={errors} path={path} />
    </div>
  );
}

export function TextAreaField({
  id,
  path,
  label,
  hint,
  value,
  onChange,
  errors,
  spec,
}: FieldControlProps) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={3}
        value={typeof value === "string" ? value : ""}
        maxLength={spec.kind === "textarea" ? spec.max : undefined}
        onChange={(event) => onChange(event.target.value)}
        {...errorProps(errors, path, describedBy(id, hint))}
      />
      <Hint id={id} text={hint} />
      <FieldError errors={errors} path={path} />
    </div>
  );
}

export function BooleanField({ id, path, label, value, onChange, errors }: FieldControlProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex min-h-(--control-h) items-center gap-2 text-body">
        <input
          id={id}
          type="checkbox"
          className="size-4 accent-brand"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
          {...errorProps(errors, path)}
        />
        {label}
      </label>
      <FieldError errors={errors} path={path} />
    </div>
  );
}

/** Alegere dintr-o listă fixă (variante cu nume sau un număr într-un interval). */
export function ChoiceField({
  id,
  path,
  label,
  hint,
  choices,
  value,
  onChange,
  errors,
  spec,
}: FieldControlProps) {
  const numeric = spec.kind === "integer";
  const options: [string, string][] = numeric
    ? Array.from({ length: spec.max - spec.min + 1 }, (_, i) => {
        const text = String(spec.min + i);
        return [text, text];
      })
    : spec.kind === "choice"
      ? spec.options.map((option) => [option, choices?.[option] ?? option])
      : [];
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        id={id}
        value={String(value ?? "")}
        onChange={(event) => onChange(numeric ? Number(event.target.value) : event.target.value)}
        {...errorProps(errors, path, describedBy(id, hint))}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
      <Hint id={id} text={hint} />
      <FieldError errors={errors} path={path} />
    </div>
  );
}

export function CollectionField({
  id,
  path,
  label,
  value,
  onChange,
  errors,
  env,
}: FieldControlProps) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        id={id}
        value={typeof value === "string" ? value : ""}
        onChange={(event) => onChange(event.target.value || null)}
        {...errorProps(errors, path)}
      >
        <option value="">
          {env.options.collections.length > 0 ? m.chooseCollection : m.noCollections}
        </option>
        {env.options.collections.map((collection) => (
          <option key={collection.id} value={collection.id}>
            {collection.name}
          </option>
        ))}
      </Select>
      <FieldError errors={errors} path={path} />
    </div>
  );
}

/** Tipul de lucrare al unei secțiuni cu lucrări; gol = toate tipurile. */
export function WorkTypeField({
  id,
  path,
  label,
  value,
  onChange,
  errors,
  env,
}: FieldControlProps) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        id={id}
        value={typeof value === "string" ? value : ""}
        onChange={(event) => onChange(event.target.value || null)}
        {...errorProps(errors, path)}
      >
        <option value="">{m.allWorkTypes}</option>
        {env.options.workTypes.map((type) => (
          <option key={type.slug} value={type.slug}>
            {type.name}
          </option>
        ))}
      </Select>
      <FieldError errors={errors} path={path} />
    </div>
  );
}

/** Indentarea categoriilor după nivel, din scara de spațiere. */
const INDENT = ["", "pl-4", "pl-8", "pl-12", "pl-16"] as const;

/** Categorii sau mărci alese cu bife; ordinea listei salvate e ordinea bifării. */
export function RecordListField({
  id,
  path,
  label,
  hint,
  value,
  onChange,
  errors,
  env,
  spec,
}: FieldControlProps) {
  const selected = Array.isArray(value) ? (value as string[]) : [];
  const brands = spec.kind === "brands";
  const max = spec.kind === "brands" || spec.kind === "categories" ? spec.max : 0;
  const rows = brands
    ? env.options.brands.map((brand) => ({ id: brand.id, name: brand.name, depth: 0 }))
    : env.options.categories;
  const toggle = (recordId: string, checked: boolean) =>
    onChange(checked ? [...selected, recordId] : selected.filter((one) => one !== recordId));
  return (
    <fieldset className="flex flex-col gap-2" {...errorProps(errors, path, describedBy(id, hint))}>
      <legend className="text-label text-ink-secondary">{label}</legend>
      {rows.length === 0 ? (
        <p className="text-body text-ink-secondary">{brands ? m.noBrands : m.noCategories}</p>
      ) : (
        <ul className="flex max-h-64 flex-col overflow-y-auto rounded-md border border-line-subtle p-2">
          {rows.map((row) => {
            const checked = selected.includes(row.id);
            return (
              <li key={row.id} className={INDENT[Math.min(row.depth, INDENT.length - 1)]}>
                <label className="flex min-h-(--control-h) items-center gap-2 text-body">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={checked}
                    disabled={!checked && selected.length >= max}
                    onChange={(event) => toggle(row.id, event.target.checked)}
                  />
                  {row.name}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <Hint id={id} text={hint} />
      <FieldError errors={errors} path={path} />
    </fieldset>
  );
}
