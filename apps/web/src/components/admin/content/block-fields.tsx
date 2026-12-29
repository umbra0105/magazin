"use client";

import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import type { ComponentType } from "react";
import type { FieldSpec } from "@ecom/core";
import { Button } from "@ecom/ui";
import type { BlockTexts } from "@/messages/admin-content-ro";
import { getMessages } from "@/messages";
import {
  BooleanField,
  ChoiceField,
  CollectionField,
  RecordListField,
  TextAreaField,
  TextField,
  WorkTypeField,
} from "./field-controls";
import { FieldError, type FieldErrors } from "./field-error";
import type { FieldControlProps, FieldEnvironment } from "./field-types";
import { MediaField } from "./media-field";
import { ProductsField } from "./products-field";
import { RichTextField } from "./rich-text-field";

const m = getMessages().admin.content;

type Data = Record<string, unknown>;

export interface BlockFieldsProps {
  fields: readonly FieldSpec[];
  data: Data;
  onChange: (data: Data) => void;
  texts: BlockTexts;
  /** Prefixul etichetelor în listă (`items.`), gol la nivelul blocului. */
  labelPrefix?: string;
  path: string;
  idBase: string;
  errors: FieldErrors;
  env: FieldEnvironment;
}

/** Un element nou într-o listă: texte goale, fără imagine, prima variantă la alegeri. */
function emptyItem(fields: readonly FieldSpec[]): Data {
  return Object.fromEntries(
    fields.map((field) => [
      field.name,
      field.kind === "choice" ? field.options[0] : field.kind === "media" ? null : "",
    ]),
  );
}

/** Ascunde sau arată un element al unei liste, fără să îl șteargă. */
function withHidden(item: Data, hidden: boolean): Data {
  const rest = { ...item };
  delete rest.hidden;
  return hidden ? { ...rest, hidden: true } : rest;
}

/** O listă de elemente (de exemplu beneficiile): adăugare, ștergere și mutare cu butoane. */
function ItemsField(props: FieldControlProps & { texts: BlockTexts }) {
  const { id, path, label, value, onChange, errors, env, spec, texts } = props;
  if (spec.kind !== "items") return null;
  const items = Array.isArray(value) ? (value as Data[]) : [];
  const move = (index: number, delta: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item as Data);
    onChange(next);
  };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-label text-ink-secondary">{label}</legend>
      <FieldError errors={errors} path={path} />
      {items.map((item, index) => (
        <div
          key={index}
          data-item={index}
          className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-label">
              {m.fields.itemTitle(index + 1)}
              {item["hidden"] === true ? ` · ${m.editor.hiddenMark}` : ""}
            </span>
            <span className="flex gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-pressed={item["hidden"] === true}
                aria-label={(item["hidden"] === true ? m.editor.show : m.editor.hide)(
                  m.fields.itemTitle(index + 1),
                )}
                title={item["hidden"] === true ? m.editor.showShort : m.editor.hideShort}
                onClick={() =>
                  onChange(
                    items.map((one, i) =>
                      i === index ? withHidden(one, one["hidden"] !== true) : one,
                    ),
                  )
                }
              >
                {item["hidden"] === true ? (
                  <EyeOff aria-hidden="true" className="size-4" />
                ) : (
                  <Eye aria-hidden="true" className="size-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={m.editor.moveUp(m.fields.itemTitle(index + 1))}
                title={m.editor.moveUpShort}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={m.editor.moveDown(m.fields.itemTitle(index + 1))}
                title={m.editor.moveDownShort}
                disabled={index === items.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={m.fields.copyItem(index + 1)}
                title={m.fields.copyItem(index + 1)}
                disabled={items.length >= spec.max}
                onClick={() =>
                  onChange(
                    items.flatMap((one, i) => (i === index ? [one, structuredClone(one)] : [one])),
                  )
                }
              >
                <Copy aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={m.fields.removeItem(index + 1)}
                title={m.fields.removeItem(index + 1)}
                disabled={items.length <= spec.min}
                onClick={() => onChange(items.filter((_, i) => i !== index))}
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </Button>
            </span>
          </div>
          <BlockFields
            fields={spec.fields}
            data={item}
            onChange={(next) => onChange(items.map((one, i) => (i === index ? next : one)))}
            texts={texts}
            labelPrefix={`${spec.name}.`}
            path={`${path}.${index}`}
            idBase={`${id}-${index}`}
            errors={errors}
            env={env}
          />
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={items.length >= spec.max}
          onClick={() => onChange([...items, emptyItem(spec.fields)])}
        >
          <Plus aria-hidden="true" className="size-4" />
          {m.fields.addItem}
        </Button>
      </div>
    </fieldset>
  );
}

/**
 * Controlul fiecărui fel de câmp din registrul blocurilor. Formularul unui bloc se desenează singur din `fields`; un fel
 * nou de câmp fără control nu compilează.
 */
export const FIELD_CONTROLS: Readonly<
  Record<FieldSpec["kind"], ComponentType<FieldControlProps & { texts: BlockTexts }>>
> = {
  text: TextField,
  textarea: TextAreaField,
  link: TextField,
  media: MediaField,
  boolean: BooleanField,
  integer: ChoiceField,
  choice: ChoiceField,
  categories: RecordListField,
  brands: RecordListField,
  collection: CollectionField,
  workType: WorkTypeField,
  products: ProductsField,
  richText: RichTextField,
  items: ItemsField,
};

/** Condiția din registru: câmpul se arată doar când alt câmp are (sau nu are) o valoare. */
export function isFieldShown(field: FieldSpec, data: Data): boolean {
  const when = field.when;
  if (!when) return true;
  return when.not === undefined ? data[when.field] === when.equals : data[when.field] !== when.not;
}

/** Câmpurile unui bloc (sau ale unui element din listă), în ordinea din registru. */
export function BlockFields({
  fields,
  data,
  onChange,
  texts,
  labelPrefix = "",
  path,
  idBase,
  errors,
  env,
}: BlockFieldsProps) {
  return (
    <div className="flex flex-col gap-4">
      {fields
        .filter((field) => isFieldShown(field, data))
        .map((field) => {
          const key = `${labelPrefix}${field.name}`;
          const Control = FIELD_CONTROLS[field.kind];
          return (
            <Control
              key={field.name}
              id={`${idBase}-${field.name}`}
              path={`${path}.${field.name}`}
              spec={field}
              label={texts.fields[key] ?? field.name}
              hint={texts.hints?.[key]}
              choices={texts.choices?.[key]}
              value={data[field.name]}
              onChange={(value) => onChange({ ...data, [field.name]: value })}
              errors={errors}
              env={env}
              texts={texts}
            />
          );
        })}
    </div>
  );
}
