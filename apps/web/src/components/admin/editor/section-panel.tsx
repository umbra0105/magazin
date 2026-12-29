"use client";

import { ArrowDown, ArrowLeft, ArrowUp, Copy, Eye, EyeOff, Trash2 } from "lucide-react";
import type { AppearanceKey, BlockStyle, BlockType, FieldSpec } from "@ecom/core";
import { Button, Label, Select } from "@ecom/ui";
import { BlockFields } from "@/components/admin/content/block-fields";
import { FieldError, type FieldErrors } from "@/components/admin/content/field-error";
import type { FieldEnvironment } from "@/components/admin/content/field-types";
import type { BlockTexts } from "@/messages/admin-content-ro";
import { getMessages } from "@/messages";
import { ElsewherePanel } from "./elsewhere-panel";
import { LOOK_FIELDS, moveAt, withHidden, type BlockForm, type ClickedView } from "./model";
import type { Elsewhere } from "./protocol";

const m = getMessages().admin.siteEditor;
const content = getMessages().admin.content;

export interface EditorDefinition {
  type: BlockType;
  fields: readonly FieldSpec[];
  defaults: Record<string, unknown>;
  /** Variantele de aspect permise acestui tip. */
  appearance: Partial<Record<AppearanceKey, readonly string[]>>;
}

export type PanelTab = "content" | "look";

type Item = Record<string, unknown>;

export function SectionPanel({
  type,
  index,
  definition,
  form,
  onForm,
  view,
  onView,
  tab,
  onTab,
  elsewhere,
  errors,
  env,
  canWrite,
  busy,
  dirty,
  onApply,
  onUndo,
  onBack,
}: {
  type: BlockType;
  /** Poziția în pagină: căile erorilor serverului o folosesc. */
  index: number;
  definition: EditorDefinition;
  form: BlockForm;
  onForm: (form: BlockForm) => void;
  view: ClickedView | null;
  onView: (view: ClickedView | null) => void;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  elsewhere: Elsewhere | undefined;
  errors: FieldErrors;
  env: FieldEnvironment;
  canWrite: boolean;
  busy: boolean;
  dirty: boolean;
  /** Salvează ce e în formular (sau formularul primit, pentru operațiile pe elemente). */
  onApply: (form?: BlockForm, view?: ClickedView | null) => void;
  onUndo: () => void;
  onBack: () => void;
}) {
  const texts: BlockTexts = content.blocks[type];
  const name = texts.name;
  const path = `blocks.${index}.data`;
  const idBase = `editor-${index}`;
  const locked = type === "pageContent";
  const lookFields = definition.fields.filter((field) => LOOK_FIELDS.has(field.name));
  const contentFields = definition.fields.filter((field) => !LOOK_FIELDS.has(field.name));
  const appearance = Object.entries(definition.appearance) as [AppearanceKey, readonly string[]][];
  const hasLook = lookFields.length + appearance.length > 0;
  const shownTab = hasLook ? tab : "content";
  const setData = (data: Record<string, unknown>) => onForm({ ...form, data });

  const setStyle = (key: AppearanceKey, value: string) => {
    const style: Record<string, string> = { ...form.style };
    if (value) style[key] = value;
    else delete style[key];
    onForm({ ...form, style: style as BlockStyle });
  };

  const itemList =
    view?.kind === "item" ? definition.fields.find((f) => f.name === view.list) : null;
  const items =
    view?.kind === "item" && Array.isArray(form.data[view.list])
      ? (form.data[view.list] as Item[])
      : [];
  const item = view?.kind === "item" ? items[view.index] : undefined;

  /** Operațiile pe un element din listă se salvează imediat, ca cele pe secțiuni. */
  const changeItems = (next: Item[], nextIndex: number | null) => {
    if (view?.kind !== "item") return;
    onApply(
      { ...form, data: { ...form.data, [view.list]: next } },
      nextIndex === null ? null : { ...view, index: nextIndex, names: [] },
    );
  };

  const clicked =
    view?.kind === "fields"
      ? definition.fields.filter((field) => view.names.includes(field.name))
      : [];

  return (
    <div data-section-panel={type} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 w-fit items-center gap-1 rounded-sm text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:min-h-(--control-h)"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {m.allSections}
        </button>
        <h2 className="text-section">{name}</h2>
        <p className="text-label text-ink-secondary">{texts.description}</p>
      </div>

      {elsewhere ? <ElsewherePanel elsewhere={elsewhere} /> : null}
      {type === "contactForm" ? (
        <p className="text-label text-ink-secondary">{m.elsewhere.contactForm}</p>
      ) : null}
      {locked ? (
        <p className="rounded-lg bg-surface-subtle p-3 text-body">{m.contentLocked}</p>
      ) : null}

      {hasLook ? (
        <div role="group" aria-label={name} className="flex gap-1">
          {(["content", "look"] as const).map((one) => (
            <Button
              key={one}
              type="button"
              variant={shownTab === one ? "default" : "outline"}
              aria-pressed={shownTab === one}
              onClick={() => onTab(one)}
            >
              {one === "content" ? m.content : m.appearance}
            </Button>
          ))}
        </div>
      ) : null}

      <fieldset disabled={!canWrite || busy} className="flex min-w-0 flex-col gap-4">
        {shownTab === "look" ? (
          <>
            {appearance.map(([key, values]) => (
              <div key={key} className="flex flex-col gap-1">
                <Label htmlFor={`${idBase}-look-${key}`}>{m.look[key]}</Label>
                <Select
                  id={`${idBase}-look-${key}`}
                  data-look-control={key}
                  value={form.style?.[key] ?? ""}
                  onChange={(event) => setStyle(key, event.target.value)}
                >
                  <option value="">{m.look.asTheme}</option>
                  {values.map((value) => (
                    <option key={value} value={value}>
                      {m.look.values[value as keyof typeof m.look.values]}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
            <FieldError errors={errors} path={`blocks.${index}.style`} />
            <BlockFields
              fields={lookFields}
              data={form.data}
              onChange={setData}
              texts={texts}
              path={path}
              idBase={idBase}
              errors={errors}
              env={env}
            />
          </>
        ) : view?.kind === "item" && itemList?.kind === "items" && item ? (
          <>
            <h3 className="text-label text-ink-secondary">
              {m.itemTitle(view.index + 1)}
              {item["hidden"] === true ? ` · ${m.hidden}` : ""}
            </h3>
            <BlockFields
              fields={itemList.fields.filter(
                (field) => view.names.length === 0 || view.names.includes(field.name),
              )}
              data={item}
              onChange={(next) =>
                setData({
                  ...form.data,
                  [view.list]: items.map((one, i) => (i === view.index ? next : one)),
                })
              }
              texts={texts}
              labelPrefix={`${view.list}.`}
              path={`${path}.${view.list}.${view.index}`}
              idBase={`${idBase}-${view.list}-${view.index}`}
              errors={errors}
              env={env}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={view.index === 0}
                onClick={() => changeItems(moveAt(items, view.index, -1), view.index - 1)}
              >
                <ArrowUp aria-hidden="true" className="size-4" />
                {m.moveUpShort}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={view.index === items.length - 1}
                onClick={() => changeItems(moveAt(items, view.index, 1), view.index + 1)}
              >
                <ArrowDown aria-hidden="true" className="size-4" />
                {m.moveDownShort}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  changeItems(
                    items.map((one, i) =>
                      i === view.index ? withHidden(one, one["hidden"] !== true) : one,
                    ),
                    view.index,
                  )
                }
              >
                {item["hidden"] === true ? (
                  <Eye aria-hidden="true" className="size-4" />
                ) : (
                  <EyeOff aria-hidden="true" className="size-4" />
                )}
                {item["hidden"] === true ? m.show : m.hide}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={items.length >= itemList.max}
                onClick={() =>
                  changeItems(
                    items.flatMap((one, i) =>
                      i === view.index ? [one, structuredClone(one)] : [one],
                    ),
                    view.index + 1,
                  )
                }
              >
                <Copy aria-hidden="true" className="size-4" />
                {m.copy}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={items.length <= itemList.min}
                onClick={() =>
                  changeItems(
                    items.filter((_, i) => i !== view.index),
                    null,
                  )
                }
              >
                <Trash2 aria-hidden="true" className="size-4" />
                {m.remove}
              </Button>
            </div>
          </>
        ) : (
          <BlockFields
            fields={clicked.length > 0 ? clicked : contentFields}
            data={form.data}
            onChange={setData}
            texts={texts}
            path={path}
            idBase={idBase}
            errors={errors}
            env={env}
          />
        )}
      </fieldset>

      {view && shownTab === "content" ? (
        <div>
          <Button type="button" variant="ghost" onClick={() => onView(null)}>
            {m.allFields}
          </Button>
        </div>
      ) : null}

      {canWrite ? (
        <div className="sticky bottom-0 flex flex-wrap gap-2 bg-surface-page py-2">
          <Button type="button" disabled={busy || !dirty} onClick={() => onApply()}>
            {busy ? m.applying : m.apply}
          </Button>
          {dirty ? (
            <Button type="button" variant="outline" disabled={busy} onClick={onUndo}>
              {m.undo}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
